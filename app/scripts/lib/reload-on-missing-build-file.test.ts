import browser from 'webextension-polyfill';
import { captureException, captureMessage } from '../../../shared/lib/sentry';
import {
  BUILD_PROBE_RELOAD_KEY,
  BUILD_PROBE_TIMEOUT_MS,
  reloadOnMissingBuildFile,
} from './reload-on-missing-build-file';

jest.mock('../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
}));

jest.mock('webextension-polyfill', () => ({
  storage: {
    local: {
      get: jest.fn(),
      set: jest.fn(),
      remove: jest.fn(),
    },
  },
}));

const PROBE_URL = new URL('chrome-extension://abc/f66dfe2baeb59a7272ac.ts');
const MISSING_FILE = '/f66dfe2baeb59a7272ac.ts';

const mockFetch = jest.fn();
const mockStorageGet = browser.storage.local.get as jest.Mock;
const mockStorageSet = browser.storage.local.set as jest.Mock;
const mockStorageRemove = browser.storage.local.remove as jest.Mock;

describe('reloadOnMissingBuildFile', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    global.fetch = mockFetch;
    mockFetch.mockResolvedValue({ ok: true });
    mockStorageGet.mockResolvedValue({});
    mockStorageSet.mockResolvedValue(undefined);
    mockStorageRemove.mockResolvedValue(undefined);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('reads the build probe file', async () => {
    await reloadOnMissingBuildFile(PROBE_URL, jest.fn());

    expect(mockFetch).toHaveBeenCalledWith(PROBE_URL.href, {
      signal: expect.any(AbortSignal),
    });
  });

  describe('when reading the file hangs', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      mockFetch.mockImplementation(
        (_url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () =>
              reject(
                new DOMException('The operation was aborted', 'AbortError'),
              ),
            );
          }),
      );
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('gives up after the timeout and lets startup continue without reloading', async () => {
      const requestSafeReload = jest.fn();

      const resultPromise = reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );
      await jest.advanceTimersByTimeAsync(BUILD_PROBE_TIMEOUT_MS);
      const result = await resultPromise;

      expect(result).toBe(false);
      expect(requestSafeReload).not.toHaveBeenCalled();
      expect(mockStorageGet).not.toHaveBeenCalled();
      expect(mockStorageSet).not.toHaveBeenCalled();
      expect(mockStorageRemove).not.toHaveBeenCalled();
    });

    it('does not give up before the timeout', async () => {
      let settled = false;

      const resultPromise = reloadOnMissingBuildFile(PROBE_URL, jest.fn()).then(
        () => {
          settled = true;
        },
      );
      await jest.advanceTimersByTimeAsync(BUILD_PROBE_TIMEOUT_MS - 1);

      expect(settled).toBe(false);

      await jest.advanceTimersByTimeAsync(1);
      await resultPromise;

      expect(settled).toBe(true);
    });
  });

  describe('when the file can be read', () => {
    it('does not reload', async () => {
      const requestSafeReload = jest.fn();

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(false);
      expect(requestSafeReload).not.toHaveBeenCalled();
    });

    it('clears the record of a previous reload attempt', async () => {
      await reloadOnMissingBuildFile(PROBE_URL, jest.fn());

      expect(mockStorageRemove).toHaveBeenCalledWith(BUILD_PROBE_RELOAD_KEY);
    });

    it('lets startup continue when clearing the record fails', async () => {
      mockStorageRemove.mockRejectedValue(new Error('storage unavailable'));

      const result = await reloadOnMissingBuildFile(PROBE_URL, jest.fn());

      expect(result).toBe(false);
    });
  });

  describe('when the file is missing', () => {
    const expectAttemptRecordedThenReload = async () => {
      const requestSafeReload = jest.fn().mockResolvedValue(undefined);

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(true);
      expect(mockStorageSet).toHaveBeenCalledWith({
        [BUILD_PROBE_RELOAD_KEY]: MISSING_FILE,
      });
      expect(requestSafeReload).toHaveBeenCalledTimes(1);
      expect(mockStorageSet.mock.invocationCallOrder[0]).toBeLessThan(
        requestSafeReload.mock.invocationCallOrder[0],
      );
      expect(captureMessage).toHaveBeenCalledWith(
        'Build file is missing, reloading the extension',
        { level: 'warning', extra: { missingFile: MISSING_FILE } },
      );
      expect(mockStorageRemove).not.toHaveBeenCalled();
    };

    it('records the attempt then requests a reload if the request fails', async () => {
      mockFetch.mockRejectedValue(new TypeError());

      await expectAttemptRecordedThenReload();
    });

    it('records the attempt then requests a reload if the response is not ok', async () => {
      mockFetch.mockResolvedValue({ ok: false });

      await expectAttemptRecordedThenReload();
    });

    describe('and a reload was already attempted for it', () => {
      it('does not reload again and reports an error', async () => {
        mockFetch.mockRejectedValue(new TypeError());
        mockStorageGet.mockResolvedValue({
          [BUILD_PROBE_RELOAD_KEY]: MISSING_FILE,
        });
        const requestSafeReload = jest.fn();

        const result = await reloadOnMissingBuildFile(
          PROBE_URL,
          requestSafeReload,
        );

        expect(result).toBe(false);
        expect(requestSafeReload).not.toHaveBeenCalled();
        expect(mockStorageSet).not.toHaveBeenCalled();
        expect(captureMessage).toHaveBeenCalledWith(
          'Build file is still missing after the extension was reloaded',
          { level: 'error', extra: { missingFile: MISSING_FILE } },
        );
      });
    });

    it('reloads when the previous attempt was for another file', async () => {
      mockFetch.mockRejectedValue(new TypeError());
      mockStorageGet.mockResolvedValue({
        [BUILD_PROBE_RELOAD_KEY]: '/build-probe.13.57.0.json',
      });
      const requestSafeReload = jest.fn().mockResolvedValue(undefined);

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(true);
      expect(requestSafeReload).toHaveBeenCalledTimes(1);
    });

    it('does not reload when the attempt cannot be read from storage', async () => {
      const error = new Error('storage unavailable');
      mockFetch.mockRejectedValue(new TypeError());
      mockStorageGet.mockRejectedValue(error);
      const requestSafeReload = jest.fn();

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(false);
      expect(requestSafeReload).not.toHaveBeenCalled();
      expect(captureException).toHaveBeenCalledWith(error);
    });

    it('does not reload when the attempt cannot be written to storage', async () => {
      const error = new Error('storage full');
      mockFetch.mockRejectedValue(new TypeError());
      mockStorageSet.mockRejectedValue(error);
      const requestSafeReload = jest.fn();

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(false);
      expect(requestSafeReload).not.toHaveBeenCalled();
      expect(captureException).toHaveBeenCalledWith(error);
    });

    it('lets startup continue when the reload request fails', async () => {
      const error = new Error('reload failed');
      mockFetch.mockRejectedValue(new TypeError());
      const requestSafeReload = jest.fn().mockRejectedValue(error);

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(false);
      expect(captureException).toHaveBeenCalledWith(error);
    });

    it('clears the recorded attempt when the reload request fails', async () => {
      mockFetch.mockRejectedValue(new TypeError());
      const requestSafeReload = jest
        .fn()
        .mockRejectedValue(new Error('reload failed'));

      await reloadOnMissingBuildFile(PROBE_URL, requestSafeReload);

      expect(mockStorageRemove).toHaveBeenCalledWith(BUILD_PROBE_RELOAD_KEY);
      expect(mockStorageSet.mock.invocationCallOrder[0]).toBeLessThan(
        mockStorageRemove.mock.invocationCallOrder[0],
      );
    });

    it('lets startup continue when clearing the attempt after a failed reload request also fails', async () => {
      mockFetch.mockRejectedValue(new TypeError());
      mockStorageRemove.mockRejectedValue(new Error('storage unavailable'));
      const requestSafeReload = jest
        .fn()
        .mockRejectedValue(new Error('reload failed'));

      const result = await reloadOnMissingBuildFile(
        PROBE_URL,
        requestSafeReload,
      );

      expect(result).toBe(false);
    });
  });
});
