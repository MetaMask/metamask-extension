import type { PreinstalledSnap } from '@metamask/snaps-controllers';
import getFetchWithTimeout from '../../../shared/lib/fetch-with-timeout';
import { PREINSTALLED_SNAPS_URLS } from '../constants/snaps';
import {
  clearReloadAttemptsFor,
  reloadOnMissingBuildFile,
} from './reload-on-missing-build-file';

/**
 * Thrown when a preinstalled Snap bundle cannot be fetched. Carries the URL of
 * the failing bundle so callers can decide how to recover, e.g. by reloading
 * the extension when its own files are no longer readable.
 */
export class PreinstalledSnapLoadError extends Error {
  readonly url: URL;

  constructor(url: URL, cause: unknown) {
    super(`Failed to load preinstalled Snap: ${url.pathname}`, { cause });
    this.name = 'PreinstalledSnapLoadError';
    this.url = url;
  }
}

/**
 * Loads the preinstalled snaps from urls and returns them as an array.
 * It fails if any Snap fails to load in the expected time range.
 * Supports .json.gz files using gzip decompression.
 */
export async function loadPreinstalledSnaps(): Promise<PreinstalledSnap[]> {
  const fetchWithTimeout = getFetchWithTimeout();
  const promises = PREINSTALLED_SNAPS_URLS.map(async (url) => {
    let response: Response;
    try {
      response = await fetchWithTimeout(url.href);
    } catch (error) {
      throw new PreinstalledSnapLoadError(url, error);
    }

    // If the Snap is compressed, decompress it
    if (url.pathname.endsWith('.json.gz')) {
      const ds = new DecompressionStream('gzip');
      const { body } = response;
      if (body === null) {
        throw new TypeError('Response body is null');
      }
      const decompressedStream = body.pipeThrough(ds);
      return await new Response(decompressedStream).json();
    }

    return await response.json();
  });

  return Promise.all(promises) as Promise<PreinstalledSnap[]>;
}

/**
 * Loads the preinstalled snaps, and when a bundle cannot be read, reloads the
 * extension once (guarded against reload loops) before rethrowing. A bundled
 * file that cannot be read means the installed build is inconsistent, e.g. a
 * stale service worker after an update, so staying uninitialized is worse than
 * reloading.
 *
 * @param requestSafeReload - Reloads the extension after flushing pending
 * persistence operations.
 * @returns The loaded preinstalled snaps.
 */
export async function loadPreinstalledSnapsOrReload(
  requestSafeReload: () => Promise<void>,
): Promise<PreinstalledSnap[]> {
  try {
    const snaps = await loadPreinstalledSnaps();
    // Every bundle is readable, so forget any earlier reload for them. Without
    // this, a later failure of the same file would not reload again.
    await clearReloadAttemptsFor(PREINSTALLED_SNAPS_URLS);
    return snaps;
  } catch (error) {
    if (error instanceof PreinstalledSnapLoadError) {
      await reloadOnMissingBuildFile(error.url, requestSafeReload);
    }
    throw error;
  }
}
