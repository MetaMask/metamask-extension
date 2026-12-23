import {
  SnapController,
  SnapControllerMessenger,
} from '@metamask/snaps-controllers';
import {
  createDeferredPromise,
  Duration,
  inMilliseconds,
} from '@metamask/utils';
import { MessengerClientInitFunction } from '../types';
import {
  ExcludedSnapEndowments,
  ExcludedSnapPermissions,
} from '../../../../shared/constants/snaps/permissions';
import { encryptorFactory } from '../../lib/encryptor-factory';
import { SnapControllerInitMessenger } from '../messengers/snaps';
import { getBooleanFlag } from '../../lib/util';
import { OnboardingControllerState } from '../../controllers/onboarding';
import { getMnemonicSeed } from '../../controllers/permissions/snaps/utils';
import { isFlask } from '../../../../shared/lib/build-types';
import {
  gateOnBasicFunctionality,
  type WithGatedCallbacks,
} from '../../../../shared/lib/basic-functionality-token';
import { createBasicFunctionalityTokenReader } from '../../lib/basic-functionality-token';
import { getClientConfig } from './utils';

/**
 * Initialize the Snap controller.
 *
 * @param request - The request object.
 * @param request.initMessenger - The init messenger. This has access to
 * different functions than the controller messenger, and should be used for
 * initialization purposes only.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.persistedState - The persisted state of the extension.
 * @param request.preinstalledSnaps - The list of preinstalled Snaps.
 * @returns The initialized controller.
 */
export const SnapControllerInit: MessengerClientInitFunction<
  SnapController,
  SnapControllerMessenger,
  SnapControllerInitMessenger
> = ({
  initMessenger,
  controllerMessenger,
  persistedState,
  preinstalledSnaps,
}) => {
  const allowLocalSnaps = getBooleanFlag(process.env.ALLOW_LOCAL_SNAPS);
  const requireAllowlist = getBooleanFlag(process.env.REQUIRE_SNAPS_ALLOWLIST);
  const rejectInvalidPlatformVersion = getBooleanFlag(
    process.env.REJECT_INVALID_SNAPS_PLATFORM_VERSION,
  );
  const autoUpdatePreinstalledSnaps = getBooleanFlag(
    process.env.AUTO_UPDATE_PREINSTALLED_SNAPS,
  );
  const forcePreinstalledSnaps =
    isFlask() && getBooleanFlag(process.env.FORCE_PREINSTALLED_SNAPS);

  const readBasicFunctionalityToken = createBasicFunctionalityTokenReader(() =>
    initMessenger.call('PreferencesController:getState'),
  );

  // Snaps open their own network connections, so the platform gate must see
  // `disableSnaps` as soon as Basic Functionality is off.
  const getFeatureFlags = gateOnBasicFunctionality(
    readBasicFunctionalityToken,
    () => ({ disableSnaps: false }),
    { disableSnaps: true },
  );

  /**
   * Async function that resolves when onboarding has been completed.
   *
   * @returns A promise that resolves when onboarding is complete.
   */
  async function ensureOnboardingComplete() {
    const { completedOnboarding } = initMessenger.call(
      'OnboardingController:getState',
    );

    if (completedOnboarding) {
      return;
    }

    const { promise, resolve } = createDeferredPromise();

    const listener = (state: OnboardingControllerState) => {
      if (state.completedOnboarding) {
        resolve();
        initMessenger.unsubscribe('OnboardingController:stateChange', listener);
      }
    };

    initMessenger.subscribe('OnboardingController:stateChange', listener);

    await promise;
  }

  const messengerClient = new SnapController({
    excludedPermissions: {
      ...ExcludedSnapPermissions,
      ...ExcludedSnapEndowments,
    },

    // @ts-expect-error: `persistedState.SnapController` is not compatible with
    // the expected type.
    // TODO: Look into the type mismatch.
    state: persistedState.SnapController,

    messenger: controllerMessenger,
    maxIdleTime: inMilliseconds(2, Duration.Minute),
    featureFlags: {
      allowLocalSnaps,
      requireAllowlist,
      rejectInvalidPlatformVersion,
      autoUpdatePreinstalledSnaps,
      forcePreinstalledSnaps,
    },

    clientConfig: getClientConfig(),

    // @ts-expect-error: `encryptorFactory` is not compatible with the expected
    // type.
    // TODO: Look into the type mismatch.
    encryptor: encryptorFactory(600_000),

    getMnemonicSeed: getMnemonicSeed.bind(null, initMessenger, undefined),

    preinstalledSnaps,
    getFeatureFlags,

    ensureOnboardingComplete,
  } satisfies WithGatedCallbacks<
    ConstructorParameters<typeof SnapController>[0],
    'getFeatureFlags'
  >);

  // SnapController lists `clearState` in MESSENGER_EXPOSED_METHODS but still uses
  // a legacy manual registration list that omits it. Register so vault wipe /
  // restore can call `SnapController:clearState` via messenger.
  // TODO: Remove once @metamask/snaps-controllers registers clearState itself.
  controllerMessenger.registerActionHandler(
    'SnapController:clearState',
    messengerClient.clearState.bind(messengerClient),
  );

  initMessenger.subscribe('KeyringController:lock', () => {
    initMessenger.call('SnapController:setClientActive', false);
  });

  initMessenger.subscribe('KeyringController:unlock', () => {
    initMessenger.call('SnapController:setClientActive', true);
  });

  // The platform gate only rejects new requests, so running Snaps and their
  // WebSockets must be torn down to stop in-flight network activity.
  initMessenger.subscribe(
    'PreferencesController:stateChange',
    (useExternalServices) => {
      if (useExternalServices) {
        return;
      }
      // Sockets are closed only once every Snap is terminated, otherwise a
      // still-running Snap could open a new one that is never closed.
      messengerClient
        .stopAllSnaps()
        .then(() => {
          // Basic functionality may have been re-enabled while Snaps were
          // stopping, in which case sockets are kept and their next message
          // restarts the Snap.
          if (readBasicFunctionalityToken()) {
            return;
          }
          for (const { id: snapId } of Object.values(
            messengerClient.state.snaps,
          )) {
            for (const { id } of initMessenger.call(
              'WebSocketService:getAll',
              snapId,
            )) {
              initMessenger.call('WebSocketService:close', snapId, id);
            }
          }
        })
        .catch(console.error);
    },
    (state) => state.useExternalServices,
  );

  return {
    messengerClient,
  };
};
