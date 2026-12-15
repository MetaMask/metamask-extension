import browser from 'webextension-polyfill';
import {
  AppReviewController,
  type AppReviewControllerMessenger,
} from '@metamask-previews/app-review-controller';
import { INSTALL_TYPE } from '../../../shared/constants/app';
import {
  APP_REVIEW_PROMPT_FEATURE_FLAG,
  APP_REVIEW_STORE_BY_EXTENSION_ID,
  AppReviewCompetingPrompt,
} from '../../../shared/constants/app-review';
import { getManifestFlags } from '../../../shared/lib/manifestFlags';
import { getBooleanFeatureFlag } from '../../../shared/lib/remote-feature-flag-utils';
import { getInstallType } from '../lib/install-type';
import type { AppReviewControllerInitMessenger } from './messengers/app-review-controller-messenger';
import { MessengerClientInitFunction } from './types';

/**
 * Resolves whether the store rating prompt is enabled from remote flags,
 * with manifest overrides taking precedence for local/E2E testing.
 * Defaults to disabled when the flag is missing.
 *
 * @param remoteFeatureFlags - Flags from RemoteFeatureFlagController state.
 */
function isAppReviewPromptEnabled(
  remoteFeatureFlags?: Record<string, unknown> | null,
): boolean {
  const flags = {
    ...remoteFeatureFlags,
    ...getManifestFlags().remoteFeatureFlags,
  };

  return getBooleanFeatureFlag(flags[APP_REVIEW_PROMPT_FEATURE_FLAG], false);
}

/**
 * Initialize the AppReviewController with Extension platform hooks.
 * Shared Transaction/Bridge/Ramps event subscriptions live inside the
 * controller package and are wired through the controller messenger.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.initMessenger - Messenger for host-side platform hooks.
 * @param request.persistedState - The persisted state to use for the controller.
 * @returns The initialized controller.
 */
export const AppReviewControllerInit: MessengerClientInitFunction<
  AppReviewController,
  AppReviewControllerMessenger,
  AppReviewControllerInitMessenger
> = ({ controllerMessenger, initMessenger, persistedState }) => {
  const messengerClient = new AppReviewController({
    state: persistedState.AppReviewController,
    messenger: controllerMessenger,
    platform: {
      isEnabled: () => {
        const { remoteFeatureFlags } = initMessenger.call(
          'RemoteFeatureFlagController:getState',
        );

        return isAppReviewPromptEnabled(
          remoteFeatureFlags as Record<string, unknown> | undefined,
        );
      },
      resolveStoreReviewInfo: () => {
        const extensionId = browser.runtime?.id;
        if (!extensionId) {
          return null;
        }
        return APP_REVIEW_STORE_BY_EXTENSION_ID[extensionId] ?? null;
      },
      isNormalInstall: () => getInstallType() === INSTALL_TYPE.NORMAL,
    },
    competingPrompts: {
      [AppReviewCompetingPrompt.SurveyToast]: {},
    },
  });

  return {
    messengerClient,
  };
};
