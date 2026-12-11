import type { PreinstalledSnap } from '@metamask/snaps-controllers';
import getFetchWithTimeout from '../../../shared/lib/fetch-with-timeout';
import { PREINSTALLED_SNAPS_URLS } from '../constants/snaps';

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
