import mockState from '../../../../../test/data/mock-state.json';
import {
  BITCOIN_ASSET,
  EVM_ASSET,
  EVM_NATIVE_ASSET,
  SOLANA_ASSET,
  SOLANA_NATIVE_ASSET,
  XRPL_NATIVE_ASSET,
} from '../../../../../test/data/send/assets';
import { renderHookWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import * as SendContext from '../../context/send';
import { useSendType } from './useSendType';

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useLocation: () => ({ pathname: '/send/asset' }),
  useSearchParams: () => [{ get: () => null }],
}));

function renderHook() {
  const { result } = renderHookWithProvider(useSendType, mockState);
  return result.current;
}

describe('useSendType', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('return correct type for evm asset send', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_ASSET,
      chainId: '0x5',
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: false,
      isEvmNativeSendType: false,
      isEvmSendType: true,
      isNonEvmNativeSendType: false,
      isNonEvmSendType: false,
      isSolanaSendType: false,
      isStellarSendType: false,
      isXrplSendType: false,
      isTronSendType: false,
    });
  });

  it('use assetId is address is undefined', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_ASSET, assetId: EVM_ASSET.address, address: undefined },
      chainId: '0x5',
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: false,
      isEvmNativeSendType: false,
      isEvmSendType: true,
      isNonEvmNativeSendType: false,
      isNonEvmSendType: false,
      isSolanaSendType: false,
      isStellarSendType: false,
      isXrplSendType: false,
      isTronSendType: false,
    });
  });

  it('return correct type for evm native asset send', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      chainId: '0x5',
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: false,
      isEvmNativeSendType: true,
      isEvmSendType: true,
      isNonEvmNativeSendType: false,
      isNonEvmSendType: false,
      isSolanaSendType: false,
      isStellarSendType: false,
      isXrplSendType: false,
      isTronSendType: false,
    });
  });

  it('return correct type for native solana asset send', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: SOLANA_NATIVE_ASSET,
      chainId: SOLANA_NATIVE_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: false,
      isEvmNativeSendType: false,
      isEvmSendType: false,
      isNonEvmNativeSendType: true,
      isNonEvmSendType: true,
      isSolanaSendType: true,
      isStellarSendType: false,
      isXrplSendType: false,
      isTronSendType: false,
    });
  });

  it('return correct type for solana asset send', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: SOLANA_ASSET,
      chainId: SOLANA_NATIVE_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: false,
      isEvmNativeSendType: false,
      isEvmSendType: false,
      isNonEvmNativeSendType: false,
      isNonEvmSendType: true,
      isSolanaSendType: true,
      isStellarSendType: false,
      isXrplSendType: false,
      isTronSendType: false,
    });
  });

  it('return correct type for bitcoin asset send', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: BITCOIN_ASSET,
      chainId: BITCOIN_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: true,
      isEvmNativeSendType: false,
      isEvmSendType: false,
      isNonEvmNativeSendType: true,
      isNonEvmSendType: true,
      isSolanaSendType: false,
      isStellarSendType: false,
      isXrplSendType: false,
      isTronSendType: false,
    });
  });

  it('return correct type for native xrpl asset send', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: XRPL_NATIVE_ASSET,
      chainId: XRPL_NATIVE_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    const result = renderHook();
    expect(result).toEqual({
      isBitcoinSendType: false,
      isEvmNativeSendType: false,
      isEvmSendType: false,
      isNonEvmNativeSendType: true,
      isNonEvmSendType: true,
      isSolanaSendType: false,
      isStellarSendType: false,
      isTronSendType: false,
      isXrplSendType: true,
    });
  });
});
