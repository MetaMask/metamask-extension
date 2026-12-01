import log from 'loglevel';
import { Mutex } from 'async-mutex';
import { JsonRpcError } from '@metamask/rpc-errors';
import type { PasskeyAuthenticationResponse } from '@metamask/passkey-controller';
import {
  EncAccountDataType,
  PasswordSyncInstruction,
  RecoveryError,
  SecretType,
  SeedlessOnboardingControllerErrorMessage,
} from '@metamask/seedless-onboarding-controller';
import { add0x, hexToBytes } from '@metamask/utils';
import { createSentryError } from '../../../../shared/lib/error';
import { TraceName, TraceOperation } from '../../../../shared/lib/trace';
import { runSeedlessOnboardingMigrations } from '../../lib/seedless-onboarding/run-migrations';
import { convertMnemonicToWordlistIndices } from '../../lib/seedless-onboarding/mnemonic';
import { SERVICE_NAME } from './constants';
import type {
  SeedlessOnboardingServiceMessenger,
  SeedlessOnboardingServiceOptions,
  ServiceName,
} from './types';

const MESSENGER_EXPOSED_METHODS = [
  'addNewPrivateKeyBackup',
  'addNewSeedPhraseBackup',
  'changePassword',
  'changePasswordWithPasskeyVerification',
  'checkIsSeedlessPasswordOutdated',
  'createSeedPhraseBackup',
  'syncKeyringEncryptionKey',
  'syncPasswordAndUnlockWallet',
] as const;

/**
 * Coordinates the Seedless Onboarding (Social Login) flows that span the
 * Seedless Onboarding controller and the Keyring controller.
 *
 * All Seedless operations that mutate the Keyring encryption key or the
 * Seedless vault run under a single operation lock owned by this service.
 */
export class SeedlessOnboardingService {
  name: ServiceName = SERVICE_NAME;

  readonly #messenger: SeedlessOnboardingServiceMessenger;

  readonly #seedlessOperationMutex = new Mutex();

  /**
   * @param options - The service options.
   * @param options.messenger - The messenger used to communicate with other
   * controllers and services.
   */
  constructor({ messenger }: SeedlessOnboardingServiceOptions) {
    this.#messenger = messenger;

    this.#messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );
  }

  /**
   * The lock that serializes Seedless operations.
   *
   * @deprecated Only exposed while Seedless operations are moved out of the
   * `LegacyBackgroundApiService`. Remove once that service no longer runs any
   * Seedless operation.
   * @returns The Seedless operation lock.
   */
  get seedlessOperationMutex(): Mutex {
    return this.#seedlessOperationMutex;
  }

  /**
   * Resolves the current Seedless password synchronization state.
   *
   * Non-Seedless wallets and wallets that have not completed onboarding are
   * already in sync from the perspective of Seedless password recovery.
   *
   * @param options - Options for resolving the password synchronization state.
   * @param options.skipCache - Whether to bypass the controller's cached remote
   * state. A pending Seedless password change always forces an authoritative
   * remote check.
   * @returns The current password synchronization and recovery status.
   */
  async #resolveSeedlessPasswordSyncInstruction({
    skipCache = false,
  }: { skipCache?: boolean } = {}): Promise<PasswordSyncInstruction> {
    const isSocialLoginFlow = this.#messenger.call(
      'OnboardingController:getIsSocialLoginFlow',
    );
    const { completedOnboarding } = this.#messenger.call(
      'OnboardingController:getState',
    );

    if (!isSocialLoginFlow || !completedOnboarding) {
      return PasswordSyncInstruction.InSync;
    }

    return this.#messenger.call(
      'SeedlessOnboardingController:resolvePasswordSyncState',
      { skipCache },
    );
  }

  /**
   * Checks if the seedless password is outdated.
   *
   * @param args - The arguments for the checkIsSeedlessPasswordOutdated method.
   * @param args.skipCache - whether to skip the cache @default false
   * @param args.captureSentryError - whether to capture the sentry error. @default false
   * @returns true if the password is outdated, false otherwise, undefined if the flow is not seedless
   */
  async checkIsSeedlessPasswordOutdated({
    skipCache = false,
    captureSentryError = false,
  } = {}): Promise<boolean | undefined> {
    try {
      const passwordSyncInstruction =
        await this.#resolveSeedlessPasswordSyncInstruction({ skipCache });

      return passwordSyncInstruction !== PasswordSyncInstruction.InSync;
    } catch (error) {
      if (captureSentryError) {
        this.#messenger.captureException?.(
          createSentryError(
            'Failed to check if seedless password is outdated',
            error,
          ),
        );
      }

      throw error;
    }
  }

  /**
   * Sync latest global seedless password and override the current device password with latest global password.
   * Unlock the vault with the latest global password.
   *
   * @param password - latest global seedless password
   * @returns
   */
  async syncPasswordAndUnlockWallet(password: string): Promise<void> {
    const isSocialLoginFlow = this.#messenger.call(
      'OnboardingController:getIsSocialLoginFlow',
    );

    if (!isSocialLoginFlow) {
      await this.#messenger.call(
        'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
        { password },
      );
      return;
    }

    await this.#seedlessOperationMutex.runExclusive(async () => {
      let isRecovery = false;
      try {
        const passwordSyncInstruction =
          await this.#resolveSeedlessPasswordSyncInstruction({
            skipCache: true,
          });

        if (passwordSyncInstruction === PasswordSyncInstruction.InSync) {
          await this.#unlockSeedlessWallet(password);
          return;
        }

        isRecovery = true;
        await this.#recoverSeedlessPassword(password);
      } catch (error) {
        log.error('error while syncing password and unlocking wallet', error);
        // A wrong password is expected user input, so it is not reported.
        if (isRecovery && !this.#isWrongPasswordError(error)) {
          this.#messenger.captureException?.(
            createSentryError(
              TraceName.OnboardingSocialLoginPasswordSyncError,
              error,
            ),
          );
        }

        // The Seedless operation mutex is already held. If the Keyring was
        // already locked (for example, after an incorrect unlock password),
        // preserve the original error instead of locking it again.
        const { isUnlocked } = this.#messenger.call(
          'KeyringController:getState',
        );
        if (isUnlocked) {
          await this.#messenger.call('LegacyBackgroundApiService:setLocked', {
            skipSeedlessOperationLock: true,
          });
        } else {
          // `reconcilePassword` can unlock Seedless before the Keyring unlock
          // fails. Seedless does not expose its lock state, and locking an
          // already locked controller is safe, so lock it here as well.
          try {
            await this.#messenger.call(
              'SeedlessOnboardingController:setLocked',
            );
          } catch (lockError) {
            log.error('error while locking seedless controller', lockError);
          }
        }
        throw error;
      }
    });
  }

  /**
   * Changes the wallet password.
   *
   * If the flow is social login flow, it will also change the password for the seedless onboarding controller.
   *
   * @param newPassword - The new password.
   * @param oldPassword - The old password.
   */
  async changePassword(newPassword: string, oldPassword: string): Promise<void> {
    const releaseLock = await this.#seedlessOperationMutex.acquire();
    let isSocialLoginFlow = false;
    try {
      isSocialLoginFlow = this.#messenger.call(
        'OnboardingController:getIsSocialLoginFlow',
      );

      if (isSocialLoginFlow) {
        await this.#socialLoginUserChangePassword(newPassword, oldPassword);
      } else {
        await this.#messenger.call(
          'KeyringController:changePassword',
          newPassword,
        );
      }
    } catch (error) {
      log.error('error while changing password', error);
      throw error;
    } finally {
      releaseLock();
    }
  }

  /**
   * Changes the wallet password using a verified passkey assertion.
   *
   * Delegates the actual password change and vault-key renewal to
   * `PasskeyController:changePasswordWithPasskeyVerification`, but wraps the call
   * in the shared `seedlessOperationMutex` so it stays serialized against the
   * other keyring/seedless operations (password change, SRP backups, keyring
   * encryption key sync) that mutate the same keyring encryption key and vault.
   * The PasskeyController has its own internal mutex, which only serializes
   * passkey operations against each other, so the extension-level lock is still
   * required to avoid interleaving with those flows.
   *
   * @param params - Passkey password-change parameters.
   * @param params.newPassword - The new wallet password.
   * @param params.authenticationResponse - Result of `navigator.credentials.get()`.
   * @param params.options - Optional flow controls.
   * @param params.options.renewVaultKeyProtection - Re-wrap the vault key after the password change.
   */
  async changePasswordWithPasskeyVerification(params: {
    newPassword: string;
    authenticationResponse: PasskeyAuthenticationResponse;
    options?: { renewVaultKeyProtection?: boolean };
  }): Promise<void> {
    await this.#seedlessOperationMutex.runExclusive(() =>
      this.#messenger.call(
        'PasskeyController:changePasswordWithPasskeyVerification',
        params,
      ),
    );
  }

  /**
   * Adds a new private key backup for the user
   *
   * If `syncWithSocial` is false, it will only update the local state,
   * and not sync the private key to the server.
   *
   * @param privateKey - The privateKey from keyring.
   * @param keyringId - The keyring id to add the private key backup to.
   * @param syncWithSocial - whether to skip syncing with social login
   */
  async addNewPrivateKeyBackup(
    privateKey: string,
    keyringId: string,
    syncWithSocial = true,
  ): Promise<void> {
    const privateKeyBytes = hexToBytes(add0x(privateKey));

    if (syncWithSocial) {
      await this.#seedlessOperationMutex.runExclusive(async () => {
        try {
          // Run data type migration before adding new secret data to ensure
          // data consistency.
          await runSeedlessOnboardingMigrations(this.#messenger);

          await this.#messenger.call(
            'SeedlessOnboardingController:addNewSecretData',
            privateKeyBytes,
            EncAccountDataType.ImportedPrivateKey,
            { keyringId },
          );
        } catch (error) {
          log.error('Error adding new private key backup', error);
          throw error;
        }
      });
    } else {
      // Do not sync the seed phrase to the server, only update the local state
      this.#messenger.call(
        'SeedlessOnboardingController:updateBackupMetadataState',
        {
          keyringId,
          data: privateKeyBytes,
          type: SecretType.PrivateKey,
        },
      );
    }
  }

  /**
   * Adds a new seed phrase backup for the user.
   *
   * If `syncWithSocial` is false, it will only update the local state,
   * and not sync the seed phrase to the server.
   *
   * @param mnemonic - The mnemonic to derive the seed phrase from.
   * @param keyringId - The keyring id of the backup seed phrase.
   * @param syncWithSocial - whether to skip syncing with social login
   */
  async addNewSeedPhraseBackup(
    mnemonic: string,
    keyringId: string,
    syncWithSocial = true,
  ): Promise<void> {
    const seedPhraseAsBuffer = Buffer.from(mnemonic, 'utf8');
    const seedPhraseAsUint8Array =
      convertMnemonicToWordlistIndices(seedPhraseAsBuffer);

    if (syncWithSocial) {
      await this.#seedlessOperationMutex.runExclusive(async () => {
        let addNewSeedPhraseBackupSuccess = false;
        try {
          this.#messenger.call('SentryTracingService:bufferedTrace', {
            name: TraceName.OnboardingAddSrp,
            op: TraceOperation.OnboardingSecurityOp,
          });

          // Run data type migration before adding new SRP to ensure data consistency.
          await runSeedlessOnboardingMigrations(this.#messenger);

          await this.#messenger.call(
            'SeedlessOnboardingController:addNewSecretData',
            seedPhraseAsUint8Array,
            EncAccountDataType.ImportedSrp,
            {
              keyringId,
            },
          );
          addNewSeedPhraseBackupSuccess = true;
        } catch (err) {
          this.#messenger.captureException?.(
            createSentryError(TraceName.OnboardingAddSrpError, err),
          );

          throw err;
        } finally {
          this.#messenger.call('SentryTracingService:bufferedEndTrace', {
            name: TraceName.OnboardingAddSrp,
            data: { success: addNewSeedPhraseBackupSuccess },
          });
        }
      });
    } else {
      // Do not sync the seed phrase to the server, only update the local state
      this.#messenger.call(
        'SeedlessOnboardingController:updateBackupMetadataState',
        {
          keyringId,
          data: seedPhraseAsUint8Array,
          type: SecretType.Mnemonic,
        },
      );
    }
  }

  /**
   * Creates a PRIMARY seed phrase backup for the user.
   *
   * Generate Encryption Key from the password using the Threshold OPRF and encrypt the seed phrase with the key.
   * Save the encrypted seed phrase in the metadata store.
   *
   * `createToprfKeyAndBackupSeedPhrase` already marks migration as V1 for new
   * backups, so a separate `setMigrationVersion` call is unnecessary.
   *
   * @param password - The user's password.
   * @param encodedSeedPhrase - The seed phrase to backup.
   * @param keyringId - The keyring id of the backup seed phrase.
   */
  async createSeedPhraseBackup(
    password: string,
    encodedSeedPhrase: number[],
    keyringId: string,
  ): Promise<void> {
    let createSeedPhraseBackupSuccess = false;
    try {
      this.#messenger.call('SentryTracingService:bufferedTrace', {
        name: TraceName.OnboardingCreateKeyAndBackupSrp,
        op: TraceOperation.OnboardingSecurityOp,
      });
      const seedPhraseAsBuffer = Buffer.from(encodedSeedPhrase);
      const seedPhrase = convertMnemonicToWordlistIndices(seedPhraseAsBuffer);

      await this.#messenger.call(
        'SeedlessOnboardingController:createToprfKeyAndBackupSeedPhrase',
        password,
        seedPhrase,
        keyringId,
      );
      createSeedPhraseBackupSuccess = true;

      await this.syncKeyringEncryptionKey();
    } catch (error) {
      this.#messenger.captureException?.(
        createSentryError(
          TraceName.OnboardingCreateKeyAndBackupSrpError,
          error,
        ),
      );

      log.error('[createSeedPhraseBackup] error', error);
      throw error;
    } finally {
      this.#messenger.call('SentryTracingService:bufferedEndTrace', {
        name: TraceName.OnboardingCreateKeyAndBackupSrp,
        data: { success: createSeedPhraseBackupSuccess },
      });
    }
  }

  /**
   * Stores the current keyring encryption key in the Seedless onboarding
   * controller state.
   *
   * The recovery coordinator is responsible for lifecycle advancement and
   * verifying any remote synchronization after this local state update.
   */
  async syncKeyringEncryptionKey(): Promise<void> {
    // store the keyring encryption key in the seedless onboarding controller
    const keyringEncryptionKey = await this.#messenger.call(
      'KeyringController:exportEncryptionKey',
    );
    await this.#messenger.call(
      'SeedlessOnboardingController:storeKeyringEncryptionKey',
      keyringEncryptionKey,
    );
  }

  /**
   * Changes the password for a Social Login wallet.
   *
   * The remote Seedless password is changed first. The local Keyring is then
   * updated, followed by Keyring encryption-key synchronization and lifecycle
   * completion. Failures preserve the lifecycle for recovery; there is no
   * compensating local password change because a rejected remote Promise does
   * not prove that the remote operation was not committed.
   *
   * @param newPassword - The new password.
   * @param oldPassword - The old password.
   */
  async #socialLoginUserChangePassword(
    newPassword: string,
    oldPassword: string,
  ): Promise<void> {
    try {
      await this.#messenger.call(
        'SeedlessOnboardingController:changePassword',
        newPassword,
        oldPassword,
      );

      await this.#messenger.call('KeyringController:changePassword', newPassword);

      await this.#syncAndCompleteKeyringEncryptionKey();
    } catch (error) {
      this.#messenger.captureException?.(
        createSentryError(
          'error while changing password for social login flow',
          error,
        ),
      );
      // The Seedless operation mutex is already held. Lock before exposing
      // the error without trying to acquire the same mutex again.
      await this.#messenger.call('LegacyBackgroundApiService:setLocked', {
        skipSeedlessOperationLock: true,
      });
      throw error;
    }
  }

  /**
   * Unlocks a Social Login wallet with the current password.
   *
   * @param password - The current global password.
   */
  async #unlockSeedlessWallet(password: string): Promise<void> {
    await this.#messenger.call(
      'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
      { password },
    );

    // Try to revoke pending refresh tokens asynchronously.
    this.#messenger
      .call('SeedlessOnboardingController:revokePendingRefreshTokens')
      .catch((error: Error) => {
        log.error('error while revoking pending refresh tokens', error);
      });
  }

  /**
   * Reconciles the Seedless and local Keyring password state after the
   * controller reports that recovery is required.
   *
   * @param password - The submitted global password.
   */
  async #recoverSeedlessPassword(password: string): Promise<void> {
    let passwordSyncSuccess = false;
    const isKeyringPasswordValid = await this.#isKeyringPasswordValid(password);

    // Start the trace after the check above, so a failed check cannot leave
    // the trace open.
    this.#messenger.call('SentryTracingService:bufferedTrace', {
      name: TraceName.OnboardingSocialLoginPasswordSync,
      op: TraceOperation.OnboardingSecurityOp,
    });

    const recoveryInstruction = await this.#messenger
      .call('SeedlessOnboardingController:reconcilePassword', {
        globalPassword: password,
        maxKeyChainLength: 20,
      })
      .catch((error: Error) => {
        this.#messenger.call('SentryTracingService:bufferedEndTrace', {
          name: TraceName.OnboardingSocialLoginPasswordSync,
          data: { success: passwordSyncSuccess },
        });
        // A wrong password surfaces differently depending on the recovery
        // path: as a `RecoveryError` when the TOPRF password-sync flow runs
        // (`PasswordOutdated`), or as the encryptor's plain error when the
        // already-rewritten local Seedless vault is decrypted
        // (`ReconcileKeyring`, i.e. `LOCAL_PASSWORD_PENDING`).
        const isIncorrectPasswordError =
          error?.message === 'Incorrect password' ||
          (error instanceof RecoveryError &&
            error.message ===
              SeedlessOnboardingControllerErrorMessage.IncorrectPassword);

        // Keyring controller password verification succeeds and seedless
        // controller failed, so the submitted password is the previous one.
        if (isIncorrectPasswordError && isKeyringPasswordValid) {
          throw new Error(
            SeedlessOnboardingControllerErrorMessage.OutdatedPassword,
          );
        }

        if (error instanceof RecoveryError) {
          throw new JsonRpcError(-32603, error.message, error.data);
        }
        log.error('error while reconciling password', error);
        throw error;
      });

    try {
      switch (recoveryInstruction) {
        case PasswordSyncInstruction.InSync:
          await this.#unlockSeedlessWallet(password);
          break;
        case PasswordSyncInstruction.ReconcileKeyring: {
          if (isKeyringPasswordValid) {
            // The Keyring already uses the new password. The password change
            // stopped after `KeyringController:changePassword` and before the
            // checkpoint moved on, so the stored Keyring key is out of date
            // and cannot unlock the vault. Unlock with the password instead.
            await this.#messenger.call(
              'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
              { password },
            );
          } else {
            // `reconcilePassword` has already rewritten the Seedless vault and
            // re-wrapped this stored key under the latest global password.
            const keyringEncryptionKey = await this.#messenger.call(
              'SeedlessOnboardingController:loadKeyringEncryptionKey',
            );
            await this.#messenger.call(
              'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
              { encryptionKey: keyringEncryptionKey },
            );
            // sync latest password to the keyring
            await this.#messenger.call(
              'KeyringController:changePassword',
              password,
            );
          }
          await this.#syncAndCompleteKeyringEncryptionKey();
          // The old-Keyring branch does not go through
          // `#unlockSeedlessWallet`, so revoke refresh tokens here after
          // recovery has completed successfully.
          this.#messenger
            .call('SeedlessOnboardingController:revokePendingRefreshTokens')
            .catch((error: Error) => {
              log.error('error while revoking pending refresh tokens', error);
            });
          // Asynchronously track incomplete metadata backup events
          this.#messenger
            .call(
              'SeedlessOnboardingController:identifyIncompleteMetadataBackup',
              password,
            )
            .catch((err) => {
              log.error('error while tracking incomplete metadata backup', err);
            });
          break;
        }
        case PasswordSyncInstruction.SyncKey:
          // `reconcilePassword` unlocks the Seedless vault, but the Keyring
          // remains locked until the submitted password is explicitly applied.
          await this.#messenger.call(
            'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
            { password },
          );
          await this.#syncAndCompleteKeyringEncryptionKey();
          break;
        default:
          throw new Error(
            SeedlessOnboardingControllerErrorMessage.CouldNotRecoverPassword,
          );
      }

      passwordSyncSuccess = true;
    } finally {
      this.#messenger.call('SentryTracingService:bufferedEndTrace', {
        name: TraceName.OnboardingSocialLoginPasswordSync,
        data: { success: passwordSyncSuccess },
      });
    }
  }

  /**
   * Checks whether an error means the user typed the wrong password.
   *
   * @param error - The error to check.
   * @returns Whether the error is a wrong-password error.
   */
  #isWrongPasswordError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : undefined;
    return (
      message === 'Incorrect password' ||
      message === SeedlessOnboardingControllerErrorMessage.IncorrectPassword ||
      message === SeedlessOnboardingControllerErrorMessage.OutdatedPassword
    );
  }

  /**
   * Checks whether the submitted password matches the local Keyring password.
   *
   * @param password - The password to verify.
   * @returns Whether the password unlocks the local Keyring.
   */
  async #isKeyringPasswordValid(password: string): Promise<boolean> {
    return await this.#messenger
      .call('KeyringController:verifyPassword', password)
      .then(() => true)
      .catch((error: Error) => {
        if (error.message.includes('Incorrect password')) {
          return false;
        }
        log.error('error while verifying keyring password', error.message);
        throw error;
      });
  }

  /**
   * Synchronizes and verifies the current Keyring encryption key before
   * clearing the password-change lifecycle.
   */
  async #syncAndCompleteKeyringEncryptionKey(): Promise<void> {
    await this.#messenger.call(
      'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
    );
    await this.syncKeyringEncryptionKey();

    await this.#messenger.call(
      'SeedlessOnboardingController:completePasswordChange',
    );
  }
}
