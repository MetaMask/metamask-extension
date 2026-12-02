import { act, renderHook } from '@testing-library/react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

type ChangeListener = () => void;

const mockMatchMedia = (initialMatches: boolean) => {
  const listeners = new Set<ChangeListener>();
  const mediaQueryList = { matches: initialMatches };

  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    ...mediaQueryList,
    get matches() {
      return mediaQueryList.matches;
    },
    media: query,
    addEventListener: (_type: string, listener: ChangeListener) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: ChangeListener) =>
      listeners.delete(listener),
  }));

  return {
    setMatches: (matches: boolean) => {
      mediaQueryList.matches = matches;
      listeners.forEach((listener) => listener());
    },
    listeners,
  };
};

describe('usePrefersReducedMotion', () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it('returns false when matchMedia is unavailable', () => {
    // @ts-expect-error simulating an environment without matchMedia
    window.matchMedia = undefined;

    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(false);
  });

  it('returns the current preference', () => {
    mockMatchMedia(true);

    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(true);
  });

  it('updates when the preference changes', () => {
    const { setMatches } = mockMatchMedia(false);
    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(false);

    act(() => setMatches(true));

    expect(result.current).toBe(true);
  });

  it('stops listening on unmount', () => {
    const { listeners } = mockMatchMedia(false);
    const { unmount } = renderHook(() => usePrefersReducedMotion());

    expect(listeners.size).toBe(1);

    unmount();

    expect(listeners.size).toBe(0);
  });
});
