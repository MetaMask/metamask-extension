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

  // Asset details: the price chart step and its long-task total, measured from
  // the click.
  { series: 'assetDetails.assetClickToPriceChart', deltaBlockMs: 36.055 },
  { series: 'assetDetails.longTaskTotalDuration', deltaBlockMs: 33 },

  // Bridge total blocking time and add account. Each caught 7 of 7 holds at 20
  // pairs per outcome (add account at a 100 ms hold) and missed at 10.
  { series: 'bridgeUserActions.tbt', deltaBlockMs: 33 },
  { series: 'loadNewAccount.load_new_account', deltaBlockMs: 50 },
];

/** `δ_block` in ms for an admitted series, `undefined` for any other. */
export function getAdmittedDeltaBlockMs(series: string): number | undefined {
  return ADMITTED_SERIES.find((entry) => entry.series === series)?.deltaBlockMs;
}
