import type { Messenger } from '@metamask/messenger';
import type { SERVICE_NAME } from './constants';

export type ServiceName = typeof SERVICE_NAME;

/**
 * Actions that this service is allowed to call.
 */
export type AllowedActions = never;

/**
 * Events that this service is allowed to subscribe to.
 */
export type AllowedEvents = never;

/**
 * The messenger for the {@link SeedlessOnboardingService}.
 */
export type SeedlessOnboardingServiceMessenger = Messenger<
  ServiceName,
  AllowedActions,
  AllowedEvents
>;

/**
 * Options for the {@link SeedlessOnboardingService}.
 */
export type SeedlessOnboardingServiceOptions = {
  /**
   * The messenger used to communicate with other controllers and services.
   */
  messenger: SeedlessOnboardingServiceMessenger;
};
