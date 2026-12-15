/**
 * Shared page-load flow for the Useful Screen Ready benchmarks: each load is a
 * new document that opens one screen, and the series is that screen's
 * `Useful Screen Ready` duration.
 */

import FixtureBuilderV2 from '../../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../../helpers';
import { login } from '../../../page-objects/flows/login.flow';
import { createInternalTransaction } from '../../../page-objects/flows/transaction.flow';
import type { Driver } from '../../../webdriver/driver';
import {
  BENCHMARK_PERSONA,
  type BenchmarkResults,
} from '../../../../../shared/constants/benchmarks';
import { runPageLoadBenchmark } from '../../utils';
import {
  waitForUsefulScreenReady,
  type UsefulScreen,
} from '../../utils/useful-screen-ready';
import type {
  Metrics,
  PageLoadBenchmarkOptions,
  MeasurePageResult,
} from '../../utils/types';

// Home loads on the Tokens tab, Unlock redirects from `/`, and Confirmation
// opens the pending transaction in the notification window.
const PAGE_BY_SCREEN: Record<UsefulScreen, string> = {
  home: 'home',
  unlock: 'home',
  confirmation: 'notification',
};

function measureScreen(screen: UsefulScreen) {
  return async function measurePage(
    _pageName: string,
    pageLoads: number,
  ): Promise<MeasurePageResult> {
    const metrics: Metrics[] = [];
    const title = `measureUsefulScreenReady-${screen}`;
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        disableServerMochaToBackground: true,
        title,
      },
      async ({ driver }: { driver: Driver }) => {
        // The wallet stays locked for Unlock; the other screens need it unlocked.
        if (screen !== 'unlock') {
          await login(driver, { validateBalance: false });
        }
        if (screen === 'confirmation') {
          await createInternalTransaction({
            driver,
            recipientAddress: '0x2f318C334780961FB129D2a6c30D0763d9a5C970',
            amount: '1',
          });
          await driver.waitForSelector({ text: 'Confirm', tag: 'button' });
        }

        for (let i = 0; i < pageLoads; i++) {
          // Leaving the page first makes every load a new document, which the
          // trace is scoped to.
          await driver.driver.get('about:blank');
          await driver.navigate(PAGE_BY_SCREEN[screen], {
            waitForControllers: false,
          });
          const usefulScreenReady = await waitForUsefulScreenReady(
            driver,
            screen,
          );
          metrics.push({
            ...(await driver.collectMetrics()),
            ...usefulScreenReady,
          });
        }
      },
    );
    return { metrics, title, persona: BENCHMARK_PERSONA.STANDARD };
  };
}

export async function runUsefulScreenReady(
  screen: UsefulScreen,
  options: PageLoadBenchmarkOptions,
): Promise<BenchmarkResults> {
  return runPageLoadBenchmark(measureScreen(screen), options);
}
