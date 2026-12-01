import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import { RootMessenger } from '../../../lib/messenger';
import type { SeedlessOnboardingServiceMessenger } from '../../../services/seedless-onboarding/types';

/**
 * Get a restricted messenger for the SeedlessOnboardingService. This is
 * scoped to the actions and events that the SeedlessOnboardingService is
 * allowed to handle.
 *
 * @param messenger - The messenger to restrict.
 * @returns The restricted messenger.
 */
export function getSeedlessOnboardingServiceMessenger(
  messenger: RootMessenger<
    MessengerActions<SeedlessOnboardingServiceMessenger>,
    MessengerEvents<SeedlessOnboardingServiceMessenger>
  >,
) {
  const serviceMessenger: SeedlessOnboardingServiceMessenger = new Messenger({
    namespace: 'SeedlessOnboardingService',
    parent: messenger,
  });
  messenger.delegate({
    messenger: serviceMessenger,
    actions: [
      'KeyringController:changePassword',
      'KeyringController:getState',
      'KeyringController:verifyPassword',
      'LegacyBackgroundApiService:setLocked',
      'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
      'LegacyBackgroundApiService:syncKeyringEncryptionKey',
      'OnboardingController:getIsSocialLoginFlow',
      'OnboardingController:getState',
      'PasskeyController:changePasswordWithPasskeyVerification',
      'SentryTracingService:bufferedEndTrace',
      'SentryTracingService:bufferedTrace',
      'SeedlessOnboardingController:changePassword',
      'SeedlessOnboardingController:completePasswordChange',
      'SeedlessOnboardingController:identifyIncompleteMetadataBackup',
      'SeedlessOnboardingController:loadKeyringEncryptionKey',
      'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
      'SeedlessOnboardingController:reconcilePassword',
      'SeedlessOnboardingController:resolvePasswordSyncState',
      'SeedlessOnboardingController:revokePendingRefreshTokens',
      'SeedlessOnboardingController:setLocked',
    ],
  });
  return serviceMessenger;
}
