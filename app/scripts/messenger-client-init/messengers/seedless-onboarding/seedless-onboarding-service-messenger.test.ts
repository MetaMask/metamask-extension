import { Messenger } from '@metamask/messenger';

import { getRootMessenger } from '../../../lib/messenger';
import { getSeedlessOnboardingServiceMessenger } from './seedless-onboarding-service-messenger';

describe('getSeedlessOnboardingServiceMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();
    const seedlessOnboardingServiceMessenger =
      getSeedlessOnboardingServiceMessenger(messenger);

    expect(seedlessOnboardingServiceMessenger).toBeInstanceOf(Messenger);
  });
});
