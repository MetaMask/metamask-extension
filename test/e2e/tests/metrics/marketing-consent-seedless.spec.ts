import { strict as assert } from 'assert';
import { Suite } from 'mocha';
import { Browser } from 'selenium-webdriver';
import type { Mockttp } from 'mockttp';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { getCleanAppState, withFixtures } from '../../helpers';
import { OAuthMockttpService } from '../../helpers/seedless-onboarding/mocks';
import { WINDOW_TITLES } from '../../constants';
import {
  createNewWalletWithSocialLoginOnboardingFlow,
  handleSidepanelPostOnboarding,
} from '../../page-objects/flows/onboarding.flow';
import { login } from '../../page-objects/flows/login.flow';
import HomePage from '../../page-objects/pages/home/homepage';
import SettingsPage from '../../page-objects/pages/settings/settings-page';
import PrivacySettings from '../../page-objects/pages/settings/privacy/privacy-settings';
import DownloadAppPage from '../../page-objects/pages/onboarding/download-app-page';
import OnboardingCompletePage from '../../page-objects/pages/onboarding/onboarding-complete-page';
import { PAGES, type Driver } from '../../webdriver/driver';

/**
 * Fully restarts the extension via `browser.runtime.reload()`.
 *
 * Unlike `driver.refresh()` (which only reloads the UI tab while the background
 * keeps its in-memory state), this restarts the background service worker so
 * controllers must rehydrate from `storage.local`. This is what actually
 * exercises persistence across sessions.
 *
 * @param driver - The webdriver instance.
 */
async function reloadExtension(driver: Driver): Promise<void> {
  const extensionWindow = await driver.driver.getWindowHandle();
  const blankWindow = await driver.openNewPage('about:blank');

  await driver.switchToWindow(extensionWindow);
  await driver.executeScript(
    process.env.SELENIUM_BROWSER === Browser.CHROME
      ? `setTimeout(() => (globalThis.browser ?? globalThis.chrome).runtime.reload(), 100)`
      : `(globalThis.browser ?? globalThis.chrome).runtime.reload()`,
  );

  await driver.switchToWindow(blankWindow);
  // A fresh tab is required (notably on Firefox) after the reload kills the
  // extension's tabs.
  await driver.openNewPage('about:blank');

  // Navigating to HOME returns a browser error page until the background has
  // restarted; retry until the extension's title comes back.
  await driver.waitUntil(
    async () => {
      await driver.navigate(PAGES.HOME, { waitForControllers: false });
      const title = await driver.driver.getTitle();
      return title === WINDOW_TITLES.ExtensionInFullScreenView;
    },
    { interval: 100, timeout: 10000 },
  );
}

/**
 * Opens Settings → Privacy and returns the loaded privacy settings page.
 *
 * @param driver - The webdriver instance.
 */
async function openPrivacySettings(driver: Driver): Promise<PrivacySettings> {
  await new HomePage(driver).headerNavbar.openSettingsPage();
  const settingsPage = new SettingsPage(driver);
  await settingsPage.checkPageIsLoaded();
  await settingsPage.goToPrivacySettings();
  const privacySettings = new PrivacySettings(driver);
  await privacySettings.checkPageIsLoaded();
  return privacySettings;
}

/**
 * Polls the UI state until the marketing consent fields reach the expected
 * values, so assertions do not race the background-to-UI state sync.
 *
 * @param driver - The webdriver instance.
 * @param expected - The expected consent state.
 * @param expected.marketingConsentDecisionMade - Whether a consent decision exists.
 * @param expected.optedInToMarketing - Whether the wallet is opted in to marketing.
 */
async function waitForMarketingConsentState(
  driver: Driver,
  {
    marketingConsentDecisionMade,
    optedInToMarketing,
  }: {
    marketingConsentDecisionMade: boolean;
    optedInToMarketing: boolean;
  },
): Promise<void> {
  await driver.waitUntil(
    async () => {
      const uiState = await getCleanAppState(driver);
      return (
        uiState.metamask.marketingConsentDecisionMade ===
          marketingConsentDecisionMade &&
        uiState.metamask.optedInToMarketing === optedInToMarketing
      );
    },
    { timeout: 15000, interval: 250 },
  );
}

/**
 * Polls the persisted `storage.local` state until the AnalyticsController's
 * marketing consent reaches the expected value. Persistence is debounced, so
 * this must pass before `browser.runtime.reload()`, otherwise the restarted
 * background rehydrates the previous state.
 *
 * @param driver - The webdriver instance.
 * @param optedInToMarketing - The expected persisted marketing consent.
 */
async function waitForPersistedMarketingState(
  driver: Driver,
  optedInToMarketing: boolean,
): Promise<void> {
  await driver.waitUntil(
    async () => {
      const persisted = await driver.executeAsyncScript(`
        const callback = arguments[arguments.length - 1];
        const browser = globalThis.browser ?? globalThis.chrome;
        browser.storage.local
          .get(null)
          .then((storage) => {
            const analyticsEntry = Object.entries(storage).find(([key]) =>
              key.includes('AnalyticsController'),
            );
            if (!analyticsEntry) {
              callback(null);
              return;
            }
            const value = analyticsEntry[1];
            const analyticsState =
              value?.AnalyticsController ??
              value?.data?.AnalyticsController ??
              (value && typeof value === 'object' &&
              'optedInToMarketing' in value
                ? value
                : null);
            callback(analyticsState?.optedInToMarketing ?? null);
          })
          .catch(() => callback(null));
      `);
      return persisted === optedInToMarketing;
    },
    { timeout: 15000, interval: 250 },
  );
}

describe('Marketing Consent (seedless wallet)', function (this: Suite) {
  // Social-login onboarding plus a full extension restart, so this needs more
  // than the default budget.
  this.timeout(180000);

  it('keeps the local marketing opt-out when the backend write fails with 500 and the extension restarts', async function () {
    const oAuthMockttpService = new OAuthMockttpService();

    await withFixtures(
      {
        fixtures: new FixtureBuilderV2({ onboarding: true }).build(),
        title: this.test?.fullTitle(),
        // Persist to real `storage.local` (not the fixture store) so consent
        // state survives the `browser.runtime.reload()` restart below. Note
        // the fixture store is bypassed in this mode, so consent must be
        // earned through the real onboarding UI rather than seeded.
        manifestFlags: { testing: { forceExtensionStore: true } },
        // The auth service rejects every marketing consent write with 500,
        // which the extension logs as an expected error.
        ignoredConsoleErrors: ['Failed to post marketing opt in status'],
        testSpecificMock: async (server: Mockttp) => {
          await oAuthMockttpService.setup(server, {
            failMarketingOptInStatus: true,
          });
        },
      },
      async ({ driver }) => {
        // Real Google social-login onboarding. The marketing-terms checkbox
        // auto-checks for US social-login users and is left checked, so the
        // wallet ends marketing opted-in (the onboarding write also fails
        // with 500 here, which keeps the local opt-in decision by design).
        await createNewWalletWithSocialLoginOnboardingFlow({
          driver,
          dataCollectionForMarketing: true,
        });

        const downloadAppPage = new DownloadAppPage(driver);
        await downloadAppPage.checkPageIsLoaded();
        await downloadAppPage.clickContinue();

        const onboardingCompletePage = new OnboardingCompletePage(driver);
        await onboardingCompletePage.checkPageIsLoaded();
        await onboardingCompletePage.checkWalletReadyMessageIsDisplayed();
        await onboardingCompletePage.completeOnboarding();

        await handleSidepanelPostOnboarding(driver);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();

        // Precondition: the onboarding opt-in is reflected in state and the
        // toggle renders ON before the opt-out is attempted. Failing here
        // (instead of clicking) prevents silently opting back in.
        await waitForMarketingConsentState(driver, {
          marketingConsentDecisionMade: true,
          optedInToMarketing: true,
        });

        const privacySettings = await openPrivacySettings(driver);
        await privacySettings.checkDataCollectionForMarketingState('on');

        // Opt out of data collection for marketing while the backend write
        // (`POST marketing_opt_in_status`) fails with 500. Per
        // `DataCollectionToggleItem`, a failed sync keeps the local decision.
        await privacySettings.toggleDataCollectionForMarketing({
          targetState: 'off',
        });

        await waitForMarketingConsentState(driver, {
          marketingConsentDecisionMade: true,
          optedInToMarketing: false,
        });
        const uiStateAfterOptOut = await getCleanAppState(driver);
        assert.equal(uiStateAfterOptOut.metamask.optedInToMarketing, false);
        assert.equal(
          uiStateAfterOptOut.metamask.marketingConsentDecisionMade,
          true,
        );

        // Persistence is debounced, so wait until the opt-out reached
        // `storage.local` before restarting, otherwise the restarted
        // background rehydrates the previous opted-in state.
        await waitForPersistedMarketingState(driver, false);

        // Fully restart the extension (MV3 service-worker restart) so the
        // persisted consent state must be reloaded from storage.
        await reloadExtension(driver);

        // Let the freshly restarted background finish initializing and the
        // unlock page settle before interacting (its re-render can stale
        // elements mid-interaction).
        await driver.waitUntil(
          async () => {
            const state = await getCleanAppState(driver);
            return Boolean(state?.metamask);
          },
          { timeout: 30000, interval: 500 },
        );

        await login(driver, { validateBalance: false });

        const privacySettingsAfterRestart = await openPrivacySettings(driver);
        await privacySettingsAfterRestart.checkDataCollectionForMarketingState(
          'off',
        );

        await waitForMarketingConsentState(driver, {
          marketingConsentDecisionMade: true,
          optedInToMarketing: false,
        });
        const uiStateAfterRestart = await getCleanAppState(driver);
        assert.equal(uiStateAfterRestart.metamask.optedInToMarketing, false);
        assert.equal(
          uiStateAfterRestart.metamask.marketingConsentDecisionMade,
          true,
        );
      },
    );
  });
});
