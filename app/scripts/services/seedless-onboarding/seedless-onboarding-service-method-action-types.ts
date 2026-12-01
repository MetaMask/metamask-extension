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
 * Union of all SeedlessOnboardingService action types.
 */
export type SeedlessOnboardingServiceMethodActions =
  | SeedlessOnboardingServiceCheckIsSeedlessPasswordOutdatedAction
  | SeedlessOnboardingServiceSyncPasswordAndUnlockWalletAction;
