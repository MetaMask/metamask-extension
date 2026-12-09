import type { Driver } from '../../webdriver/driver';
import type TokensTab from '../../page-objects/pages/home/tokens-tab';
import {
  PRICE_CHART_DATA,
  measureAssetClickToPriceChart,
} from './asset-price-chart-step';
import { measureStepInPage } from './in-page-step-timer';
import { measureStepWithLongTasks } from './long-task-helper';
import { finishStepTrace, startMainThreadTrace } from './main-thread-trace';
import type { LongTaskStepResult } from './types';

jest.mock('./in-page-step-timer', () => ({
  measureStepInPage: jest.fn(),
}));
jest.mock('./long-task-helper', () => ({
  measureStepWithLongTasks: jest.fn(),
}));

jest.mock('./main-thread-trace', () => ({
  startMainThreadTrace: jest.fn(),
  finishStepTrace: jest.fn(),
}));

const STEP: LongTaskStepResult = {
  id: 'assetClickToPriceChart',
  duration: 700,
  longTaskCount: 1,
  longTaskTotalDuration: 80,
  longTaskMaxDuration: 80,
  tbt: 30,
  longTasksObserved: true,
};

/**
 * Run the helper over a `measureStepInPage` that runs the click and then the
 * timed wait, as the real one does.
 * @returns What the flows pass on, and the calls the helper made.
 */
async function run(mainThreadMs: number | null = 66) {
  const calls: string[] = [];
  const trace = { cdp: {} };
  (startMainThreadTrace as jest.Mock).mockImplementation(async () => {
    calls.push('startMainThreadTrace');
    return trace;
  });
  (finishStepTrace as jest.Mock).mockResolvedValue(mainThreadMs);
  const driver = {
    waitForSelector: jest.fn(async () => {
      calls.push('driver.waitForSelector');
    }),
  } as unknown as Driver;
  const tokensTab = {
    clickOnAsset: jest.fn(async () => {
      calls.push('clickOnAsset');
    }),
    checkPriceChartIsShown: jest.fn(async () => {
      calls.push('checkPriceChartIsShown');
    }),
  } as unknown as TokensTab;
  (measureStepInPage as jest.Mock).mockImplementation(
    async (
      _driver: Driver,
      _stepId: string,
      {
        trigger,
        settle,
      }: { trigger: () => Promise<void>; settle: () => Promise<void> },
    ) => {
      calls.push('measureStepInPage');
      await trigger();
      await settle();
      return [{ id: 'assetClickToPriceChart', value: 5, unit: 'ms' }];
    },
  );
  (measureStepWithLongTasks as jest.Mock).mockImplementation(
    async (_driver: Driver, _stepId: string, action: () => Promise<void>) => {
      await action();
      return { ...STEP };
    },
  );
  const steps: LongTaskStepResult[] = [];

  const timers = await measureAssetClickToPriceChart(
    driver,
    tokensTab,
    'Solana',
    steps,
  );
  return { timers, steps, calls, tokensTab, trace };
}

describe('measureAssetClickToPriceChart', () => {
  it('opens the long-task window at the click, and has the step read whether the probe did', async () => {
    await run();

    const [, stepId, options] = (measureStepInPage as jest.Mock).mock.calls[0];
    expect(stepId).toBe('assetClickToPriceChart');
    expect(options).toMatchObject({
      endSelector: PRICE_CHART_DATA,
      resetLongTasksAtStart: true,
    });
    const [, , , stepOptions] = (measureStepWithLongTasks as jest.Mock).mock
      .calls[0];
    expect(stepOptions).toStrictEqual({
      legacyTimerId: true,
      windowOpensAtTrigger: true,
    });
  });

  it('clicks the named asset, then waits for the chart and its data', async () => {
    const { calls, tokensTab } = await run();

    expect(tokensTab.clickOnAsset).toHaveBeenCalledWith('Solana');
    expect(calls).toStrictEqual([
      'startMainThreadTrace',
      'measureStepInPage',
      'clickOnAsset',
      'checkPriceChartIsShown',
      'driver.waitForSelector',
    ]);
  });

  it("hands back the step's long-task result with its main-thread time, and the in-page timers", async () => {
    const { timers, steps, trace } = await run();

    expect(steps).toStrictEqual([{ ...STEP, mainThreadMs: 66 }]);
    expect(timers).toStrictEqual([
      { id: 'assetClickToPriceChart', value: 5, unit: 'ms' },
    ]);
    expect(finishStepTrace).toHaveBeenCalledWith(
      trace,
      'assetClickToPriceChart',
      timers,
    );
  });

  it('leaves the main-thread time unmeasured, not zero, where the trace gave none', async () => {
    const { steps } = await run(null);

    expect(steps).toStrictEqual([{ ...STEP, mainThreadMs: null }]);
  });
});
