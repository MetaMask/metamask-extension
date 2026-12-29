import {
  MOCK_ANY_NAMESPACE,
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { Mutex } from 'async-mutex';
import { AccountImportStrategy } from '@metamask/keyring-controller';
import {
  EncAccountDataType,
  PasswordSyncInstruction,
  RecoveryError,
  SecretType,
  SeedlessOnboardingCheckpoint,
  SeedlessOnboardingControllerErrorMessage,
  SeedlessOnboardingOperation,
} from '@metamask/seedless-onboarding-controller';
import { add0x, hexToBytes } from '@metamask/byte-utils';
import { createSentryError } from '../../../../shared/lib/error';
import { TraceName, TraceOperation } from '../../../../shared/lib/trace';
import { getSeedlessOnboardingServiceMessenger } from '../../messenger-client-init/messengers/seedless-onboarding/seedless-onboarding-service-messenger';
import { SeedlessOnboardingService } from './seedless-onboarding-service';
import type { SeedlessOnboardingServiceMessenger } from './types';

/**
 * The root messenger that holds every external action the service calls.
 */
type TestRootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<SeedlessOnboardingServiceMessenger>,
  MessengerEvents<SeedlessOnboardingServiceMessenger>
>;

/**
 * Constructs the root messenger used by the tests.
 *
 * @returns The root messenger.
 */
function getRootMessenger(): TestRootMessenger {
  const rootMessenger: TestRootMessenger = new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
    captureException: jest.fn(),
  });
  rootMessenger.registerActionHandler(
    'SentryTracingService:bufferedTrace',
    jest.fn(),
  );
  rootMessenger.registerActionHandler(
    'SentryTracingService:bufferedEndTrace',
    jest.fn(),
  );
  return rootMessenger;
}

/**
 * Wraps a test with a service, its root messenger, and its service messenger.
 *
 * @param testFunction - The test to run.
 * @returns The return value of the test.
 */
async function withService<ReturnValue>(
  testFunction: (payload: {
    service: SeedlessOnboardingService;
    rootMessenger: TestRootMessenger;
    serviceMessenger: SeedlessOnboardingServiceMessenger;
  }) => Promise<ReturnValue> | ReturnValue,
): Promise<ReturnValue> {
  const rootMessenger = getRootMessenger();
  const serviceMessenger = getSeedlessOnboardingServiceMessenger(rootMessenger);
  const service = new SeedlessOnboardingService({
    messenger: serviceMessenger,
  });
  return await testFunction({ service, rootMessenger, serviceMessenger });
}

/**
 * Builds a service without a parent messenger. Used by tests that only check
 * the service's own state.
 *
 * @returns The service.
 */
function buildService(): SeedlessOnboardingService {
  const messenger: SeedlessOnboardingServiceMessenger = new Messenger({
    namespace: 'SeedlessOnboardingService',
  });
  return new SeedlessOnboardingService({ messenger });
}

/**
 * Registers the handlers that report the social login state.
 *
 * @param rootMessenger - The root messenger.
 * @param options - The options.
 * @param options.isSocialLoginFlow - Whether the wallet is a social login flow.
 * @param options.completedOnboarding - Whether onboarding is complete.
 */
function registerSocialLoginState(
  rootMessenger: TestRootMessenger,
  {
    isSocialLoginFlow = true,
    completedOnboarding = true,
  }: { isSocialLoginFlow?: boolean; completedOnboarding?: boolean } = {},
): void {
  rootMessenger.registerActionHandler(
    'OnboardingController:getIsSocialLoginFlow',
    jest.fn().mockReturnValue(isSocialLoginFlow),
  );
  rootMessenger.registerActionHandler(
    'OnboardingController:getState',
    jest.fn().mockReturnValue({ completedOnboarding }),
  );
}

describe('SeedlessOnboardingService', () => {
  describe('changePassword', () => {
    it('changes the keyring password and releases the lock for a non-social login flow', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        rootMessenger.registerActionHandler(
          'OnboardingController:getIsSocialLoginFlow',
          jest.fn().mockReturnValue(false),
        );
        const changePasswordHandler = jest.fn().mockResolvedValue(undefined);
        rootMessenger.registerActionHandler(
          'KeyringController:changePassword',
          changePasswordHandler,
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:changePassword',
            'new-password',
            'old-password',
          ),
        ).resolves.toBeUndefined();

        expect(changePasswordHandler).toHaveBeenCalledTimes(1);
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:changePassword',
          'new-password',
        );
        // No seedless onboarding controller calls for a non-social login flow.
        expect(callSpy).not.toHaveBeenCalledWith(
          'SeedlessOnboardingController:changePassword',
          expect.anything(),
          expect.anything(),
        );
      });
    });

    it('releases the seedless operation mutex after a successful change', async () => {
      const releaseLock = jest.fn();
      const acquireSpy = jest
        .spyOn(Mutex.prototype, 'acquire')
        .mockResolvedValue(releaseLock);

      await withService(async ({ rootMessenger }) => {
        rootMessenger.registerActionHandler(
          'OnboardingController:getIsSocialLoginFlow',
          jest.fn().mockReturnValue(false),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:changePassword',
          jest.fn().mockResolvedValue(undefined),
        );

        await rootMessenger.call(
          'SeedlessOnboardingService:changePassword',
          'new-password',
          'old-password',
        );

        expect(acquireSpy).toHaveBeenCalledTimes(1);
        expect(releaseLock).toHaveBeenCalledTimes(1);
      });

      acquireSpy.mockRestore();
    });

    it('changes the seedless onboarding password and syncs the keyring encryption key for a social login flow', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        rootMessenger.registerActionHandler(
          'OnboardingController:getIsSocialLoginFlow',
          jest.fn().mockReturnValue(true),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:changePassword',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:changePassword',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:exportEncryptionKey',
          jest.fn().mockResolvedValue('encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:completePasswordChange',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:changePassword',
            'new-password',
            'old-password',
          ),
        ).resolves.toBeUndefined();

        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:changePassword',
          'new-password',
          'old-password',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:changePassword',
          'new-password',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:exportEncryptionKey',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          'encryption-key',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:completePasswordChange',
        );
      });
    });

    it('should lock the wallet and captures the error when the seedless onboarding password change fails', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        const error = new Error('seedless change failed');

        rootMessenger.registerActionHandler(
          'OnboardingController:getIsSocialLoginFlow',
          jest.fn().mockReturnValue(true),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:changePassword',
          jest.fn().mockRejectedValue(error),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:setLocked',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');
        const captureExceptionSpy = jest.spyOn(
          serviceMessenger,
          'captureException',
        );

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:changePassword',
            'new-password',
            'old-password',
          ),
        ).rejects.toThrow(error);

        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:setLocked',
          { skipSeedlessOperationLock: true },
        );
        expect(captureExceptionSpy).toHaveBeenCalledWith(
          createSentryError(
            'error while changing password for social login flow',
            error,
          ),
        );
      });
    });

    it('releases the lock and rethrows when the keyring password change fails', async () => {
      const releaseLock = jest.fn();
      const acquireSpy = jest
        .spyOn(Mutex.prototype, 'acquire')
        .mockResolvedValue(releaseLock);

      await withService(async ({ rootMessenger }) => {
        const error = new Error('keyring change failed');

        rootMessenger.registerActionHandler(
          'OnboardingController:getIsSocialLoginFlow',
          jest.fn().mockReturnValue(false),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:changePassword',
          jest.fn().mockRejectedValue(error),
        );

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:changePassword',
            'new-password',
            'old-password',
          ),
        ).rejects.toThrow(error);

        expect(releaseLock).toHaveBeenCalledTimes(1);
      });

      acquireSpy.mockRestore();
    });
  });

  describe('checkIsSeedlessPasswordOutdated', () => {
    it("returns false if it's a social login flow", async () => {
      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger, {
          isSocialLoginFlow: true,
          completedOnboarding: false,
        });

        const result = await rootMessenger.call(
          'SeedlessOnboardingService:checkIsSeedlessPasswordOutdated',
        );

        expect(result).toBe(false);
      });
    });

    it('returns false if the user has not completed onboarding', async () => {
      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger, {
          isSocialLoginFlow: false,
          completedOnboarding: false,
        });

        const result = await rootMessenger.call(
          'SeedlessOnboardingService:checkIsSeedlessPasswordOutdated',
        );

        expect(result).toBe(false);
      });
    });

    it('returns true if the password is outdated', async () => {
      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );

        const result = await rootMessenger.call(
          'SeedlessOnboardingService:checkIsSeedlessPasswordOutdated',
        );

        expect(result).toBe(true);
      });
    });

    it('returns false if the password is not outdated', async () => {
      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.InSync),
        );

        const result = await rootMessenger.call(
          'SeedlessOnboardingService:checkIsSeedlessPasswordOutdated',
        );

        expect(result).toBe(false);
      });
    });

    it('skips the cache if specified', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        const callSpy = jest.spyOn(serviceMessenger, 'call');

        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.InSync),
        );

        const result = await rootMessenger.call(
          'SeedlessOnboardingService:checkIsSeedlessPasswordOutdated',
          { skipCache: true },
        );

        expect(result).toBe(false);
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          { skipCache: true },
        );
      });
    });

    it('captures and throws an error', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        const error = new Error('Test error');

        const captureExceptionSpy = jest.spyOn(
          serviceMessenger,
          'captureException',
        );

        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockRejectedValue(error),
        );

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:checkIsSeedlessPasswordOutdated',
            { captureSentryError: true },
          ),
        ).rejects.toThrow(error);

        expect(captureExceptionSpy).toHaveBeenCalledWith(
          createSentryError(
            'Failed to check if seedless password is outdated',
            error,
          ),
        );
      });
    });
  });

  describe('syncPasswordAndUnlockWallet', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('unlocks the vault with the password when it is not a social login flow', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger, { isSocialLoginFlow: false });
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'password',
          ),
        ).resolves.toBeUndefined();

        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          { password: 'password' },
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'SeedlessOnboardingController:resolvePasswordSyncState',
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'SeedlessOnboardingController:revokePendingRefreshTokens',
        );
      });
    });

    it('unlocks and revokes pending refresh tokens for a social login flow when the password is not outdated', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.InSync),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:revokePendingRefreshTokens',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'password',
          ),
        ).resolves.toBeUndefined();

        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          { password: 'password' },
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:revokePendingRefreshTokens',
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'KeyringController:changePassword',
          expect.anything(),
        );
      });
    });

    for (const message of [
      SeedlessOnboardingControllerErrorMessage.FailedToFetchAuthPubKey,
      SeedlessOnboardingControllerErrorMessage.FailedToRefreshJWTTokens,
      SeedlessOnboardingControllerErrorMessage.SRPNotBackedUpError,
      'Unexpected password check error',
    ]) {
      it(`unlocks locally when the remote password check fails with ${message}`, async () => {
        await withService(async ({ rootMessenger, serviceMessenger }) => {
          registerSocialLoginState(rootMessenger);
          const error = new Error(message);
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:resolvePasswordSyncState',
            jest.fn().mockRejectedValue(error),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:getState',
            jest.fn().mockReturnValue({}),
          );
          rootMessenger.registerActionHandler(
            'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
            jest.fn().mockResolvedValue(undefined),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:revokePendingRefreshTokens',
            jest.fn().mockResolvedValue(undefined),
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'local-password',
            ),
          ).resolves.toBeUndefined();

          expect(callSpy).toHaveBeenCalledWith(
            'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
            { password: 'local-password' },
          );
          expect(callSpy).not.toHaveBeenCalledWith(
            'SeedlessOnboardingController:reconcilePassword',
            expect.anything(),
          );
          expect(serviceMessenger.captureException).toHaveBeenCalledWith(
            createSentryError(
              'Failed to check if seedless password is outdated',
              error,
            ),
          );
        });
      });
    }

    it('rejects a wrong local password when the remote password check fails', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest
            .fn()
            .mockRejectedValue(
              new Error(
                SeedlessOnboardingControllerErrorMessage.FailedToFetchAuthPubKey,
              ),
            ),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:getState',
          jest.fn().mockReturnValue({}),
        );
        const incorrectPassword = new Error('Incorrect password');
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockRejectedValue(incorrectPassword),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest.fn().mockReturnValue({ isUnlocked: false }),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:setLocked',
          jest.fn().mockResolvedValue(undefined),
        );
        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'wrong-password',
          ),
        ).rejects.toBe(incorrectPassword);
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:setLocked',
        );
      });
    });

    it('rejects when the local Seedless vault cannot be unlocked after a remote check failure', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest
            .fn()
            .mockRejectedValue(
              new Error(
                SeedlessOnboardingControllerErrorMessage.FailedToFetchAuthPubKey,
              ),
            ),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:getState',
          jest.fn().mockReturnValue({}),
        );
        const vaultError = new Error(
          SeedlessOnboardingControllerErrorMessage.VaultError,
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockRejectedValue(vaultError),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest.fn().mockReturnValue({ isUnlocked: true }),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:setLocked',
          jest.fn().mockResolvedValue(undefined),
        );
        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'local-password',
          ),
        ).rejects.toBe(vaultError);
        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:setLocked',
          { skipSeedlessOperationLock: true },
        );
      });
    });

    for (const { operation, checkpoint } of [
      {
        operation: SeedlessOnboardingOperation.PasswordSync,
        checkpoint: SeedlessOnboardingCheckpoint.LocalStatePending,
      },
      {
        operation: SeedlessOnboardingOperation.PasswordChange,
        checkpoint: SeedlessOnboardingCheckpoint.RemotePasswordPending,
      },
      {
        operation: SeedlessOnboardingOperation.AddNewSecretData,
        checkpoint: SeedlessOnboardingCheckpoint.RemoteSecretPending,
      },
    ]) {
      it(`does not bypass a pending ${operation} operation when the remote check fails`, async () => {
        await withService(async ({ rootMessenger, serviceMessenger }) => {
          registerSocialLoginState(rootMessenger);
          const error = new Error(
            SeedlessOnboardingControllerErrorMessage.FailedToFetchAuthPubKey,
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:resolvePasswordSyncState',
            jest.fn().mockRejectedValue(error),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:getState',
            jest.fn().mockReturnValue({
              seedlessOperationLifecycle: {
                operation,
                checkpoint,
              },
            }),
          );
          rootMessenger.registerActionHandler(
            'KeyringController:getState',
            jest.fn().mockReturnValue({ isUnlocked: false }),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:setLocked',
            jest.fn().mockResolvedValue(undefined),
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'password',
            ),
          ).rejects.toBe(error);
          expect(callSpy).not.toHaveBeenCalledWith(
            'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
            expect.anything(),
          );
        });
      });
    }

    it('syncs the Keyring with the global password when the password is outdated', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockRejectedValue(new Error('Incorrect password')),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
          jest.fn().mockResolvedValue('keyring-encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:changePassword',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:exportEncryptionKey',
          jest.fn().mockResolvedValue('encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:completePasswordChange',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:revokePendingRefreshTokens',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:identifyIncompleteMetadataBackup',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).resolves.toBeUndefined();

        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:verifyPassword',
          'global-password',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:reconcilePassword',
          {
            globalPassword: 'global-password',
            maxKeyChainLength: 20,
          },
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          { encryptionKey: 'keyring-encryption-key' },
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SentryTracingService:bufferedTrace',
          {
            name: TraceName.OnboardingSocialLoginPasswordSync,
            op: TraceOperation.OnboardingSecurityOp,
          },
        );
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:changePassword',
          'global-password',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:exportEncryptionKey',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          'encryption-key',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:completePasswordChange',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:revokePendingRefreshTokens',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:identifyIncompleteMetadataBackup',
          'global-password',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SentryTracingService:bufferedEndTrace',
          {
            name: TraceName.OnboardingSocialLoginPasswordSync,
            data: { success: true },
          },
        );
      });
    });

    it('unlocks the Keyring before syncing its encryption key for KEY_SYNC_PENDING recovery', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.SyncKey),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:exportEncryptionKey',
          jest.fn().mockResolvedValue('encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:completePasswordChange',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).resolves.toBeUndefined();

        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          { password: 'global-password' },
        );
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:exportEncryptionKey',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          'encryption-key',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:completePasswordChange',
        );
      });
    });

    it('unlocks with the password and skips the stored key when the Keyring already uses the new password for LOCAL_PASSWORD_PENDING recovery', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:exportEncryptionKey',
          jest.fn().mockResolvedValue('encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:completePasswordChange',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:revokePendingRefreshTokens',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:identifyIncompleteMetadataBackup',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).resolves.toBeUndefined();

        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          { password: 'global-password' },
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          { encryptionKey: expect.anything() },
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'KeyringController:changePassword',
          expect.anything(),
        );
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:exportEncryptionKey',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          'encryption-key',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:completePasswordChange',
        );
      });
    });

    it('locks the wallet and rethrows when KeyringController:changePassword fails', async () => {
      const error = new Error('Failed to change password');

      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockRejectedValue(new Error('Incorrect password')),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
          jest.fn().mockResolvedValue('keyring-encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:changePassword',
          jest.fn().mockRejectedValue(error),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:setLocked',
          jest.fn().mockResolvedValue(undefined),
        );
        // The unlock succeeded before `changePassword` failed, so the Keyring
        // is unlocked and must be locked again.
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest.fn().mockReturnValue({ isUnlocked: true }),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');
        const captureExceptionSpy = jest.spyOn(
          serviceMessenger,
          'captureException',
        );

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).rejects.toThrow(error);

        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:changePassword',
          'global-password',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'LegacyBackgroundApiService:setLocked',
          { skipSeedlessOperationLock: true },
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SentryTracingService:bufferedEndTrace',
          {
            name: TraceName.OnboardingSocialLoginPasswordSync,
            data: { success: false },
          },
        );
        expect(captureExceptionSpy).toHaveBeenCalledWith(
          createSentryError(
            TraceName.OnboardingSocialLoginPasswordSyncError,
            error,
          ),
        );
      });
    });

    it('locks the seedless controller and rethrows when the keyring is still locked after reconcilePassword', async () => {
      const error = new Error('Failed to submit encryption key');

      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockRejectedValue(new Error('Incorrect password')),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
          jest.fn().mockResolvedValue('keyring-encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockRejectedValue(error),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:setLocked',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:setLocked',
          jest.fn().mockResolvedValue(undefined),
        );
        // The Keyring unlock failed, so the Keyring is still locked.
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest.fn().mockReturnValue({ isUnlocked: false }),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).rejects.toThrow(error);

        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:setLocked',
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'LegacyBackgroundApiService:setLocked',
          expect.anything(),
        );
      });
    });

    it('rethrows the original error when locking the seedless controller fails', async () => {
      const error = new Error('Failed to submit encryption key');

      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockRejectedValue(new Error('Incorrect password')),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
          jest.fn().mockResolvedValue('keyring-encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
          jest.fn().mockRejectedValue(error),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:setLocked',
          jest.fn().mockRejectedValue(new Error('Failed to lock')),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest.fn().mockReturnValue({ isUnlocked: false }),
        );

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).rejects.toThrow(error);
      });
    });

    it('throws an outdated password error when the keyring password is valid but the global password is reported as incorrect', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:resolvePasswordSyncState',
          jest.fn().mockResolvedValue(PasswordSyncInstruction.PasswordOutdated),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:verifyPassword',
          jest.fn().mockResolvedValue(undefined),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:reconcilePassword',
          jest
            .fn()
            .mockRejectedValue(
              new RecoveryError(
                SeedlessOnboardingControllerErrorMessage.IncorrectPassword,
              ),
            ),
        );
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest.fn().mockReturnValue({ isUnlocked: false }),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
            'global-password',
          ),
        ).rejects.toThrow(
          SeedlessOnboardingControllerErrorMessage.OutdatedPassword,
        );

        expect(callSpy).not.toHaveBeenCalledWith(
          'SeedlessOnboardingController:loadKeyringEncryptionKey',
        );
        expect(callSpy).not.toHaveBeenCalledWith(
          'LegacyBackgroundApiService:setLocked',
          expect.anything(),
        );
      });
    });

    /**
     * Registers the handlers for a recovery attempt where
     * `SeedlessOnboardingController:reconcilePassword` rejects.
     *
     * @param options - The options.
     * @param options.rootMessenger - The root messenger.
     * @param options.instruction - The instruction reported by the controller.
     * @param options.isKeyringPasswordValid - Whether the submitted password
     * unlocks the Keyring.
     * @param options.reconcilePasswordError - The error `reconcilePassword`
     * rejects with.
     */
    const registerRecoveryHandlers = ({
      rootMessenger,
      instruction,
      isKeyringPasswordValid,
      reconcilePasswordError,
    }: {
      rootMessenger: TestRootMessenger;
      instruction: PasswordSyncInstruction;
      isKeyringPasswordValid: boolean;
      reconcilePasswordError: Error;
    }) => {
      registerSocialLoginState(rootMessenger);
      rootMessenger.registerActionHandler(
        'SeedlessOnboardingController:resolvePasswordSyncState',
        jest.fn().mockResolvedValue(instruction),
      );
      rootMessenger.registerActionHandler(
        'KeyringController:verifyPassword',
        isKeyringPasswordValid
          ? jest.fn().mockResolvedValue(undefined)
          : jest.fn().mockRejectedValue(new Error('Incorrect password')),
      );
      rootMessenger.registerActionHandler(
        'SeedlessOnboardingController:reconcilePassword',
        jest.fn().mockRejectedValue(reconcilePasswordError),
      );
      rootMessenger.registerActionHandler(
        'KeyringController:getState',
        jest.fn().mockReturnValue({ isUnlocked: false }),
      );
    };

    // Scenario E of the Seedless password-change test cases: the password
    // change was interrupted at `LOCAL_PASSWORD_PENDING`. The Seedless vault
    // is already on the new global password, but the Keyring still uses the
    // previous one.
    describe('when the password change was interrupted at LOCAL_PASSWORD_PENDING', () => {
      it('throws an outdated password error when the previous password is submitted', async () => {
        await withService(async ({ rootMessenger, serviceMessenger }) => {
          // The previous password still unlocks the Keyring, but the Seedless
          // vault (already on the new password) rejects it.
          registerRecoveryHandlers({
            rootMessenger,
            instruction: PasswordSyncInstruction.ReconcileKeyring,
            isKeyringPasswordValid: true,
            reconcilePasswordError: new Error('Incorrect password'),
          });

          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'previous-password',
            ),
          ).rejects.toThrow(
            SeedlessOnboardingControllerErrorMessage.OutdatedPassword,
          );

          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedEndTrace',
            {
              name: TraceName.OnboardingSocialLoginPasswordSync,
              data: { success: false },
            },
          );
          expect(callSpy).not.toHaveBeenCalledWith(
            'SeedlessOnboardingController:loadKeyringEncryptionKey',
          );
        });
      });

      it('rethrows the incorrect password error when the submitted password does not unlock the Keyring either', async () => {
        const error = new Error('Incorrect password');

        await withService(async ({ rootMessenger }) => {
          registerRecoveryHandlers({
            rootMessenger,
            instruction: PasswordSyncInstruction.ReconcileKeyring,
            isKeyringPasswordValid: false,
            reconcilePasswordError: error,
          });

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'wrong-password',
            ),
          ).rejects.toBe(error);
        });
      });

      it('does not report a wrong password to Sentry', async () => {
        await withService(async ({ rootMessenger, serviceMessenger }) => {
          registerRecoveryHandlers({
            rootMessenger,
            instruction: PasswordSyncInstruction.ReconcileKeyring,
            isKeyringPasswordValid: false,
            reconcilePasswordError: new Error('Incorrect password'),
          });

          const captureExceptionSpy = jest.spyOn(
            serviceMessenger,
            'captureException',
          );

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'wrong-password',
            ),
          ).rejects.toThrow('Incorrect password');

          expect(captureExceptionSpy).not.toHaveBeenCalled();
        });
      });

      it('reports an unrelated recovery error to Sentry', async () => {
        const error = new Error('Something else went wrong');

        await withService(async ({ rootMessenger, serviceMessenger }) => {
          registerRecoveryHandlers({
            rootMessenger,
            instruction: PasswordSyncInstruction.ReconcileKeyring,
            isKeyringPasswordValid: false,
            reconcilePasswordError: error,
          });

          const captureExceptionSpy = jest.spyOn(
            serviceMessenger,
            'captureException',
          );

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'global-password',
            ),
          ).rejects.toBe(error);

          expect(captureExceptionSpy).toHaveBeenCalledWith(
            createSentryError(
              TraceName.OnboardingSocialLoginPasswordSyncError,
              error,
            ),
          );
        });
      });

      it('does not start the password sync trace when the keyring password check fails unexpectedly', async () => {
        const error = new Error('Vault decryption failed');

        await withService(async ({ rootMessenger, serviceMessenger }) => {
          registerSocialLoginState(rootMessenger);
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:resolvePasswordSyncState',
            jest
              .fn()
              .mockResolvedValue(PasswordSyncInstruction.ReconcileKeyring),
          );
          rootMessenger.registerActionHandler(
            'KeyringController:verifyPassword',
            jest.fn().mockRejectedValue(error),
          );
          rootMessenger.registerActionHandler(
            'KeyringController:getState',
            jest.fn().mockReturnValue({ isUnlocked: false }),
          );

          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'global-password',
            ),
          ).rejects.toBe(error);

          expect(callSpy).not.toHaveBeenCalledWith(
            'SentryTracingService:bufferedTrace',
            expect.objectContaining({
              name: TraceName.OnboardingSocialLoginPasswordSync,
            }),
          );
          expect(callSpy).not.toHaveBeenCalledWith(
            'SentryTracingService:bufferedEndTrace',
            expect.anything(),
          );
        });
      });

      it('rethrows unrelated errors without mapping them to an outdated password', async () => {
        const error = new Error('Something else went wrong');

        await withService(async ({ rootMessenger }) => {
          registerRecoveryHandlers({
            rootMessenger,
            instruction: PasswordSyncInstruction.ReconcileKeyring,
            isKeyringPasswordValid: true,
            reconcilePasswordError: error,
          });

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'global-password',
            ),
          ).rejects.toBe(error);
        });
      });
    });

    // Scenario F of the Seedless password-change test cases: the password
    // change was interrupted at `KEY_SYNC_PENDING`. The Seedless vault and the
    // Keyring are both on the new global password, so the previous password is
    // indistinguishable from a mistyped one.
    describe('when the password change was interrupted at KEY_SYNC_PENDING', () => {
      it('rethrows the incorrect password error instead of reporting an outdated password', async () => {
        const error = new Error('Incorrect password');

        await withService(async ({ rootMessenger }) => {
          registerRecoveryHandlers({
            rootMessenger,
            instruction: PasswordSyncInstruction.SyncKey,
            isKeyringPasswordValid: false,
            reconcilePasswordError: error,
          });

          await expect(
            rootMessenger.call(
              'SeedlessOnboardingService:syncPasswordAndUnlockWallet',
              'previous-password',
            ),
          ).rejects.toBe(error);
        });
      });
    });
  });

  describe('setLocked', () => {
    it('locks the seedless onboarding controller during a social login flow', async () => {
      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger);
        const setLockedControllerMock = jest.fn().mockResolvedValue(undefined);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:setLocked',
          setLockedControllerMock,
        );

        await rootMessenger.call('SeedlessOnboardingService:setLocked');

        expect(setLockedControllerMock).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('addNewPrivateKeyBackup', () => {
    const privateKey =
      '0000000000000000000000000000000000000000000000000000000000000001';
    const privateKeyBytes = hexToBytes(add0x(privateKey));

    it('runs migrations and then adds the private key as secret data', async () => {
      await withService(async ({ rootMessenger, service }) => {
        registerSocialLoginState(rootMessenger);
        const runMigrationsHandler = jest.fn().mockResolvedValue(false);
        const addNewSecretDataHandler = jest.fn().mockResolvedValue(undefined);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:runMigrations',
          runMigrationsHandler,
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:getState',
          jest.fn().mockReturnValue({ migrationVersion: 0 }),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:addNewSecretData',
          addNewSecretDataHandler,
        );

        await service.addNewPrivateKeyBackup(privateKey, 'keyring-id', true);

        expect(runMigrationsHandler).toHaveBeenCalledTimes(1);
        expect(addNewSecretDataHandler).toHaveBeenCalledWith(
          privateKeyBytes,
          EncAccountDataType.ImportedPrivateKey,
          { keyringId: 'keyring-id' },
        );
        expect(runMigrationsHandler.mock.invocationCallOrder[0]).toBeLessThan(
          addNewSecretDataHandler.mock.invocationCallOrder[0],
        );
      });
    });

    it('updates only the local backup metadata when syncWithSocial is false', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        const updateBackupMetadataStateHandler = jest.fn();
        const addNewSecretDataHandler = jest.fn();
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:updateBackupMetadataState',
          updateBackupMetadataStateHandler,
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:addNewSecretData',
          addNewSecretDataHandler,
        );
        const callSpy = jest.spyOn(serviceMessenger, 'call');

        await rootMessenger.call(
          'SeedlessOnboardingService:addNewPrivateKeyBackup',
          privateKey,
          'keyring-id',
          false,
        );

        expect(addNewSecretDataHandler).not.toHaveBeenCalled();
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:updateBackupMetadataState',
          {
            keyringId: 'keyring-id',
            data: privateKeyBytes,
            type: SecretType.PrivateKey,
          },
        );
      });
    });

    it('rethrows and logs when adding the secret data fails', async () => {
      await withService(async ({ rootMessenger }) => {
        registerSocialLoginState(rootMessenger, { completedOnboarding: false });
        const error = new Error('add failed');
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:addNewSecretData',
          jest.fn().mockRejectedValue(error),
        );

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:addNewPrivateKeyBackup',
            privateKey,
            'keyring-id',
            true,
          ),
        ).rejects.toThrow(error);
      });
    });
  });

  describe('addNewSeedPhraseBackup', () => {
    const mnemonic =
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

    it('captures the error and rethrows when adding secret data fails', async () => {
      await withService(
        async ({ rootMessenger, service, serviceMessenger }) => {
          const error = new Error('add failed');
          rootMessenger.registerActionHandler(
            'OnboardingController:getState',
            jest.fn().mockReturnValue({ completedOnboarding: false }),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:addNewSecretData',
            jest.fn().mockRejectedValue(error),
          );

          const captureExceptionSpy = jest.spyOn(
            serviceMessenger,
            'captureException',
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await expect(
            service.addNewSeedPhraseBackup(mnemonic, 'keyring-id', true),
          ).rejects.toThrow('add failed');

          expect(captureExceptionSpy).toHaveBeenCalledWith(
            createSentryError(TraceName.OnboardingAddSrpError, error),
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedTrace',
            {
              name: TraceName.OnboardingAddSrp,
              op: TraceOperation.OnboardingSecurityOp,
            },
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedEndTrace',
            {
              name: TraceName.OnboardingAddSrp,
              data: { success: false },
            },
          );
        },
      );
    });

    it('updates only the local backup metadata when syncWithSocial is false', async () => {
      await withService(
        async ({ rootMessenger, service, serviceMessenger }) => {
          const updateBackupMetadataStateHandler = jest.fn();
          const addNewSecretDataHandler = jest.fn();
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:updateBackupMetadataState',
            updateBackupMetadataStateHandler,
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:addNewSecretData',
            addNewSecretDataHandler,
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await service.addNewSeedPhraseBackup(mnemonic, 'keyring-id', false);

          expect(addNewSecretDataHandler).not.toHaveBeenCalled();
          expect(callSpy).toHaveBeenCalledWith(
            'SeedlessOnboardingController:updateBackupMetadataState',
            {
              keyringId: 'keyring-id',
              data: expect.any(Uint8Array),
              type: SecretType.Mnemonic,
            },
          );
        },
      );
    });
  });

  describe('createSeedPhraseBackup', () => {
    const mnemonic =
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    const encodedSeedPhrase = Array.from(
      Buffer.from(mnemonic, 'utf8').values(),
    );

    it('creates the backup and stores the keyring encryption key', async () => {
      await withService(
        async ({ rootMessenger, service, serviceMessenger }) => {
          const createBackupHandler = jest.fn().mockResolvedValue(undefined);
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:createToprfKeyAndBackupSeedPhrase',
            createBackupHandler,
          );
          rootMessenger.registerActionHandler(
            'KeyringController:exportEncryptionKey',
            jest.fn().mockResolvedValue('encryption-key'),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:storeKeyringEncryptionKey',
            jest.fn().mockResolvedValue(undefined),
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await service.createSeedPhraseBackup(
            'password',
            encodedSeedPhrase,
            'keyring-id',
          );

          expect(createBackupHandler).toHaveBeenCalledWith(
            'password',
            expect.any(Uint8Array),
            'keyring-id',
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SeedlessOnboardingController:storeKeyringEncryptionKey',
            'encryption-key',
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedEndTrace',
            {
              name: TraceName.OnboardingCreateKeyAndBackupSrp,
              data: { success: true },
            },
          );
        },
      );
    });

    it('captures the error and rethrows when backup creation fails', async () => {
      await withService(
        async ({ rootMessenger, service, serviceMessenger }) => {
          const error = new Error('backup failed');
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:createToprfKeyAndBackupSeedPhrase',
            jest.fn().mockRejectedValue(error),
          );

          const captureExceptionSpy = jest.spyOn(
            serviceMessenger,
            'captureException',
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await expect(
            service.createSeedPhraseBackup(
              'password',
              encodedSeedPhrase,
              'keyring-id',
            ),
          ).rejects.toThrow('backup failed');

          expect(captureExceptionSpy).toHaveBeenCalledWith(
            createSentryError(
              TraceName.OnboardingCreateKeyAndBackupSrpError,
              error,
            ),
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedTrace',
            {
              name: TraceName.OnboardingCreateKeyAndBackupSrp,
              op: TraceOperation.OnboardingSecurityOp,
            },
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedEndTrace',
            {
              name: TraceName.OnboardingCreateKeyAndBackupSrp,
              data: { success: false },
            },
          );
        },
      );
    });
  });

  describe('updateRestoredSeedPhraseBackup', () => {
    it('updates the backup metadata and stores the keyring encryption key', async () => {
      await withService(async ({ rootMessenger, serviceMessenger }) => {
        rootMessenger.registerActionHandler(
          'KeyringController:getState',
          jest
            .fn()
            .mockReturnValue({ keyrings: [{ metadata: { id: 'kr1' } }] }),
        );
        const updateBackupMetadataStateHandler = jest.fn();
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:updateBackupMetadataState',
          updateBackupMetadataStateHandler,
        );
        rootMessenger.registerActionHandler(
          'KeyringController:exportEncryptionKey',
          jest.fn().mockResolvedValue('encryption-key'),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          jest.fn().mockResolvedValue(undefined),
        );

        const callSpy = jest.spyOn(serviceMessenger, 'call');
        const seedPhrase = new Uint8Array([1, 2, 3]);

        await expect(
          rootMessenger.call(
            'SeedlessOnboardingService:updateRestoredSeedPhraseBackup',
            seedPhrase,
          ),
        ).resolves.toBeUndefined();

        expect(updateBackupMetadataStateHandler).toHaveBeenCalledWith({
          keyringId: 'kr1',
          data: seedPhrase,
          type: SecretType.Mnemonic,
        });
        expect(callSpy).toHaveBeenCalledWith(
          'KeyringController:exportEncryptionKey',
        );
        expect(callSpy).toHaveBeenCalledWith(
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
          'encryption-key',
        );
      });
    });
  });

  describe('syncSeedPhrases', () => {
    it('imports private key and seed phrase secrets that are not backed up locally', async () => {
      await withService(
        async ({ rootMessenger, service, serviceMessenger }) => {
          const privateKeyData = new Uint8Array(32).fill(1);
          registerSocialLoginState(rootMessenger);
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:fetchAllSecretData',
            jest.fn().mockResolvedValue([
              {
                data: new Uint8Array(new Uint16Array([0, 1, 2047]).buffer),
                type: SecretType.Mnemonic,
              },
              {
                data: new Uint8Array(new Uint16Array([2]).buffer),
                type: SecretType.Mnemonic,
              },
              { data: privateKeyData, type: SecretType.PrivateKey },
            ]),
          );
          rootMessenger.registerActionHandler(
            'SeedlessOnboardingController:getSecretDataBackupState',
            jest.fn().mockReturnValue(null),
          );
          const importAccountHandler = jest.fn().mockResolvedValue(undefined);
          const importMnemonicHandler = jest.fn().mockResolvedValue(undefined);
          rootMessenger.registerActionHandler(
            'LegacyBackgroundApiService:importAccountWithStrategy',
            importAccountHandler,
          );
          rootMessenger.registerActionHandler(
            'LegacyBackgroundApiService:importMnemonicToVault',
            importMnemonicHandler,
          );
          const callSpy = jest.spyOn(serviceMessenger, 'call');

          await service.syncSeedPhrases();

          expect(importMnemonicHandler).toHaveBeenCalledTimes(1);
          expect(importMnemonicHandler).toHaveBeenCalledWith('able', {
            shouldCreateSocialBackup: false,
            shouldSelectAccount: false,
          });
          expect(importAccountHandler).toHaveBeenCalledWith(
            AccountImportStrategy.privateKey,
            [expect.any(String)],
            {
              shouldCreateSocialBackup: false,
              shouldSelectAccount: false,
            },
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedTrace',
            {
              name: TraceName.OnboardingFetchSrps,
              op: TraceOperation.OnboardingSecurityOp,
            },
          );
          expect(callSpy).toHaveBeenCalledWith(
            'SentryTracingService:bufferedEndTrace',
            {
              name: TraceName.OnboardingFetchSrps,
              data: { success: true },
            },
          );
        },
      );
    });

    it('skips secrets that are already backed up locally', async () => {
      await withService(async ({ rootMessenger, service }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:fetchAllSecretData',
          jest.fn().mockResolvedValue([
            {
              data: new Uint8Array(new Uint16Array([0, 1, 2047]).buffer),
              type: SecretType.Mnemonic,
            },
            {
              data: new Uint8Array(new Uint16Array([2]).buffer),
              type: SecretType.Mnemonic,
            },
          ]),
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:getSecretDataBackupState',
          jest.fn().mockReturnValue('existing-hash'),
        );
        const importMnemonicHandler = jest.fn();
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:importMnemonicToVault',
          importMnemonicHandler,
        );

        await service.syncSeedPhrases();

        expect(importMnemonicHandler).not.toHaveBeenCalled();
      });
    });

    it('throws and captures the error when no root SRP is found', async () => {
      await withService(async ({ rootMessenger, service }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:fetchAllSecretData',
          jest.fn().mockResolvedValue([]),
        );

        await expect(service.syncSeedPhrases()).rejects.toThrow(
          'No root SRP found',
        );
      });
    });
  });

  describe('restoreSocialBackupAndGetSeedPhrase', () => {
    const seedPhrase = 'abandon ability zoo';

    it('restores the root seed phrase and then the remaining secrets', async () => {
      await withService(async ({ rootMessenger, service }) => {
        const restoreVaultWithPasswordHandler = jest.fn().mockResolvedValue([
          {
            data: new Uint8Array(new Uint16Array([0, 1, 2047]).buffer),
            type: SecretType.Mnemonic,
          },
          { data: new Uint8Array(32).fill(1), type: SecretType.PrivateKey },
        ]);
        const createNewVaultAndRestoreHandler = jest
          .fn()
          .mockResolvedValue(undefined);
        const importAccountHandler = jest.fn().mockResolvedValue(undefined);
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:restoreVaultWithPassword',
          restoreVaultWithPasswordHandler,
        );
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:getSecretDataBackupState',
          jest.fn().mockReturnValue(null),
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:createNewVaultAndRestore',
          createNewVaultAndRestoreHandler,
        );
        rootMessenger.registerActionHandler(
          'LegacyBackgroundApiService:importAccountWithStrategy',
          importAccountHandler,
        );

        const result = await service.restoreSocialBackupAndGetSeedPhrase('pw');

        expect(result).toBe(seedPhrase);
        expect(restoreVaultWithPasswordHandler).toHaveBeenCalledWith({
          password: 'pw',
        });
        expect(createNewVaultAndRestoreHandler).toHaveBeenCalledWith(
          'pw',
          Array.from(Buffer.from(seedPhrase, 'utf8').values()),
        );
        expect(importAccountHandler).toHaveBeenCalledWith(
          AccountImportStrategy.privateKey,
          [expect.any(String)],
          {
            shouldCreateSocialBackup: false,
            shouldSelectAccount: false,
          },
        );
        expect(
          createNewVaultAndRestoreHandler.mock.invocationCallOrder[0],
        ).toBeLessThan(importAccountHandler.mock.invocationCallOrder[0]);
      });
    });

    it('rethrows errors from the social backup fetch', async () => {
      await withService(async ({ rootMessenger, service }) => {
        registerSocialLoginState(rootMessenger);
        rootMessenger.registerActionHandler(
          'SeedlessOnboardingController:restoreVaultWithPassword',
          jest.fn().mockRejectedValue(new Error('fetch failed')),
        );

        await expect(
          service.restoreSocialBackupAndGetSeedPhrase('pw'),
        ).rejects.toThrow('fetch failed');
      });
    });
  });
});
