// Admitted series and their `δ_block` in ms. Keep it import-free: the main
// detector loads it without an install.
export type AdmittedSeries = {
  readonly series: string;
  /**
   * `δ_block` in ms: `max(33, 10% of the A/A median less the series' listed fixed
   * waits)`, of the A/A mean for the long-task series, or half the smallest planted
   * regression the series catches at the recall bar, if larger.
   */
  readonly deltaBlockMs: number;
};

export const ADMITTED_SERIES: readonly AdmittedSeries[] = [
  // Bridge: page load, the asset picker and the token search.
  { series: 'bridgeUserActions.bridge_load_page', deltaBlockMs: 33 },
  { series: 'bridgeUserActions.bridge_load_asset_picker', deltaBlockMs: 33 },
  { series: 'bridgeUserActions.bridge_search_token', deltaBlockMs: 35.505 },

  // Startup, standard home.
  { series: 'startupStandardHome.loadScripts', deltaBlockMs: 94.11 },
  { series: 'startupStandardHome.domContentLoaded', deltaBlockMs: 95.795 },
  { series: 'startupStandardHome.load', deltaBlockMs: 96.37 },
  { series: 'startupStandardHome.heroPainted', deltaBlockMs: 119.27 },

  // Asset details: the price chart step, its long-task total and its total
  // blocking time, measured from the click. Total blocking time caught 7 of 7
  // holds at 20 pairs per outcome with an 86 ms hold.
  { series: 'assetDetails.assetClickToPriceChart', deltaBlockMs: 36.055 },
  { series: 'assetDetails.longTaskTotalDuration', deltaBlockMs: 33 },
  { series: 'assetDetails.tbt', deltaBlockMs: 33 },

  // Bridge total blocking time and add account. Each caught 7 of 7 holds at 20
  // pairs per outcome (add account at a 100 ms hold) and missed at 10.
  { series: 'bridgeUserActions.tbt', deltaBlockMs: 33 },
  { series: 'loadNewAccount.load_new_account', deltaBlockMs: 50 },

  // Solana asset details: the price chart step and total blocking time. Total
  // blocking time caught 7 of 7 holds at 20 pairs per outcome with a 96 ms
  // hold. The price chart step caught 7 of 7 at 40 pairs per outcome with a
  // 67 ms hold, the SOL rate seeded in the fixture, and its δ_block is 10% of
  // the 933 ms A/A median less the 600 ms historical-price wait.
  { series: 'solanaAssetDetails.assetClickToPriceChart', deltaBlockMs: 33.33 },
  { series: 'solanaAssetDetails.tbt', deltaBlockMs: 33 },
];

/**
 * Series the main detector measures and records on every main commit but never
 * gates: none of them passed the recall bar, so a block verdict on one is
 * recorded and does not ping Slack. `deltaBlockMs` is the series' threshold for
 * that verdict. Move a series into `ADMITTED_SERIES` once it passes recall.
 */
export const RECORD_ONLY_SERIES: readonly AdmittedSeries[] = [
  { series: 'bridgeUserActions.longTaskTotalDuration', deltaBlockMs: 33 },
  { series: 'solanaAssetDetails.longTaskTotalDuration', deltaBlockMs: 33 },
];

/**
 * The critical user flow series the scheduled throttled runs gate. A throttled
 * run measures in throttled ms, so each `δ_block` comes from 60 A/A runs at a
 * 2x CPU throttle, and each series caught 7 of 7 holds of at least twice that.
 */
export const THROTTLED_ADMITTED_SERIES: readonly AdmittedSeries[] = [
  { series: 'bridgeUserActions.bridge_load_asset_picker', deltaBlockMs: 33 },
  { series: 'bridgeUserActions.bridge_search_token', deltaBlockMs: 39.225 },
  { series: 'assetDetails.assetClickToPriceChart', deltaBlockMs: 63.31 },
  { series: 'assetDetails.longTaskTotalDuration', deltaBlockMs: 47.797 },
  { series: 'assetDetails.tbt', deltaBlockMs: 33 },
  { series: 'solanaAssetDetails.assetClickToPriceChart', deltaBlockMs: 74.89 },
  { series: 'loadNewAccount.load_new_account', deltaBlockMs: 40.545 },
];

/**
 * The critical user flow series the scheduled throttled runs record but never
 * gate. `bridge_load_page` blocked in 1 of 30 throttled no-op runs; the others
 * missed recall at a 2x CPU throttle.
 */
export const THROTTLED_RECORD_ONLY_SERIES: readonly AdmittedSeries[] = [
  { series: 'bridgeUserActions.bridge_load_page', deltaBlockMs: 63.605 },
  { series: 'bridgeUserActions.longTaskTotalDuration', deltaBlockMs: 84.458 },
  { series: 'bridgeUserActions.tbt', deltaBlockMs: 53.431 },
  { series: 'solanaAssetDetails.longTaskTotalDuration', deltaBlockMs: 53.523 },
  { series: 'solanaAssetDetails.tbt', deltaBlockMs: 33 },
];

/** `δ_block` in ms for an admitted series, `undefined` for any other. */
export function getAdmittedDeltaBlockMs(series: string): number | undefined {
  return ADMITTED_SERIES.find((entry) => entry.series === series)?.deltaBlockMs;
}
