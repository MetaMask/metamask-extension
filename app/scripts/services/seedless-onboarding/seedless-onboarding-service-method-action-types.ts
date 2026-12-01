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
 * Union of all SeedlessOnboardingService action types.
 */
export type SeedlessOnboardingServiceMethodActions =
  | SeedlessOnboardingServiceCheckIsSeedlessPasswordOutdatedAction
  | SeedlessOnboardingServiceSyncPasswordAndUnlockWalletAction
  | SeedlessOnboardingServiceChangePasswordAction
  | SeedlessOnboardingServiceChangePasswordWithPasskeyVerificationAction;
