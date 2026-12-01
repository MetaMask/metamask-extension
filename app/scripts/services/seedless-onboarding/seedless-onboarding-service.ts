import { Mutex } from 'async-mutex';
import { SERVICE_NAME } from './constants';
import type {
  SeedlessOnboardingServiceMessenger,
  SeedlessOnboardingServiceOptions,
  ServiceName,
} from './types';

/**
 * Coordinates the Seedless Onboarding (Social Login) flows that span the
 * Seedless Onboarding controller and the Keyring controller.
 *
 * All Seedless operations that mutate the Keyring encryption key or the
 * Seedless vault run under a single operation lock owned by this service.
 */
export class SeedlessOnboardingService {
  name: ServiceName = SERVICE_NAME;

  readonly #messenger: SeedlessOnboardingServiceMessenger;

  readonly #seedlessOperationMutex = new Mutex();

  /**
   * @param options - The service options.
   * @param options.messenger - The messenger used to communicate with other
   * controllers and services.
   */
  constructor({ messenger }: SeedlessOnboardingServiceOptions) {
    this.#messenger = messenger;
  }

  /**
   * The lock that serializes Seedless operations.
   *
   * @deprecated Only exposed while Seedless operations are moved out of the
   * `LegacyBackgroundApiService`. Remove once that service no longer runs any
   * Seedless operation.
   * @returns The Seedless operation lock.
   */
  get seedlessOperationMutex(): Mutex {
    return this.#seedlessOperationMutex;
  }
}
