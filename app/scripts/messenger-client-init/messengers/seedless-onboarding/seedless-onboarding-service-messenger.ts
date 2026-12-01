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
  return serviceMessenger;
}
