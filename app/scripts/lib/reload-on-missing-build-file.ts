import browser from 'webextension-polyfill';
import log from 'loglevel';
import { noop } from 'lodash';
import { captureException, captureMessage } from '../../../shared/lib/sentry';
import { SECOND } from '../../../shared/constants/time';

/**
 * `storage.local` key remembering the missing files we already reloaded for.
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

/**
 * Normalizes the stored record to a list of file paths. Older versions stored a
 * single path string.
 *
 * @param value - The raw value read from `storage.local`.
 * @returns The paths of the files a reload was already attempted for.
 */
function toAttemptedFiles(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/**
 * Removes the record of a previous reload attempt for the given files, leaving
 * the records of other files untouched. Several files share the record, and a
 * successful read of one must not erase the guard of another that is still
 * missing, or the two could keep reloading the extension in turn forever. This
 * is best effort, as a failure only means a later attempt might be skipped.
 *
 * @param files - The paths of the files to forget.
 */
async function clearReloadAttempts(files: string[]): Promise<void> {
  try {
    const stored = await browser.storage.local.get(BUILD_PROBE_RELOAD_KEY);
    const attempted = toAttemptedFiles(stored[BUILD_PROBE_RELOAD_KEY]);
    const remaining = attempted.filter((file) => !files.includes(file));
    if (remaining.length === attempted.length) {
      return;
    }
    if (remaining.length === 0) {
      await browser.storage.local.remove(BUILD_PROBE_RELOAD_KEY);
    } else {
      await browser.storage.local.set({ [BUILD_PROBE_RELOAD_KEY]: remaining });
    }
  } catch (error) {
    log.warn('Failed to clear the build probe reload attempt', error);
  }
}

/**
 * Forgets any recorded reload attempt for files that were just read
 * successfully, so a later failure of the same file can trigger a reload again.
 *
 * @param probeUrls - The URLs of the files that were read successfully.
 */
export async function clearReloadAttemptsFor(probeUrls: URL[]): Promise<void> {
  await clearReloadAttempts(probeUrls.map((url) => url.pathname));
}

/**
 * Reloads the extension when the running background code cannot read a file it
 * expects to find, which can happen after an update when a stale service worker
 * keeps running the previous build's code, whose files are no longer on disk.
 *
 * To avoid reload loops, a reload is attempted at most once per missing file.
 * The attempt is recorded in `storage.local` before reloading, and cleared as
 * soon as that same file can be read, or if the reload request fails. A
 * successful read of a different file leaves the record untouched. If storage is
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
  const signal = AbortSignal.timeout(BUILD_PROBE_TIMEOUT_MS);
  const response = await fetch(probeUrl.href, { signal }).catch(noop);

  if (!response && signal.aborted) {
    // A stuck read is not evidence that the file is missing. Do not reload,
    // and keep any record of a previous attempt as is.
    log.warn('Timed out reading the build probe file');
    return false;
  }

  if (response?.ok) {
    await clearReloadAttempts([probeUrl.pathname]);
    return false;
  }

  const missingFile = probeUrl.pathname;

  try {
    const stored = await browser.storage.local.get(BUILD_PROBE_RELOAD_KEY);
    const attempted = toAttemptedFiles(stored[BUILD_PROBE_RELOAD_KEY]);
    if (attempted.includes(missingFile)) {
      // A reload did not fix it, so reloading again won't help.
      captureMessage(
        'Build file is still missing after the extension was reloaded',
        { level: 'error', extra: { missingFile } },
      );
      return false;
    }
    await browser.storage.local.set({
      [BUILD_PROBE_RELOAD_KEY]: [...attempted, missingFile],
    });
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
    await clearReloadAttempts([missingFile]);
    return false;
  }
  return true;
}
