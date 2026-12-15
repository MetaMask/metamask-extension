import type { Driver } from '../../webdriver/driver';

/** Name of the app's `ui.screen.performance` trace (`TraceName.UsefulScreenReady`). */
export const USEFUL_SCREEN_READY_TRACE = 'Useful Screen Ready';

const READY_TIMEOUT_MS = 20000;
const POLL_INTERVAL_MS = 100;

/**
 * Series name per screen. The trace carries no screen in
 * `stateHooks.getCustomTraces()`, so the flow that loaded the screen names it.
 */
export const USEFUL_SCREEN_READY_METRICS = {
  home: 'usefulScreenReadyHome',
  unlock: 'usefulScreenReadyUnlock',
  confirmation: 'usefulScreenReadyConfirmation',
} as const;

export type UsefulScreen = keyof typeof USEFUL_SCREEN_READY_METRICS;

type UsefulScreenReadyMetrics = {
  [Screen in UsefulScreen as (typeof USEFUL_SCREEN_READY_METRICS)[Screen]]?: number;
};

/**
 * @param screen - The screen the page load opened.
 * @param customTraces - `stateHooks.getCustomTraces()` of that page load.
 * @returns The screen's series in ms, or none when the trace did not finish.
 */
export function readUsefulScreenReady(
  screen: UsefulScreen,
  customTraces: Record<string, number> | undefined,
): UsefulScreenReadyMetrics {
  const duration = customTraces?.[USEFUL_SCREEN_READY_TRACE];
  return typeof duration === 'number' && Number.isFinite(duration)
    ? { [USEFUL_SCREEN_READY_METRICS[screen]]: duration }
    : {};
}

/**
 * @param driver - Driver on the freshly loaded page.
 * @param screen - The screen that page load opened.
 * @returns The screen's series, empty when the trace never finished in time.
 */
export async function waitForUsefulScreenReady(
  driver: Driver,
  screen: UsefulScreen,
): Promise<UsefulScreenReadyMetrics> {
  // The trace ends after a paint opportunity, so it can land after `load`.
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const customTraces = (await driver.executeScript(
      'return window.stateHooks?.getCustomTraces?.();',
    )) as Record<string, number> | undefined;
    const metrics = readUsefulScreenReady(screen, customTraces);
    if (Object.keys(metrics).length > 0) {
      return metrics;
    }
    await driver.delay(POLL_INTERVAL_MS);
  }
  return {};
}
