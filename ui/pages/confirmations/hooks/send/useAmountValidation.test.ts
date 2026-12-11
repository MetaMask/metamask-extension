import { act, waitFor } from '@testing-library/react';
import { Numeric } from '../../../../../shared/lib/Numeric';
import mockState from '../../../../../test/data/mock-state.json';
import { EVM_NATIVE_ASSET } from '../../../../../test/data/send/assets';
import { renderHookWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { Asset, AssetStandard } from '../../types/send';
import * as SendContext from '../../context/send';
import {
  useAmountValidation,
  validateERC1155Balance,
  validateTokenBalance,
  validatePositiveNumericString,
  mapSnapErrorCodeIntoTranslation,
} from './useAmountValidation';

const mockDebounce = jest.fn((fn: (...args: unknown[]) => unknown) => {
  const immediate = (...args: unknown[]) => fn(...args);
  immediate.cancel = jest.fn();
  return immediate;
});

jest.mock('lodash', () => ({
  ...jest.requireActual('lodash'),
  debounce: (...args: unknown[]) =>
    mockDebounce(...(args as Parameters<typeof mockDebounce>)),
}));

const mockValidateAmountWithSnap = jest.fn();

jest.mock('./useSnapAmountOnInput', () => ({
  useSnapAmountOnInput: () => ({
    validateAmountWithSnap: (...args: unknown[]) =>
      mockValidateAmountWithSnap(...args),
  }),
}));

const MOCK_ADDRESS_1 = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';

describe('validateERC1155Balance', () => {
  it('return error if amount is greater than balance and not otherwise', () => {
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.ERC1155 } as unknown as Asset,
        '5',
        (str: string) => str,
      ),
    ).toEqual(undefined);
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.ERC1155 } as unknown as Asset,
        '1',
        (str: string) => str,
      ),
    ).toEqual(undefined);
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.ERC1155 } as unknown as Asset,
        '10',
        (str: string) => str,
      ),
    ).toEqual('insufficientFundsSend');
  });

  it('returns undefined for non-ERC1155 assets', () => {
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.ERC20 } as unknown as Asset,
        '10',
        (str: string) => str,
      ),
    ).toEqual(undefined);
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.Native } as unknown as Asset,
        '10',
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });

  it('returns undefined when asset has no balance', () => {
    expect(
      validateERC1155Balance(
        { standard: AssetStandard.ERC1155 } as unknown as Asset,
        '10',
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });

  it('returns undefined when value is undefined or empty', () => {
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.ERC1155 } as unknown as Asset,
        undefined,
        (str: string) => str,
      ),
    ).toEqual(undefined);
    expect(
      validateERC1155Balance(
        { balance: 5, standard: AssetStandard.ERC1155 } as unknown as Asset,
        '',
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });

  it('returns undefined when asset is undefined', () => {
    expect(
      validateERC1155Balance(
        undefined as unknown as Asset,
        '10',
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });
});

describe('validatePositiveNumericString', () => {
  it('returns undefined for valid positive numeric strings', () => {
    expect(validatePositiveNumericString('123', (str: string) => str)).toEqual(
      undefined,
    );
    expect(validatePositiveNumericString('0.5', (str: string) => str)).toEqual(
      undefined,
    );
    expect(
      validatePositiveNumericString('1.234567', (str: string) => str),
    ).toEqual(undefined);
    expect(validatePositiveNumericString('0', (str: string) => str)).toEqual(
      undefined,
    );
  });

  it('returns error for invalid numeric strings', () => {
    expect(validatePositiveNumericString('abc', (str: string) => str)).toEqual(
      'invalidValue',
    );
    expect(validatePositiveNumericString('-5', (str: string) => str)).toEqual(
      'invalidValue',
    );
    expect(
      validatePositiveNumericString('12.34.56', (str: string) => str),
    ).toEqual('invalidValue');
    expect(
      validatePositiveNumericString('12a34', (str: string) => str),
    ).toEqual('invalidValue');
  });

  it('returns error for empty or whitespace strings', () => {
    expect(validatePositiveNumericString('', (str: string) => str)).toEqual(
      'invalidValue',
    );
    expect(validatePositiveNumericString('  ', (str: string) => str)).toEqual(
      'invalidValue',
    );
  });
});

describe('validateTokenBalance', () => {
  it('return error if amount is greater than balance and not otherwise', () => {
    expect(
      validateTokenBalance(
        '1',
        new Numeric('1000000000000000000', 10),
        18,
        (str: string) => str,
      ),
    ).toEqual(undefined);
    expect(
      validateTokenBalance(
        '10',
        new Numeric('1000000000000000000', 10),
        18,
        (str: string) => str,
      ),
    ).toEqual('insufficientFundsSend');
  });

  it('returns undefined when amount equals balance (boundary case)', () => {
    expect(
      validateTokenBalance(
        '1',
        new Numeric('1000000000000000000', 10),
        18,
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });

  it('returns error when balance is zero', () => {
    expect(
      validateTokenBalance('1', new Numeric('0', 10), 18, (str: string) => str),
    ).toEqual('insufficientFundsSend');
  });

  it('handles undefined decimals', () => {
    expect(
      validateTokenBalance(
        '1',
        new Numeric('1000000000000000000', 10),
        undefined,
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });

  it('handles very small amounts correctly', () => {
    expect(
      validateTokenBalance(
        '0.000001',
        new Numeric('1000000000000', 10),
        18,
        (str: string) => str,
      ),
    ).toEqual(undefined);
  });
});

describe('mapSnapErrorCodeIntoTranslation', () => {
  it('returns insufficientFundsSend for InsufficientBalance', () => {
    expect(
      mapSnapErrorCodeIntoTranslation(
        'InsufficientBalance',
        (str: string) => str,
      ),
    ).toEqual('insufficientFundsSend');
  });

  it('returns insufficientBalanceToCoverFees for InsufficientBalanceToCoverFee', () => {
    expect(
      mapSnapErrorCodeIntoTranslation(
        'InsufficientBalanceToCoverFee',
        (str: string) => str,
      ),
    ).toEqual('insufficientBalanceToCoverFees');
  });

  it('returns invalidValue for Invalid', () => {
    expect(
      mapSnapErrorCodeIntoTranslation('Invalid', (str: string) => str),
    ).toEqual('invalidValue');
  });

  it('returns invalidValue for unknown error codes', () => {
    expect(
      mapSnapErrorCodeIntoTranslation('UnknownErrorCode', (str: string) => str),
    ).toEqual('invalidValue');
  });
});

const STELLAR_ACCOUNT_ID = 'stellar-account-id';
const STELLAR_NATIVE_ASSET_ID = 'stellar:pubnet/slip44:148';
const STELLAR_NATIVE_ASSET = {
  assetId: STELLAR_NATIVE_ASSET_ID,
  chainId: 'stellar:pubnet',
  decimals: 7,
  isNative: true,
  // 13.8482214 XLM in stroops
  rawBalance: '0x8411226',
  symbol: 'XLM',
};

const getStellarState = (withSpendableMetadata = true) => ({
  ...mockState,
  metamask: {
    ...mockState.metamask,
    assetsBalance: {
      [STELLAR_ACCOUNT_ID]: {
        [STELLAR_NATIVE_ASSET_ID]: {
          amount: '13.8482214',
          ...(withSpendableMetadata
            ? {
                metadata: {
                  minimumReserveBalance: '30000000',
                  spendableBalance: '108482214',
                },
              }
            : {}),
        },
      },
    },
    assetsInfo: {
      [STELLAR_NATIVE_ASSET_ID]: {
        decimals: 7,
        name: 'Stellar Lumens',
        symbol: 'XLM',
        type: 'native',
      },
    },
  },
});

const mockStellarSendContext = (value: string) =>
  jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
    asset: STELLAR_NATIVE_ASSET,
    chainId: 'stellar:pubnet',
    fromAccount: { id: STELLAR_ACCOUNT_ID },
    value,
  } as unknown as SendContext.SendContextType);

describe('useAmountValidation', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockValidateAmountWithSnap.mockReset();
  });

  it('return field for amount error', () => {
    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    expect(result.current.amountError).toEqual(undefined);
    expect(result.current.validateNonEvmAmountAsync).toBeDefined();
  });

  it('snap validation is debounced with 300ms delay for non-EVM send flows', async () => {
    jest.useFakeTimers();

    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: {
        isNative: true,
        rawBalance: '0xde0b6b3a7640000',
        decimals: 18,
      },
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      from: MOCK_ADDRESS_1,
      value: '1',
    } as unknown as SendContext.SendContextType);

    mockValidateAmountWithSnap.mockResolvedValue({ valid: true, errors: [] });

    renderHookWithProvider(() => useAmountValidation(), mockState);

    expect(mockValidateAmountWithSnap).not.toHaveBeenCalled();

    jest.advanceTimersByTime(300);

    await waitFor(() => {
      expect(mockValidateAmountWithSnap).toHaveBeenCalled();
    });

    jest.useRealTimers();
  });

  it('return error for invalid amount value', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
      value: 'abc',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Invalid value'),
    );
  });

  it('return error if amount of native asset is more than balance', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x5' },
      chainId: '0x5',
      from: MOCK_ADDRESS_1,
      value: '10',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Insufficient funds'),
    );
  });

  it('does not return error for undefined amount value', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('does not return error for empty string amount value', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
      value: '',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('does not return error for null amount value', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
      value: null,
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('return error for negative amount value', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
      value: '-5',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Invalid value'),
    );
  });

  it('accepts valid zero amount', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x5' },
      chainId: '0x5',
      from: MOCK_ADDRESS_1,
      value: '0',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('accepts valid decimal amount', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x8ac7230489e80000' },
      chainId: '0x5',
      from: MOCK_ADDRESS_1,
      value: '0.5',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('accepts "." as zero without reporting invalid amount', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x8ac7230489e80000' },
      chainId: '0x5',
      from: MOCK_ADDRESS_1,
      value: '.',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('accepts "0." as zero without reporting invalid amount', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x8ac7230489e80000' },
      chainId: '0x5',
      from: MOCK_ADDRESS_1,
      value: '0.',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('accepts trailing dot as valid intermediate input', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x8ac7230489e80000' },
      chainId: '0x5',
      from: MOCK_ADDRESS_1,
      value: '5.',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('return error for ERC1155 token with amount exceeding balance', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: {
        balance: 5,
        standard: AssetStandard.ERC1155,
        decimals: 0,
      },
      from: MOCK_ADDRESS_1,
      value: '10',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Insufficient funds'),
    );
  });

  it('accepts valid ERC1155 token amount within balance', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: {
        balance: 10,
        standard: AssetStandard.ERC1155,
        decimals: 0,
      },
      from: MOCK_ADDRESS_1,
      value: '5',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() => expect(result.current.amountError).toEqual(undefined));
  });

  it('return error for ERC20 token with amount exceeding balance', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: {
        rawBalance: '0x2710', // 10000 in decimal
        standard: AssetStandard.ERC20,
        decimals: 18,
      },
      from: MOCK_ADDRESS_1,
      value: '100',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Insufficient funds'),
    );
  });

  it('return error for special characters in amount', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
      value: '1@23',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Invalid value'),
    );
  });

  it('validateNonEvmAmountAsync can be called manually', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_NATIVE_ASSET,
      from: MOCK_ADDRESS_1,
      value: '1',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );

    const error = await result.current.validateNonEvmAmountAsync();
    expect(error).toEqual(undefined);
  });

  it('returns error when non-EVM account has zero balance', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: {
        isNative: true,
        rawBalance: '0x0',
        decimals: 18,
      },
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      from: MOCK_ADDRESS_1,
      value: '1',
    } as unknown as SendContext.SendContextType);

    const { result } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );
    await waitFor(() =>
      expect(result.current.amountError).toEqual('Insufficient funds'),
    );
  });

  it('re-runs non-EVM validation when balance changes with the same amount', async () => {
    const mockSendContext = jest.spyOn(SendContext, 'useSendContext');
    mockSendContext.mockReturnValue({
      asset: {
        isNative: true,
        rawBalance: '0xde0b6b3a7640000',
        decimals: 18,
      },
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      from: MOCK_ADDRESS_1,
      value: '1',
    } as unknown as SendContext.SendContextType);

    const { result, rerender } = renderHookWithProvider(
      () => useAmountValidation(),
      mockState,
    );

    await waitFor(() => expect(result.current.amountError).toEqual(undefined));

    mockSendContext.mockReturnValue({
      asset: {
        isNative: true,
        rawBalance: '0x0',
        decimals: 18,
      },
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      from: MOCK_ADDRESS_1,
      value: '1',
    } as unknown as SendContext.SendContextType);

    rerender();

    await waitFor(() =>
      expect(result.current.amountError).toEqual('Insufficient funds'),
    );
  });

  describe('Stellar native XLM spendable balance', () => {
    const EXCEEDS_SPENDABLE = 'Exceeds spendable balance';

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const flushSnapValidation = async () => {
      await act(async () => {
        jest.advanceTimersByTime(300);
      });
    };

    it('returns insufficient funds when amount is above the total balance', async () => {
      mockStellarSendContext('20');

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(),
      );
      await flushSnapValidation();

      await waitFor(() =>
        expect(result.current.amountError).toEqual('Insufficient funds'),
      );
      expect(mockValidateAmountWithSnap).not.toHaveBeenCalled();
    });

    it('returns exceeds spendable balance when amount is between spendable and total balance', async () => {
      mockStellarSendContext('13.848');
      mockValidateAmountWithSnap.mockResolvedValue({
        valid: false,
        errors: [{ code: 'InsufficientBalance' }],
      });

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(),
      );
      await flushSnapValidation();

      await waitFor(() =>
        expect(result.current.amountError).toEqual(EXCEEDS_SPENDABLE),
      );
    });

    it('returns exceeds spendable balance from validateNonEvmAmountAsync', async () => {
      mockStellarSendContext('13.848');
      mockValidateAmountWithSnap.mockResolvedValue({
        valid: false,
        errors: [{ code: 'InsufficientBalance' }],
      });

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(),
      );

      let error: string | undefined;
      await act(async () => {
        error = await result.current.validateNonEvmAmountAsync();
      });
      expect(error).toEqual(EXCEEDS_SPENDABLE);
    });

    it('falls back to insufficient funds when spendable metadata is missing', async () => {
      mockStellarSendContext('13.848');
      mockValidateAmountWithSnap.mockResolvedValue({
        valid: false,
        errors: [{ code: 'InsufficientBalance' }],
      });

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(false),
      );
      await flushSnapValidation();

      await waitFor(() =>
        expect(result.current.amountError).toEqual('Insufficient funds'),
      );
    });

    it('keeps the fee error unchanged', async () => {
      mockStellarSendContext('10.8482214');
      mockValidateAmountWithSnap.mockResolvedValue({
        valid: false,
        errors: [{ code: 'InsufficientBalanceToCoverFee' }],
      });

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(),
      );
      await flushSnapValidation();

      await waitFor(() =>
        expect(result.current.amountError).toEqual(
          'Insufficient balance to cover fees',
        ),
      );
    });

    it('does not change the Tron insufficient balance error', async () => {
      jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
        asset: {
          assetId: 'tron:728126428/slip44:195',
          chainId: 'tron:728126428',
          decimals: 6,
          isNative: true,
          rawBalance: '0x989680',
          symbol: 'TRX',
        },
        chainId: 'tron:728126428',
        fromAccount: { id: STELLAR_ACCOUNT_ID },
        value: '5',
      } as unknown as SendContext.SendContextType);
      mockValidateAmountWithSnap.mockResolvedValue({
        valid: false,
        errors: [{ code: 'InsufficientBalance' }],
      });

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(),
      );
      await flushSnapValidation();

      await waitFor(() =>
        expect(result.current.amountError).toEqual('Insufficient funds'),
      );
    });

    it('keeps the insufficient funds error for EVM sends', async () => {
      jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
        asset: { ...EVM_NATIVE_ASSET, rawBalance: '0x5' },
        chainId: '0x5',
        from: MOCK_ADDRESS_1,
        value: '10',
      } as unknown as SendContext.SendContextType);

      const { result } = renderHookWithProvider(
        () => useAmountValidation(),
        getStellarState(),
      );
      await flushSnapValidation();

      await waitFor(() =>
        expect(result.current.amountError).toEqual('Insufficient funds'),
      );
      expect(mockValidateAmountWithSnap).not.toHaveBeenCalled();
    });
  });
});
