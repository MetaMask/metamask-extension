import { useSyncExternalStore } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const getMediaQueryList = () =>
  typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_MOTION_QUERY)
    : undefined;

const subscribe = (onChange: () => void) => {
  const mediaQueryList = getMediaQueryList();

  mediaQueryList?.addEventListener?.('change', onChange);

  return () => {
    mediaQueryList?.removeEventListener?.('change', onChange);
  };
};

const getSnapshot = () => getMediaQueryList()?.matches ?? false;

const getServerSnapshot = () => false;

/**
 * Tracks the user's `prefers-reduced-motion` operating system setting.
 *
 * @returns `true` when the user asked for reduced motion.
 */
export const usePrefersReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
