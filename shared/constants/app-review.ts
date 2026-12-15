import type { AppReviewStoreInfo } from '@metamask-previews/app-review-controller';
import { METAMASK_PROD_CHROME_ID } from './app';

/**
 * Remote feature flag for the in-extension store rating prompt.
 * Supports kill switch and staged percentage rollout via LaunchDarkly
 * threshold scopes (processed by RemoteFeatureFlagController).
 */
export const APP_REVIEW_PROMPT_FEATURE_FLAG = 'extensionUxAppReviewPrompt';

/**
 * Competing prompts registered with AppReviewController for mutual exclusion.
 */
export enum AppReviewCompetingPrompt {
  SurveyToast = 'survey_toast',
}

/**
 * Supported browser extension stores.
 */
export enum AppReviewStore {
  ChromeWebStore = 'chrome_web_store',
  FirefoxAddons = 'firefox_addons',
  EdgeAddons = 'edge_addons',
}

/**
 * Hardcoded extension ID to store review URL mapping.
 * Review URLs are intentionally hardcoded and never loaded from remote config.
 */
export const APP_REVIEW_STORE_BY_EXTENSION_ID: Record<
  string,
  AppReviewStoreInfo
> = {
  [METAMASK_PROD_CHROME_ID]: {
    store: AppReviewStore.ChromeWebStore,
    displayName: 'Chrome Web Store',
    reviewUrl: `https://chromewebstore.google.com/detail/metamask/${METAMASK_PROD_CHROME_ID}/reviews`,
  },
  'webextension@metamask.io': {
    store: AppReviewStore.FirefoxAddons,
    displayName: 'Firefox Add-ons',
    reviewUrl: 'https://addons.mozilla.org/en-US/firefox/addon/ether-metamask/',
  },
  ejbalbakoplchlghecdalmeeeajnimhm: {
    store: AppReviewStore.EdgeAddons,
    displayName: 'Edge Add-ons',
    reviewUrl:
      'https://microsoftedge.microsoft.com/addons/detail/metamask/ejbalbakoplchlghecdalmeeeajnimhm',
  },
};
