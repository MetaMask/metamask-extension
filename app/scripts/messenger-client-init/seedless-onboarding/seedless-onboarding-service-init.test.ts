import { MessengerClientInitRequest } from '../types';
import { getSeedlessOnboardingServiceMessenger } from '../messengers/seedless-onboarding';
import { getRootMessenger } from '../../lib/messenger';
import { buildControllerInitRequestMock } from '../test/utils';
import { SeedlessOnboardingService } from '../../services/seedless-onboarding/seedless-onboarding-service';
import type { SeedlessOnboardingServiceMessenger } from '../../services/seedless-onboarding/types';
import { SeedlessOnboardingServiceInit } from './seedless-onboarding-service-init';

function buildInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<SeedlessOnboardingServiceMessenger>
> {
  const baseControllerMessenger = getRootMessenger<never, never>();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getSeedlessOnboardingServiceMessenger(
      baseControllerMessenger,
    ),
    initMessenger: undefined,
  };
}

describe('SeedlessOnboardingServiceInit', () => {
  it('returns the service instance', () => {
    const requestMock = buildInitRequestMock();

    expect(
      SeedlessOnboardingServiceInit(requestMock).messengerClient,
    ).toBeInstanceOf(SeedlessOnboardingService);
  });
});
