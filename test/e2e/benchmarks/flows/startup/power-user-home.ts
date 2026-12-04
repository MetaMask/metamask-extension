/**
 * Benchmark: Power User Home Page Load
 * Measures home page load time with power user state (30 accounts, transactions, etc.)
 */

import { Mockttp } from 'mockttp';
import { generateWalletState } from '../../../../../app/scripts/fixtures/generate-wallet-state';
import { withFixtures } from '../../../helpers';
import { login } from '../../../page-objects/flows/login.flow';
import AccountListPage from '../../../page-objects/pages/accounts/list-page';
import {
  subscriptionsMock,
  userStorageHostMock,
} from '../../mocks/performance-mocks';
import { mockNotificationServices } from '../../../tests/notifications/mocks';
import {
  BENCHMARK_PERSONA,
  type BenchmarkResults,
  type WebVitalsMetrics,
} from '../../../../../shared/constants/benchmarks';
import {
  WITH_STATE_POWER_USER,
  POWER_USER_NUM_BROWSER_LOADS,
} from '../../utils/constants';
import {
  runPageLoadBenchmark,
  collectWebVitals,
  applyStartupPageSignals,
  readStartupPageSignals,
} from '../../utils';
import type {
  Metrics,
  PageLoadBenchmarkOptions,
  MeasurePageResult,
} from '../../utils/types';
import { openAccountMenu } from '../../../page-objects/flows/account-menu.flow';

async function measurePagePowerUser(
  pageName: string,
  pageLoads: number,
): Promise<MeasurePageResult> {
  const metrics: Metrics[] = [];
  const webVitalsRuns: WebVitalsMetrics[] = [];
  const title = 'measurePagePowerUser';
  const persona = BENCHMARK_PERSONA.POWER_USER;
  await withFixtures(
    {
      title,
      fixtures: (
        await generateWalletState(WITH_STATE_POWER_USER, true)
      ).build(),
      manifestFlags: {
        testing: {
          infuraProjectId: process.env.INFURA_PROJECT_ID,
        },
        // Live flags are fetched from the dev environment, which can put this
        // run in the wide layout; its header has no `account-menu-icon`. Pin
        // the control variant.
        remoteFeatureFlags: {
          coreCEUX1492AbtestWideScreenRedesign: { name: 'control' },
        },
      },
      useMockingPassThrough: true,
      disableServerMochaToBackground: true,
      extendedTimeoutMultiplier: 3,
      testSpecificMock: async (server: Mockttp) => {
        await mockNotificationServices(server);
        await userStorageHostMock(server);
        await subscriptionsMock(server);
      },
    },
    async ({ driver, getNetworkReport, clearNetworkReport }) => {
      await login(driver, { validateBalance: false });

      for (let i = 0; i < pageLoads; i++) {
        clearNetworkReport();
        await driver.navigate(pageName);

        // Confirm the number of accounts in the account list
        await openAccountMenu(driver);
        const accountListPage = new AccountListPage(driver);

        // Wait for Account Sync to finish.
        await accountListPage.waitUntilSyncingIsCompleted();
        await accountListPage.checkNumberOfAvailableAccounts(
          WITH_STATE_POWER_USER.withAccounts,
        );
        await accountListPage.checkAccountDisplayedInAccountList(
          `Account ${WITH_STATE_POWER_USER.withAccounts}`,
        );

        await driver.delay(1000);

        const collected = await driver.collectMetrics();
        const { numNetworkReqs } = getNetworkReport();
        const signals = await readStartupPageSignals(driver);
        const metricsThisLoad = applyStartupPageSignals(collected, signals);
        metricsThisLoad.numNetworkReqs = numNetworkReqs;
        metrics.push(metricsThisLoad);

        try {
          webVitalsRuns.push(await collectWebVitals(driver));
        } catch (error) {
          console.error(`Error collecting web vitals for ${pageName}:`, error);
        }
      }
    },
  );
  return { metrics, title, persona, webVitalsRuns };
}

export async function run(
  options: PageLoadBenchmarkOptions,
): Promise<BenchmarkResults> {
  return runPageLoadBenchmark(measurePagePowerUser, {
    ...options,
    browserLoads: options.browserLoads ?? POWER_USER_NUM_BROWSER_LOADS,
  });
}
