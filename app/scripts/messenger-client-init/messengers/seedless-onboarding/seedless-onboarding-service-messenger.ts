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
      'KeyringController:exportEncryptionKey',
      'KeyringController:getState',
      'KeyringController:verifyPassword',
      'LegacyBackgroundApiService:createNewVaultAndRestore',
      'LegacyBackgroundApiService:importAccountWithStrategy',
      'LegacyBackgroundApiService:importMnemonicToVault',
      'LegacyBackgroundApiService:setLocked',
      'LegacyBackgroundApiService:submitPasswordOrEncryptionKey',
      'OnboardingController:getIsSocialLoginFlow',
      'OnboardingController:getState',
      'PasskeyController:changePasswordWithPasskeyVerification',
      'SentryTracingService:bufferedEndTrace',
      'SentryTracingService:bufferedTrace',
      'SeedlessOnboardingController:addNewSecretData',
      'SeedlessOnboardingController:clearState',
      'SeedlessOnboardingController:changePassword',
      'SeedlessOnboardingController:completePasswordChange',
      'SeedlessOnboardingController:createToprfKeyAndBackupSeedPhrase',
      'SeedlessOnboardingController:fetchAllSecretData',
      'SeedlessOnboardingController:getSecretDataBackupState',
      'SeedlessOnboardingController:getState',
      'SeedlessOnboardingController:identifyIncompleteMetadataBackup',
      'SeedlessOnboardingController:loadKeyringEncryptionKey',
      'SeedlessOnboardingController:markPasswordChangeKeySyncPending',
      'SeedlessOnboardingController:reconcilePassword',
      'SeedlessOnboardingController:resolvePasswordSyncState',
      'SeedlessOnboardingController:restoreVaultWithPassword',
      'SeedlessOnboardingController:revokePendingRefreshTokens',
      'SeedlessOnboardingController:runMigrations',
      'SeedlessOnboardingController:setLocked',
      'SeedlessOnboardingController:storeKeyringEncryptionKey',
      'SeedlessOnboardingController:submitPassword',
      'SeedlessOnboardingController:updateBackupMetadataState',
    ],
  });
  return serviceMessenger;
}
