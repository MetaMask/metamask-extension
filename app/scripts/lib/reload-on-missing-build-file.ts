import browser from 'webextension-polyfill';
import log from 'loglevel';
import { captureException, captureMessage } from '../../../shared/lib/sentry';
import { SECOND } from '../../../shared/constants/time';

/**
 * `storage.local` key remembering the missing file we already reloaded for.
 * `storage.local` is used because it survives `runtime.reload()`, whereas
 * `storage.session` does not.
 */
export const BUILD_PROBE_RELOAD_KEY = 'buildProbeReloadAttempt';

/**
 * How long to wait for the probe file before giving up. Reading a file of the
 * extension is expected to be nearly instant, so this only bounds how long a
 * stuck read can delay startup.
 */
export const BUILD_PROBE_TIMEOUT_MS = 5 * SECOND;

const ProbeResult = {
  Readable: 'readable',
  Missing: 'missing',
  /** The read did not complete in time, which says nothing about the file. */
  TimedOut: 'timed-out',
} as const;

type ProbeResult = (typeof ProbeResult)[keyof typeof ProbeResult];

/**
 * Tries to read the file at the given URL. For an extension URL, a failed
 * request means the file is not part of the installed extension.
 *
 * @param url - The URL of the file to read.
 * @returns Whether the file could be read, is missing, or the read timed out.
 */
async function probeFile(url: URL): Promise<ProbeResult> {
  const abortController = new AbortController();
  const timer = setTimeout(
    () => abortController.abort(),
    BUILD_PROBE_TIMEOUT_MS,
  );
  try {
    const response = await fetch(url.href, { signal: abortController.signal });
    return response.ok ? ProbeResult.Readable : ProbeResult.Missing;
  } catch {
    return abortController.signal.aborted
      ? ProbeResult.TimedOut
      : ProbeResult.Missing;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Removes the record of a previous reload attempt. This is best effort, as a
 * failure only means a later attempt might be skipped.
 */
async function clearReloadAttempt(): Promise<void> {
  try {
    await browser.storage.local.remove(BUILD_PROBE_RELOAD_KEY);
  } catch (error) {
    log.warn('Failed to clear the build probe reload attempt', error);
  }
}

/**
 * Reloads the extension when the running background code cannot read a file it
 * expects to find, which can happen after an update when a stale service worker
 * keeps running the previous build's code, whose files are no longer on disk.
 *
 * To avoid reload loops, a reload is attempted at most once per missing file.
 * The attempt is recorded in `storage.local` before reloading, and cleared as
 * soon as the file can be read, or if the reload request fails. If storage is
 * unavailable, or if reading the file times out, no reload is requested.
 *
 * @param probeUrl - The URL of the build-specific probe file to read.
 * @param requestSafeReload - Reloads the extension after flushing pending
 * persistence operations.
 * @returns True if a reload was requested, in which case startup should not
 * continue. False if startup should proceed normally, including when the
 * reload could not be requested.
 */
export async function reloadOnMissingBuildFile(
  probeUrl: URL,
  requestSafeReload: () => Promise<void>,
): Promise<boolean> {
  const probeResult = await probeFile(probeUrl);

  if (probeResult === ProbeResult.TimedOut) {
    // A stuck read is not evidence that the file is missing. Do not reload,
    // and keep any record of a previous attempt as is.
    log.warn('Timed out reading the build probe file');
    return false;
  }

  if (probeResult === ProbeResult.Readable) {
    await clearReloadAttempt();
    return false;
  }

  const missingFile = probeUrl.pathname;

  try {
    const stored = await browser.storage.local.get(BUILD_PROBE_RELOAD_KEY);
    if (stored[BUILD_PROBE_RELOAD_KEY] === missingFile) {
      // A reload did not fix it, so reloading again won't help.
      captureMessage(
        'Build file is still missing after the extension was reloaded',
        { level: 'error', extra: { missingFile } },
      );
      return false;
    }
    await browser.storage.local.set({ [BUILD_PROBE_RELOAD_KEY]: missingFile });
  } catch (error) {
    // Without a reliable loop guard, do not reload. Let startup continue.
    captureException(error);
    return false;
  }

  captureMessage('Build file is missing, reloading the extension', {
    level: 'warning',
    extra: { missingFile },
  });
  try {
    await requestSafeReload();
  } catch (error) {
    // Never block startup on a failed reload request.
    captureException(error);
    // No reload was scheduled, so the next startup must be allowed to attempt one.
    await clearReloadAttempt();
    return false;
  }
  return true;
}
