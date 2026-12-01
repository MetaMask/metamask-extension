/**
 * This file is auto generated.
 * Do not edit manually.
 */

import type { SeedlessOnboardingService } from './seedless-onboarding-service';

/**
 * Checks if the seedless password is outdated.
 *
 * @param args - The arguments for the checkIsSeedlessPasswordOutdated method.
 * @param args.skipCache - whether to skip the cache @default false
 * @param args.captureSentryError - whether to capture the sentry error. @default false
 * @returns true if the password is outdated, false otherwise, undefined if the flow is not seedless
 */
export type SeedlessOnboardingServiceCheckIsSeedlessPasswordOutdatedAction = {
  type: `SeedlessOnboardingService:checkIsSeedlessPasswordOutdated`;
  handler: SeedlessOnboardingService['checkIsSeedlessPasswordOutdated'];
};

/**
 * Sync latest global seedless password and override the current device password with latest global password.
 * Unlock the vault with the latest global password.
 *
 * @param password - latest global seedless password
 * @returns
 */
export type SeedlessOnboardingServiceSyncPasswordAndUnlockWalletAction = {
  type: `SeedlessOnboardingService:syncPasswordAndUnlockWallet`;
  handler: SeedlessOnboardingService['syncPasswordAndUnlockWallet'];
};

/**
 * Changes the wallet password.
 *
 * If the flow is social login flow, it will also change the password for the seedless onboarding controller.
 *
 * @param newPassword - The new password.
 * @param oldPassword - The old password.
 */
export type SeedlessOnboardingServiceChangePasswordAction = {
  type: `SeedlessOnboardingService:changePassword`;
  handler: SeedlessOnboardingService['changePassword'];
};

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
export type SeedlessOnboardingServiceChangePasswordWithPasskeyVerificationAction =
  {
    type: `SeedlessOnboardingService:changePasswordWithPasskeyVerification`;
    handler: SeedlessOnboardingService['changePasswordWithPasskeyVerification'];
  };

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
export type SeedlessOnboardingServiceAddNewPrivateKeyBackupAction = {
  type: `SeedlessOnboardingService:addNewPrivateKeyBackup`;
  handler: SeedlessOnboardingService['addNewPrivateKeyBackup'];
};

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
export type SeedlessOnboardingServiceAddNewSeedPhraseBackupAction = {
  type: `SeedlessOnboardingService:addNewSeedPhraseBackup`;
  handler: SeedlessOnboardingService['addNewSeedPhraseBackup'];
};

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
export type SeedlessOnboardingServiceCreateSeedPhraseBackupAction = {
  type: `SeedlessOnboardingService:createSeedPhraseBackup`;
  handler: SeedlessOnboardingService['createSeedPhraseBackup'];
};

/**
 * Stores the current keyring encryption key in the Seedless onboarding
 * controller state.
 *
 * The recovery coordinator is responsible for lifecycle advancement and
 * verifying any remote synchronization after this local state update.
 */
export type SeedlessOnboardingServiceSyncKeyringEncryptionKeyAction = {
  type: `SeedlessOnboardingService:syncKeyringEncryptionKey`;
  handler: SeedlessOnboardingService['syncKeyringEncryptionKey'];
};

/**
 * Fetches and restores the seed phrase from the metadata store using the social login and restore the vault using the seed phrase.
 *
 * @param password - The password.
 * @returns The seed phrase.
 */
export type SeedlessOnboardingServiceRestoreSocialBackupAndGetSeedPhraseAction =
  {
    type: `SeedlessOnboardingService:restoreSocialBackupAndGetSeedPhrase`;
    handler: SeedlessOnboardingService['restoreSocialBackupAndGetSeedPhrase'];
  };

/**
 * Syncs the seed phrases with the social login flow.
 */
export type SeedlessOnboardingServiceSyncSeedPhrasesAction = {
  type: `SeedlessOnboardingService:syncSeedPhrases`;
  handler: SeedlessOnboardingService['syncSeedPhrases'];
};

/**
 * Union of all SeedlessOnboardingService action types.
 */
export type SeedlessOnboardingServiceMethodActions =
  | SeedlessOnboardingServiceCheckIsSeedlessPasswordOutdatedAction
  | SeedlessOnboardingServiceSyncPasswordAndUnlockWalletAction
  | SeedlessOnboardingServiceChangePasswordAction
  | SeedlessOnboardingServiceChangePasswordWithPasskeyVerificationAction
  | SeedlessOnboardingServiceAddNewPrivateKeyBackupAction
  | SeedlessOnboardingServiceAddNewSeedPhraseBackupAction
  | SeedlessOnboardingServiceCreateSeedPhraseBackupAction
  | SeedlessOnboardingServiceSyncKeyringEncryptionKeyAction
  | SeedlessOnboardingServiceRestoreSocialBackupAndGetSeedPhraseAction
  | SeedlessOnboardingServiceSyncSeedPhrasesAction;
