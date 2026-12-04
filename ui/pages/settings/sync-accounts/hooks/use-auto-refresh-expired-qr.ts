import { useEffect, useRef, useState } from 'react';

/**
 * If a QR code expires again sooner than this after the previous automatic
 * refresh, something is wrong (for example the relay rejects every request).
 * Stop refreshing so a persistent failure cannot turn into a request loop.
 */
export const MIN_AUTO_REFRESH_INTERVAL_MS = 5_000;

type UseAutoRefreshExpiredQrOptions = {
  /** Whether the QR code on screen has expired. */
  isExpired: boolean;
  /** Starts a new session so a fresh QR code is generated. */
  onRefresh: () => void;
};

/**
 * Quietly replaces an expired QR code with a new one.
 *
 * - Refreshes once per expiry. The controller has already torn the session
 *   down when the code expires, so this only has to create a new session.
 * - Waits while the document is hidden (for example a background tab) and
 *   refreshes when it becomes visible, so a surface nobody is looking at does
 *   not keep opening relay sessions.
 * - Gives up when the code expires again almost immediately, so the caller can
 *   fall back to showing the expired state with a manual "get new code" action.
 *
 * @param options - The hook options.
 * @param options.isExpired - Whether the QR code has expired.
 * @param options.onRefresh - Starts a new session.
 * @returns `hasGivenUp` is `true` when automatic refresh stopped and the
 * expired state should be shown.
 */
export function useAutoRefreshExpiredQr({
  isExpired,
  onRefresh,
}: UseAutoRefreshExpiredQrOptions): { hasGivenUp: boolean } {
  const [hasGivenUp, setHasGivenUp] = useState(false);
  const lastRefreshAtRef = useRef<number | null>(null);
  const hasRefreshedThisExpiryRef = useRef(false);

  // A new session clears the expiry, which re-arms the automatic refresh.
  if (!isExpired && hasGivenUp) {
    setHasGivenUp(false);
  }

  useEffect(() => {
    if (!isExpired) {
      hasRefreshedThisExpiryRef.current = false;
      return undefined;
    }

    if (hasRefreshedThisExpiryRef.current || hasGivenUp) {
      return undefined;
    }

    const refresh = () => {
      const now = Date.now();
      const lastRefreshAt = lastRefreshAtRef.current;

      if (
        lastRefreshAt !== null &&
        now - lastRefreshAt < MIN_AUTO_REFRESH_INTERVAL_MS
      ) {
        setHasGivenUp(true);
        return;
      }

      lastRefreshAtRef.current = now;
      hasRefreshedThisExpiryRef.current = true;
      onRefresh();
    };

    if (document.visibilityState === 'visible') {
      refresh();
      return undefined;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener(
          'visibilitychange',
          handleVisibilityChange,
        );
        refresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasGivenUp, isExpired, onRefresh]);

  return { hasGivenUp };
}
