import { waitFor } from '@testing-library/react';
import { CaipChainId } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { renderHookWithProviderTyped } from '../../test/lib/render-helpers-navigate';
import type { MultichainNetwork } from '../selectors/multichain/networks';
import * as SelectorsModule from '../selectors/selectors';
import * as MultichainSelectorsModule from '../selectors/multichain';
import * as IsOriginalNativeTokenSymbolModule from '../helpers/utils/isOriginalNativeTokenSymbol';
import { useIsOriginalNativeTokenSymbol } from './useIsOriginalNativeTokenSymbol'; // Adjust the import path accordingly

const arrangeMocks = () => {
  // Mock Selectors
  const mockGetUseSafeChainsListValidation = jest
    .spyOn(SelectorsModule, 'getUseSafeChainsListValidation')
    .mockReturnValue(true);

  const createMockProviderConfig = () =>
    ({ ticker: 'ETH' }) as MultichainNetwork['network'];
  const mockGetMultichainCurrentNetwork = jest
    .spyOn(MultichainSelectorsModule, 'getMultichainCurrentNetwork')
    .mockReturnValue(createMockProviderConfig());

  // Mock Fetch Call
  const mockIsOriginalNativeTokenSymbol = jest
    .spyOn(IsOriginalNativeTokenSymbolModule, 'isOriginalNativeTokenSymbol')
    .mockResolvedValue(true);

  return {
    mockGetUseSafeChainsListValidation,
    createMockProviderConfig,
    mockGetMultichainCurrentNetwork,
    mockIsOriginalNativeTokenSymbol,
  };
};

const arrangeParams = () => ({
  chainId: '0x1' as Hex | CaipChainId,
  ticker: 'ETH',
  rpcUrl: '',
  enabled: true,
});

type Mocks = ReturnType<typeof arrangeMocks>;
type Params = ReturnType<typeof arrangeParams>;
const arrangeActHook = (overrides?: (mocks: Mocks, params: Params) => void) => {
  const mocks = arrangeMocks();
  const params = arrangeParams();
  overrides?.(mocks, params);

  const hook = renderHookWithProviderTyped(
    () =>
      useIsOriginalNativeTokenSymbol(params.chainId, params.ticker, {
        rpcUrl: params.rpcUrl,
        enabled: params.enabled,
      }),
    {},
  );

  return { hook, mocks, params };
};

describe('useIsOriginalNativeTokenSymbol', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });
  it('should return the correct value when the native symbol matches the ticker', async () => {
    const { hook, mocks } = arrangeActHook();

    expect(hook.result.current).toBeUndefined();

    await waitFor(() => {
      expect(mocks.mockIsOriginalNativeTokenSymbol).toHaveBeenCalled();
      expect(hook.result.current).toBe(true);
    });
  });

  it('should return the correct value when the native symbol does not match the ticker', async () => {
    const { hook, mocks } = arrangeActHook((m, params) => {
      m.mockIsOriginalNativeTokenSymbol.mockResolvedValue(false);
      params.chainId = '0x13a';
      params.ticker = 'FIL';
    });

    await waitFor(() => {
      expect(mocks.mockIsOriginalNativeTokenSymbol).toHaveBeenCalled();
      expect(hook.result.current).toBe(false);
    });
  });

  it('should return false if fails to fetch chainlist and evaluate if is original native token', async () => {
    const { hook, mocks } = arrangeActHook((m) => {
      m.mockIsOriginalNativeTokenSymbol.mockRejectedValue(
        new Error('TEST ERROR'),
      );
    });

    await waitFor(() => {
      expect(mocks.mockIsOriginalNativeTokenSymbol).toHaveBeenCalled();
      expect(hook.result.current).toBe(false);
    });
  });

  it('should return true if non-evm symbol matches', async () => {
    const { hook, mocks } = arrangeActHook((m, params) => {
      m.mockGetMultichainCurrentNetwork.mockReturnValue({
        ...m.createMockProviderConfig(),
        ticker: 'SOL',
      });
      params.ticker = 'SOL';
      params.chainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
    });

    await waitFor(() => {
      expect(mocks.mockIsOriginalNativeTokenSymbol).not.toHaveBeenCalled();
      expect(hook.result.current).toBe(true);
    });
  });

  it('should default to true for local dev networks', async () => {
    const { hook, mocks } = arrangeActHook((_mocks, params) => {
      params.rpcUrl = 'https://localhost:1337';
    });

    await waitFor(() => {
      expect(mocks.mockIsOriginalNativeTokenSymbol).not.toHaveBeenCalled();
      expect(hook.result.current).toBe(true);
    });
  });

  it('keeps an EVM validation result when the selected network changes', async () => {
    const { hook, mocks } = arrangeActHook();

    await waitFor(() => {
      expect(hook.result.current).toBe(true);
    });

    mocks.mockGetMultichainCurrentNetwork.mockReturnValue({
      ...mocks.createMockProviderConfig(),
      ticker: 'POL',
    });
    hook.rerender();

    expect(hook.result.current).toBe(true);
  });

  it('skips validation when disabled', () => {
    const { hook, mocks } = arrangeActHook((_mocks, params) => {
      params.enabled = false;
    });

    expect(hook.result.current).toBe(true);
    expect(mocks.mockIsOriginalNativeTokenSymbol).not.toHaveBeenCalled();
  });
});
