import { renderHook, waitFor } from '@testing-library/react';
import type { MarketInfo } from '@metamask/perps-controller';
import { getIsPerpsExperienceAvailable } from '../../../selectors/perps';
import { submitRequestToBackground } from '../../../store/background-connection';
import {
  clearAssetPerpsMarketCache,
  useAssetPerpsMarket,
} from './useAssetPerpsMarket';

const mockUseSelector = jest.fn();
jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => mockUseSelector(selector),
}));

jest.mock('../../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn(),
}));

const mockSubmitRequestToBackground = jest.mocked(submitRequestToBackground);

const ETH_MARKET = { name: 'ETH' } as MarketInfo;

function mockPerpsAvailability({ isAvailable }: { isAvailable: boolean }) {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === getIsPerpsExperienceAvailable) {
      return isAvailable;
    }
    return undefined;
  });
}

describe('useAssetPerpsMarket', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearAssetPerpsMarketCache();
  });

  it('returns loading until the targeted market lookup resolves', () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockReturnValue(new Promise(() => undefined));

    const { result } = renderHook(() => useAssetPerpsMarket('ETH'));

    expect(result.current).toStrictEqual({
      market: undefined,
      isLoading: true,
    });
    expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
      'perpsGetMarkets',
      [{ symbols: ['ETH'], standalone: true }],
    );
  });

  it('returns the matching market after the targeted lookup resolves', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockResolvedValue([
      { name: 'BTC' },
      ETH_MARKET,
    ]);

    const { result } = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(result.current).toStrictEqual({
        market: ETH_MARKET,
        isLoading: false,
      });
    });
  });

  it('matches the market symbol case-insensitively', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockResolvedValue([{ name: 'eth' }]);

    const { result } = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(result.current.market).toStrictEqual({ name: 'eth' });
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('matches an RWA ticker to its HIP-3 market from the unfiltered list', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockResolvedValue([
      { name: 'MSFT' },
      { name: 'xyz:MSFT' },
    ]);

    const { result } = renderHook(() =>
      useAssetPerpsMarket('MSFT', { isRwa: true }),
    );

    await waitFor(() => {
      expect(result.current.market).toStrictEqual({ name: 'xyz:MSFT' });
    });
    expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
      'perpsGetMarkets',
      [{ standalone: true }],
    );
  });

  it('does not match a HIP-3 market for an asset without rwaData', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockResolvedValue([{ name: 'xyz:TSLA' }]);

    const { result } = renderHook(() => useAssetPerpsMarket('TSLA'));

    await waitFor(() => {
      expect(result.current).toStrictEqual({
        market: undefined,
        isLoading: false,
      });
    });
  });

  it('returns no market once the lookup finds none', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockResolvedValue([{ name: 'BTC' }]);

    const { result } = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(result.current).toStrictEqual({
        market: undefined,
        isLoading: false,
      });
    });
  });

  it('retries within the same visit when the lookup fails', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce([ETH_MARKET]);

    const { result } = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(result.current).toStrictEqual({
        market: ETH_MARKET,
        isLoading: false,
      });
    });
    expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(2);
  });

  it('does not cache a rejected lookup so a later visit retries', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground
      .mockRejectedValueOnce(new Error('transient'))
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce([ETH_MARKET]);

    const firstVisit = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(firstVisit.result.current).toStrictEqual({
        market: undefined,
        isLoading: false,
      });
    });

    firstVisit.unmount();

    const secondVisit = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(secondVisit.result.current).toStrictEqual({
        market: ETH_MARKET,
        isLoading: false,
      });
    });
    expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(3);
  });

  it('reuses a successful miss on a later visit', async () => {
    mockPerpsAvailability({ isAvailable: true });
    mockSubmitRequestToBackground.mockResolvedValue([{ name: 'BTC' }]);

    const firstVisit = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(firstVisit.result.current.isLoading).toBe(false);
    });

    firstVisit.unmount();

    const secondVisit = renderHook(() => useAssetPerpsMarket('ETH'));

    expect(secondVisit.result.current).toStrictEqual({
      market: undefined,
      isLoading: false,
    });
    expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
  });

  it('refetches a cached miss once it goes stale', async () => {
    mockPerpsAvailability({ isAvailable: true });
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(0);
    mockSubmitRequestToBackground.mockResolvedValueOnce([{ name: 'BTC' }]);

    const firstVisit = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(firstVisit.result.current.isLoading).toBe(false);
    });

    firstVisit.unmount();

    // A miss can just mean the market list was not ready yet, so it must not
    // hide Long / Short for the rest of the session.
    nowSpy.mockReturnValue(120_000);
    mockSubmitRequestToBackground.mockResolvedValueOnce([ETH_MARKET]);

    const secondVisit = renderHook(() => useAssetPerpsMarket('ETH'));

    await waitFor(() => {
      expect(secondVisit.result.current).toStrictEqual({
        market: ETH_MARKET,
        isLoading: false,
      });
    });
    expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(2);

    nowSpy.mockRestore();
  });

  it('skips the lookup when the Perps experience is unavailable', () => {
    mockPerpsAvailability({ isAvailable: false });

    const { result } = renderHook(() => useAssetPerpsMarket('ETH'));

    expect(result.current).toStrictEqual({
      market: undefined,
      isLoading: false,
    });
    expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
  });
});
