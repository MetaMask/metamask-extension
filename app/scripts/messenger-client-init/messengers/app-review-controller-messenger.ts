import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import type { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';
import type {
  AppReviewControllerAllowedEvents,
  AppReviewControllerMessenger,
} from '@metamask-previews/app-review-controller';
import { RootMessenger } from '../../lib/messenger';

const APP_REVIEW_CONTROLLER_NAME = 'AppReviewController';

type AllowedInitializationActions = RemoteFeatureFlagControllerGetStateAction;

export type AppReviewControllerInitMessenger = ReturnType<
  typeof getAppReviewControllerInitMessenger
>;

/**
 * Create a messenger restricted to the allowed actions and events of the app
 * review controller. Shared Transaction/Bridge/Ramps subscriptions are wired
 * inside `@metamask/app-review-controller`.
 *
 * @param messenger - The base messenger used to create the restricted
 * messenger.
 */
export function getAppReviewControllerMessenger(
  messenger: RootMessenger<
    MessengerActions<AppReviewControllerMessenger>,
    | MessengerEvents<AppReviewControllerMessenger>
    | AppReviewControllerAllowedEvents
  >,
) {
  const appReviewMessenger: AppReviewControllerMessenger = new Messenger({
    namespace: APP_REVIEW_CONTROLLER_NAME,
    parent: messenger,
  });

  messenger.delegate({
    messenger: appReviewMessenger,
    events: [
      'TransactionController:transactionStatusUpdated',
      'BridgeStatusController:stateChange',
      'RampsController:orderStatusChanged',
    ],
  });

  return appReviewMessenger;
}

/**
 * Create a messenger for host-side AppReview platform hooks such as
 * feature-flag resolution.
 *
 * @param messenger - The root messenger.
 */
export function getAppReviewControllerInitMessenger(
  messenger: RootMessenger<AllowedInitializationActions, never>,
) {
  const initMessenger = new Messenger<
    'AppReviewControllerInit',
    AllowedInitializationActions,
    never,
    typeof messenger
  >({
    namespace: 'AppReviewControllerInit',
    parent: messenger,
  });

  messenger.delegate({
    messenger: initMessenger,
    actions: ['RemoteFeatureFlagController:getState'],
  });

  return initMessenger;
}
