/**
 * This file is auto generated.
 * Do not edit manually.
 */

import type { SeedlessOnboardingService } from './seedless-onboarding-service';

/**
 * Locks the Seedless onboarding controller for Social Login wallets.
 *
 * Holds the Seedless operation lock while it locks the controller. It does
 * not lock the Keyring. The caller locks the Keyring after this method
 * returns.
 *
 * @param options - The options for setting the locked state.
 * @param options.skipSeedlessOperationLock - If true, the Seedless operation
 * lock is not taken. Set this when the caller already holds that lock.
 */
export type SeedlessOnboardingServiceSetLockedAction = {
  type: `SeedlessOnboardingService:setLocked`;
  handler: SeedlessOnboardingService['setLocked'];
};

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
 * Submits the password to unlock the Seedless onboarding vault.
 *
 * @param password - The user's password.
 */
export type SeedlessOnboardingServiceSubmitPasswordAction = {
  type: `SeedlessOnboardingService:submitPassword`;
  handler: SeedlessOnboardingService['submitPassword'];
};

/**
 * Clears the Seedless onboarding controller state.
 */
export type SeedlessOnboardingServiceClearSeedlessStateAction = {
  type: `SeedlessOnboardingService:clearSeedlessState`;
  handler: SeedlessOnboardingService['clearSeedlessState'];
};

/**
 * Updates the local Seedless backup metadata for a seed phrase that was
 * restored into the vault, then syncs the Keyring encryption key.
 *
 * @param seedPhrase - The seed phrase, encoded as wordlist indices.
 */
export type SeedlessOnboardingServiceUpdateRestoredSeedPhraseBackupAction = {
  type: `SeedlessOnboardingService:updateRestoredSeedPhraseBackup`;
  handler: SeedlessOnboardingService['updateRestoredSeedPhraseBackup'];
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
  | SeedlessOnboardingServiceSetLockedAction
  | SeedlessOnboardingServiceCheckIsSeedlessPasswordOutdatedAction
  | SeedlessOnboardingServiceSyncPasswordAndUnlockWalletAction
  | SeedlessOnboardingServiceChangePasswordAction
  | SeedlessOnboardingServiceChangePasswordWithPasskeyVerificationAction
  | SeedlessOnboardingServiceAddNewPrivateKeyBackupAction
  | SeedlessOnboardingServiceAddNewSeedPhraseBackupAction
  | SeedlessOnboardingServiceCreateSeedPhraseBackupAction
  | SeedlessOnboardingServiceSubmitPasswordAction
  | SeedlessOnboardingServiceClearSeedlessStateAction
  | SeedlessOnboardingServiceUpdateRestoredSeedPhraseBackupAction
  | SeedlessOnboardingServiceRestoreSocialBackupAndGetSeedPhraseAction
  | SeedlessOnboardingServiceSyncSeedPhrasesAction;
