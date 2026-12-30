import { MessengerClientInitFunction } from '../types';
import { SeedlessOnboardingService } from '../../services/seedless-onboarding/seedless-onboarding-service';
import type { SeedlessOnboardingServiceMessenger } from '../../services/seedless-onboarding/types';

export const SeedlessOnboardingServiceInit: MessengerClientInitFunction<
  SeedlessOnboardingService,
  SeedlessOnboardingServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new SeedlessOnboardingService({
    messenger: controllerMessenger,
  });

  return {
    messengerClient,
    memStateKey: null,
    persistedStateKey: null,
  };
};
