import { act, renderHook } from '@testing-library/react';
import {
  MAX_AUTOMATIC_REFRESHES,
  MIN_AUTO_REFRESH_INTERVAL_MS,
  useAutoRefreshExpiredQr,
} from './use-auto-refresh-expired-qr';

const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('useAutoRefreshExpiredQr', () => {
  const onRefresh = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    setVisibility('visible');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does nothing while the QR code is valid', () => {
    const { result } = renderHook(() =>
      useAutoRefreshExpiredQr({ isExpired: false, onRefresh }),
    );

    expect(onRefresh).not.toHaveBeenCalled();
    expect(result.current.hasGivenUp).toBe(false);
  });

  it('refreshes once when the QR code expires', () => {
    const { rerender } = renderHook(
      ({ isExpired }) => useAutoRefreshExpiredQr({ isExpired, onRefresh }),
      { initialProps: { isExpired: false } },
    );

    rerender({ isExpired: true });
    rerender({ isExpired: true });

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes when it mounts into an already expired state', () => {
    renderHook(() => useAutoRefreshExpiredQr({ isExpired: true, onRefresh }));

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes again when a later code expires', () => {
    const { rerender } = renderHook(
      ({ isExpired }) => useAutoRefreshExpiredQr({ isExpired, onRefresh }),
      { initialProps: { isExpired: true } },
    );

    rerender({ isExpired: false });
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    rerender({ isExpired: true });

    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  describe('when the new code expires almost immediately', () => {
    it('gives up instead of refreshing in a loop', () => {
      const { result, rerender } = renderHook(
        ({ isExpired }) => useAutoRefreshExpiredQr({ isExpired, onRefresh }),
        { initialProps: { isExpired: true } },
      );
      expect(onRefresh).toHaveBeenCalledTimes(1);

      rerender({ isExpired: false });
      act(() => {
        jest.advanceTimersByTime(MIN_AUTO_REFRESH_INTERVAL_MS - 1);
      });
      rerender({ isExpired: true });

      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(result.current.hasGivenUp).toBe(true);
    });

    it('refreshes automatically again once a new session clears the expiry', () => {
      const { result, rerender } = renderHook(
        ({ isExpired }) => useAutoRefreshExpiredQr({ isExpired, onRefresh }),
        { initialProps: { isExpired: true } },
      );
      rerender({ isExpired: false });
      rerender({ isExpired: true });
      expect(result.current.hasGivenUp).toBe(true);

      rerender({ isExpired: false });
      expect(result.current.hasGivenUp).toBe(false);

      act(() => {
        jest.advanceTimersByTime(MIN_AUTO_REFRESH_INTERVAL_MS);
      });
      rerender({ isExpired: true });

      expect(onRefresh).toHaveBeenCalledTimes(2);
      expect(result.current.hasGivenUp).toBe(false);
    });
  });

  describe('when codes keep expiring on an open screen', () => {
    // Each code lasts about a minute before it expires again. The first
    // expiry is the mount itself, so one fewer expiry is needed to reach the cap.
    const expireAgain = (rerender: (props: { isExpired: boolean }) => void) => {
      rerender({ isExpired: false });
      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      rerender({ isExpired: true });
    };

    it('stops after the maximum number of automatic refreshes', () => {
      const { result, rerender } = renderHook(
        ({ isExpired }) => useAutoRefreshExpiredQr({ isExpired, onRefresh }),
        { initialProps: { isExpired: true } },
      );

      for (let i = 1; i < MAX_AUTOMATIC_REFRESHES; i++) {
        expireAgain(rerender);
      }

      expect(onRefresh).toHaveBeenCalledTimes(MAX_AUTOMATIC_REFRESHES);
      expect(result.current.hasGivenUp).toBe(false);

      expireAgain(rerender);

      expect(onRefresh).toHaveBeenCalledTimes(MAX_AUTOMATIC_REFRESHES);
      expect(result.current.hasGivenUp).toBe(true);
    });

    it('restores the automatic refresh budget when reset', () => {
      const { result, rerender } = renderHook(
        ({ isExpired }) => useAutoRefreshExpiredQr({ isExpired, onRefresh }),
        { initialProps: { isExpired: true } },
      );
      for (let i = 1; i < MAX_AUTOMATIC_REFRESHES; i++) {
        expireAgain(rerender);
      }
      expireAgain(rerender);
      expect(result.current.hasGivenUp).toBe(true);

      act(() => {
        result.current.resetAutomaticRefreshes();
      });
      rerender({ isExpired: false });
      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      rerender({ isExpired: true });

      expect(onRefresh).toHaveBeenCalledTimes(MAX_AUTOMATIC_REFRESHES + 1);
      expect(result.current.hasGivenUp).toBe(false);
    });
  });

  describe('when the document is hidden', () => {
    it('waits and refreshes once the document becomes visible', () => {
      setVisibility('hidden');
      renderHook(() => useAutoRefreshExpiredQr({ isExpired: true, onRefresh }));

      expect(onRefresh).not.toHaveBeenCalled();

      act(() => {
        setVisibility('visible');
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    it('does not refresh more than once when visibility keeps changing', () => {
      setVisibility('hidden');
      renderHook(() => useAutoRefreshExpiredQr({ isExpired: true, onRefresh }));

      act(() => {
        setVisibility('visible');
        setVisibility('hidden');
        setVisibility('visible');
      });

      expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    it('does not refresh after unmounting', () => {
      setVisibility('hidden');
      const { unmount } = renderHook(() =>
        useAutoRefreshExpiredQr({ isExpired: true, onRefresh }),
      );

      unmount();
      act(() => {
        setVisibility('visible');
      });

      expect(onRefresh).not.toHaveBeenCalled();
    });
  });
});
