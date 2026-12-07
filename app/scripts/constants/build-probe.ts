/**
 * URL of a tiny file that webpack emits with the build version in its name
 * (`build-probe.<versionName>.json`, see `development/webpack/webpack.config.ts`).
 *
 * A bundle from a previous build points to a name that the current build does
 * not contain, so fetching this URL fails when the running code does not match
 * the files installed on disk.
 *
 * The `new URL(..., import.meta.url)` form is needed for webpack to analyze
 * the file.
 */
export const BUILD_PROBE_URL = new URL('./build-probe.json', import.meta.url);
