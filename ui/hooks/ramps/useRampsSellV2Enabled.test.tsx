import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import { useRampsSellV2Enabled } from './useRampsSellV2Enabled';

const mockState = (remoteFeatureFlags = {}) => ({
  metamask: { remoteFeatureFlags },
});

describe('useRampsSellV2Enabled', () => {
  it('returns false when the flag is absent', () => {
    const { result } = renderHookWithProvider(
      () => useRampsSellV2Enabled(),
      mockState(),
    );

    expect(result.current).toBe(false);
  });

  it('returns true when the flag is enabled and the version is met', () => {
    const { result } = renderHookWithProvider(
      () => useRampsSellV2Enabled(),
      mockState({
        rampsSellV2Extension: { enabled: true, minimumVersion: '0.0.0' },
      }),
    );

    expect(result.current).toBe(true);
  });
});
