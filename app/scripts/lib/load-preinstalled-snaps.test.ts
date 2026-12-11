import {
  loadPreinstalledSnaps,
  loadPreinstalledSnapsOrReload,
  PreinstalledSnapLoadError,
} from './load-preinstalled-snaps';

const mockFetchWithTimeout = jest.fn();
const mockReloadOnMissingBuildFile = jest.fn();
const mockClearReloadAttemptsFor = jest.fn();

jest.mock('./reload-on-missing-build-file', () => ({
  reloadOnMissingBuildFile: (...args: unknown[]) =>
    mockReloadOnMissingBuildFile(...args),
  clearReloadAttemptsFor: (...args: unknown[]) =>
    mockClearReloadAttemptsFor(...args),
}));

jest.mock('../../../shared/lib/fetch-with-timeout', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Jest ESM interop
  __esModule: true,
  default: () => mockFetchWithTimeout,
}));

jest.mock('../constants/snaps', () => ({
  PREINSTALLED_SNAPS_URLS: [
    new URL('https://example.test/plain.json'),
    new URL('https://example.test/compressed.json.gz'),
  ],
}));

const DECOMPRESSED_SNAP = { id: 'gzip-snap' };

describe('loadPreinstalledSnaps', () => {
  const originalResponse = globalThis.Response;
  const originalDecompressionStream = globalThis.DecompressionStream;
  const pipedStream = {} as ReadableStream;
  let pipeThrough: jest.Mock;

  beforeEach(() => {
    pipeThrough = jest.fn().mockReturnValue(pipedStream);

    globalThis.DecompressionStream = class {
      format: string;

      constructor(format: string) {
        this.format = format;
      }
    } as unknown as typeof DecompressionStream;

    globalThis.Response = class {
      body: unknown;

      constructor(body: unknown) {
        this.body = body;
      }

      json() {
        return Promise.resolve(DECOMPRESSED_SNAP);
      }
    } as unknown as typeof Response;

    mockFetchWithTimeout.mockImplementation(
      async (requestInfo: RequestInfo) => {
        const url = new URL(String(requestInfo));
        if (url.pathname.endsWith('.json.gz')) {
          return {
            body: { pipeThrough },
            json: async () => {
              throw new Error('gzip snaps must not use response.json()');
            },
          };
        }
        return { json: async () => ({ href: url.href }) };
      },
    );
  });

  afterEach(() => {
    globalThis.Response = originalResponse;
    globalThis.DecompressionStream = originalDecompressionStream;
    mockFetchWithTimeout.mockReset();
    mockReloadOnMissingBuildFile.mockReset();
    mockClearReloadAttemptsFor.mockReset();
  });

  it('fetches every preinstalled snap url', async () => {
    const snaps = await loadPreinstalledSnaps();

    expect(mockFetchWithTimeout).toHaveBeenCalledTimes(2);
    expect(snaps).toHaveLength(2);
    expect(snaps[0]).toEqual({ href: 'https://example.test/plain.json' });
  });

  it('decompresses gzipped snap payloads', async () => {
    const snaps = await loadPreinstalledSnaps();

    expect(pipeThrough).toHaveBeenCalledTimes(1);
    expect(pipeThrough.mock.calls[0][0]).toHaveProperty('format', 'gzip');
    expect(snaps[1]).toEqual(DECOMPRESSED_SNAP);
  });

  it('throws a PreinstalledSnapLoadError naming the url that failed to fetch', async () => {
    const cause = new TypeError('Failed to fetch');
    mockFetchWithTimeout.mockImplementation(
      async (requestInfo: RequestInfo) => {
        if (String(requestInfo).endsWith('/plain.json')) {
          throw cause;
        }
        return { json: async () => ({}) };
      },
    );

    const error = await loadPreinstalledSnaps().catch((e) => e);

    expect(error).toBeInstanceOf(PreinstalledSnapLoadError);
    expect(error.url.href).toBe('https://example.test/plain.json');
    expect(error.cause).toBe(cause);
  });

  describe('loadPreinstalledSnapsOrReload', () => {
    it('returns the snaps without reloading when every bundle loads', async () => {
      const requestSafeReload = jest.fn();

      const snaps = await loadPreinstalledSnapsOrReload(requestSafeReload);

      expect(snaps).toHaveLength(2);
      expect(mockReloadOnMissingBuildFile).not.toHaveBeenCalled();
    });

    it('forgets earlier reload attempts for the snap urls once they all load', async () => {
      await loadPreinstalledSnapsOrReload(jest.fn());

      const [urls] = mockClearReloadAttemptsFor.mock.calls[0];
      expect(urls.map((url: URL) => url.href)).toStrictEqual([
        'https://example.test/plain.json',
        'https://example.test/compressed.json.gz',
      ]);
    });

    it('keeps earlier reload attempts when a bundle fails to load', async () => {
      mockFetchWithTimeout.mockRejectedValue(new TypeError('Failed to fetch'));

      await loadPreinstalledSnapsOrReload(jest.fn()).catch(() => undefined);

      expect(mockClearReloadAttemptsFor).not.toHaveBeenCalled();
    });

    it('runs the guarded reload for the failing url and rethrows', async () => {
      const requestSafeReload = jest.fn();
      mockFetchWithTimeout.mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(
        loadPreinstalledSnapsOrReload(requestSafeReload),
      ).rejects.toBeInstanceOf(PreinstalledSnapLoadError);

      expect(mockReloadOnMissingBuildFile).toHaveBeenCalledTimes(1);
      const [url, reload] = mockReloadOnMissingBuildFile.mock.calls[0];
      expect(url.href).toMatch(/^https:\/\/example\.test\//u);
      expect(reload).toBe(requestSafeReload);
    });

    it('does not reload for errors that are not fetch failures', async () => {
      mockFetchWithTimeout.mockImplementation(
        async (requestInfo: RequestInfo) => {
          if (String(requestInfo).endsWith('.json.gz')) {
            return { body: { pipeThrough } };
          }
          return {
            json: async () => {
              throw new SyntaxError('Unexpected token');
            },
          };
        },
      );

      await expect(
        loadPreinstalledSnapsOrReload(jest.fn()),
      ).rejects.toBeInstanceOf(SyntaxError);

      expect(mockReloadOnMissingBuildFile).not.toHaveBeenCalled();
    });
  });
});
