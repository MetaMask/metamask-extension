import { Messenger } from '@metamask/messenger';
import { Mutex } from 'async-mutex';
import { SeedlessOnboardingService } from './seedless-onboarding-service';
import type { SeedlessOnboardingServiceMessenger } from './types';

function buildService(): SeedlessOnboardingService {
  const messenger: SeedlessOnboardingServiceMessenger = new Messenger({
    namespace: 'SeedlessOnboardingService',
  });
  return new SeedlessOnboardingService({ messenger });
}

describe('SeedlessOnboardingService', () => {
  describe('seedlessOperationMutex', () => {
    it('returns the same lock on every read', () => {
      const service = buildService();

      expect(service.seedlessOperationMutex).toBeInstanceOf(Mutex);
      expect(service.seedlessOperationMutex).toBe(
        service.seedlessOperationMutex,
      );
    });

    it('gives each service instance its own lock', () => {
      expect(buildService().seedlessOperationMutex).not.toBe(
        buildService().seedlessOperationMutex,
      );
    });
  });
});
