import { act, renderHook } from '@testing-library/react';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { parseCaipAssetType, toCaipAssetType } from '@metamask/utils';
import { hexToNumber, type Hex } from '@metamask/byte-utils';
import type { TransactionPaymentToken } from '@metamask/transaction-pay-controller';
import { useSelector } from 'react-redux';
import { getMarketData } from '../../../../selectors';
import { getRemoteFeatureFlags } from '../../../../../shared/lib/selectors/remote-feature-flags';
import { toChecksumHexAddress } from '../../../../../shared/lib/hexstring-utils';
import {
  selectDepositLimits,
  selectStablecoins,
} from '../../selectors/feature-flags';
import { usePayTokenAccountBalance } from '../pay/usePayTokenAccountBalance';
import { useTransactionPayAvailableTokens } from '../pay/useTransactionPayAvailableTokens';
import { useTransactionPayToken } from '../pay/useTransactionPayToken';
import { useAccountTokensLoading } from '../send/useAccountTokensLoading';
import { useTransactionAccountOverride } from './useTransactionAccountOverride';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';
import { DepositPrefillStatus, useDepositPrefill } from './useDepositPrefill';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../pay/usePayTokenAccountBalance');
jest.mock('../pay/useTransactionPayAvailableTokens');
jest.mock('../pay/useTransactionPayToken');
jest.mock('../send/useAccountTokensLoading');
jest.mock('./useTransactionMetadataRequest');
jest.mock('./useTransactionAccountOverride');

/** Ethereum USDT, listed for mainnet in the `stableTokens` defaults. */
const ETHEREUM_USDT_ADDRESS =
  '0xdac17f958d2ee523a2206206994597c13d831ec7' as Hex;
/** Ethereum USDC, also listed, used when switching pay tokens. */
const ETHEREUM_USDC_ADDRESS =
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as Hex;
/** Ethereum DAI. Absent from the defaults, so only listed via the flag. */
const ETHEREUM_DAI_ADDRESS =
  '0x6b175474e89094c44da98b954eedeac495271d0f' as Hex;
const NON_STABLECOIN_ADDRESS =
  '0x1111111111111111111111111111111111111111' as Hex;
const CHAIN_ID_MOCK = '0x1' as Hex;
const TRANSACTION_ID_MOCK = 'test-tx-id';

const useTransactionMetadataRequestMock = jest.mocked(
  useTransactionMetadataRequest,
);
const usePayTokenAccountBalanceMock = jest.mocked(usePayTokenAccountBalance);
const useAccountTokensLoadingMock = jest.mocked(useAccountTokensLoading);
const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
const useTransactionPayAvailableTokensMock = jest.mocked(
  useTransactionPayAvailableTokens,
);
const useTransactionAccountOverrideMock = jest.mocked(
  useTransactionAccountOverride,
);
const useSelectorMock = jest.mocked(useSelector);
let marketDataMock:
  | Record<string, Record<string, { price: number }>>
  | undefined;
let stablecoinsMock: Record<Hex, Hex[]>;

function makeTransactionMeta(
  overrides?: Partial<TransactionMeta>,
): TransactionMeta {
  return {
    id: TRANSACTION_ID_MOCK,
    type: TransactionType.moneyAccountDeposit,
    chainId: CHAIN_ID_MOCK,
    txParams: { from: '0xabc' },
    ...overrides,
  } as unknown as TransactionMeta;
}

function makePayToken({
  address = ETHEREUM_USDT_ADDRESS,
  chainId = CHAIN_ID_MOCK,
  ...overrides
}: Partial<TransactionPaymentToken> & {
  address?: Hex;
  chainId?: Hex;
} = {}): TransactionPaymentToken {
  return {
    assetId: toCaipAssetType(
      'eip155',
      String(hexToNumber(chainId)),
      'erc20',
      address,
    ),
    balanceUsd: '1000',
    // Non-zero raw so uncapped 100% prefill can commit (waits on live raw).
    balanceRaw: '1000000000',
    decimals: 6,
    ...overrides,
  } as TransactionPaymentToken;
}

/**
 * The `stableTokens` fallback list, resolved through the real selector so the
 * tests exercise the addresses that ship when the flag is absent.
 */
function getDefaultStablecoins(): Record<Hex, Hex[]> {
  return selectStablecoins({
    metamask: { remoteFeatureFlags: {} },
  } as unknown as Parameters<typeof selectStablecoins>[0]);
}

function setupMocks(
  overrides: {
    prefilledAmountDefault?: { enabled: boolean };
    prefilledAmountOverrides?: Record<string, { enabled: boolean }>;
    depositLimits?: Record<string, number>;
    payToken?: TransactionPaymentToken | null;
    transactionMeta?: TransactionMeta;
    accountOverride?: Hex;
    stablecoin?: boolean;
    stablecoins?: Record<Hex, Hex[]>;
    isLiveBalance?: boolean;
    isAccountTokensLoading?: boolean;
    availableTokens?: { disabled?: boolean; fiat?: { balance: number } }[];
  } = {},
) {
  const {
    prefilledAmountDefault = { enabled: false },
    prefilledAmountOverrides = { moneyAccountDeposit: { enabled: true } },
    depositLimits = {},
    transactionMeta = makeTransactionMeta(),
    stablecoin = true,
    stablecoins = getDefaultStablecoins(),
    isLiveBalance = true,
    isAccountTokensLoading = false,
    availableTokens = [{ fiat: { balance: 1000 } }],
  } = overrides;

  let resolvedPayToken =
    'payToken' in overrides
      ? (overrides.payToken ?? undefined)
      : makePayToken();

  // `stablecoin: false` is expressed as a token the flag does not list, since
  // the hook now decides from the address rather than a mocked predicate.
  if (resolvedPayToken && !stablecoin) {
    const { chain } = parseCaipAssetType(resolvedPayToken.assetId);
    resolvedPayToken = {
      ...resolvedPayToken,
      assetId: toCaipAssetType(
        chain.namespace,
        chain.reference,
        'erc20',
        NON_STABLECOIN_ADDRESS,
      ),
    };
  }

  stablecoinsMock = stablecoins;

  useTransactionMetadataRequestMock.mockReturnValue(transactionMeta);
  useTransactionPayTokenMock.mockReturnValue({
    payToken: resolvedPayToken,
    setPayToken: jest.fn(),
    isNative: false,
  } as ReturnType<typeof useTransactionPayToken>);
  usePayTokenAccountBalanceMock.mockReturnValue({
    balanceUsd: resolvedPayToken?.balanceUsd ?? '0',
    balanceRaw: resolvedPayToken?.balanceRaw ?? '0',
    isLiveBalance,
    isBalanceUsdKnown: Number(resolvedPayToken?.balanceUsd ?? '0') > 0,
  });
  useAccountTokensLoadingMock.mockReturnValue(isAccountTokensLoading);
  useTransactionPayAvailableTokensMock.mockReturnValue(
    availableTokens as ReturnType<typeof useTransactionPayAvailableTokens>,
  );
  useTransactionAccountOverrideMock.mockReturnValue(overrides.accountOverride);
  // The hook checksums the pay token address before reading market data, so
  // every chain the tests pay from carries a priced entry for each address.
  marketDataMock = Object.fromEntries(
    [CHAIN_ID_MOCK, ...Object.keys(getDefaultStablecoins())].map((chainId) => [
      chainId,
      Object.fromEntries(
        [
          ETHEREUM_USDT_ADDRESS,
          ETHEREUM_USDC_ADDRESS,
          ETHEREUM_DAI_ADDRESS,
          NON_STABLECOIN_ADDRESS,
          ...Object.values(getDefaultStablecoins()).flat(),
        ].map((address) => [toChecksumHexAddress(address), { price: 1 }]),
      ),
    ]),
  );

  useSelectorMock.mockImplementation((selector) => {
    if (selector === getMarketData) {
      return marketDataMock;
    }
    if (selector === getRemoteFeatureFlags) {
      return {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        confirmations_pay_extended: {
          prefilledAmount: {
            default: prefilledAmountDefault,
            overrides: prefilledAmountOverrides,
          },
        },
      };
    }
    if (selector === selectDepositLimits) {
      return depositLimits;
    }
    if (selector === selectStablecoins) {
      return stablecoinsMock;
    }
    return undefined;
  });
}

function runHook(options?: { disable?: boolean }) {
  return renderHook(() => useDepositPrefill(options));
}

describe('useDepositPrefill', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    setupMocks();
  });

  describe('enabled/disabled', () => {
    it('returns disabled result when flag is disabled', () => {
      setupMocks({
        prefilledAmountDefault: { enabled: false },
        prefilledAmountOverrides: {},
      });

      const { result } = runHook();

      expect(result.current).toEqual({
        prefillAmount: undefined,
        percentage: undefined,
        isLimitCapped: false,
        isUncappedMaxPrefill: false,
        status: DepositPrefillStatus.Disabled,
      });
    });

    it('returns disabled result when disable option is true even if flag is enabled', () => {
      setupMocks();

      const { result } = runHook({ disable: true });

      expect(result.current).toEqual({
        prefillAmount: undefined,
        percentage: undefined,
        isLimitCapped: false,
        isUncappedMaxPrefill: false,
        status: DepositPrefillStatus.Disabled,
      });
    });

    it('returns enabled when flag has override for moneyAccountDeposit', () => {
      setupMocks();

      const { result } = runHook();

      expect(result.current.status).not.toBe(DepositPrefillStatus.Disabled);
      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBeDefined();
    });
  });

  describe('prefillAmount computation', () => {
    [
      TransactionType.perpsDeposit,
      TransactionType.predictDeposit,
      TransactionType.predictDepositAndOrder,
    ].forEach((transactionType) => {
      it(`computes 50% for stablecoin ${transactionType} transactions`, () => {
        setupMocks({
          transactionMeta: makeTransactionMeta({ type: transactionType }),
          stablecoin: true,
          payToken: makePayToken({ balanceUsd: '1000' }),
          prefilledAmountDefault: { enabled: true },
          prefilledAmountOverrides: {},
        });

        const { result } = runHook();

        expect(result.current.prefillAmount).toBe('500');
        expect(result.current.percentage).toBe(50);
        expect(result.current.isUncappedMaxPrefill).toBe(false);
      });
    });

    it('computes 100% for listed stablecoins', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.percentage).toBe(100);
      expect(result.current.isUncappedMaxPrefill).toBe(true);
    });

    it('prefills the full balance for every fallback stablecoin', () => {
      for (const [chainId, addresses] of Object.entries(
        getDefaultStablecoins(),
      )) {
        for (const address of addresses) {
          setupMocks({
            payToken: makePayToken({
              address,
              balanceUsd: '1000',
              chainId: chainId as Hex,
            }),
          });

          const { result } = runHook();

          expect(result.current.prefillAmount).toBe('1000');
          expect(result.current.percentage).toBe(100);
        }
      }
    });

    // The flag stores lowercase addresses, but pay tokens can arrive
    // checksummed, so the lookup has to normalise before comparing.
    it('computes 100% when the pay token address is checksummed', () => {
      setupMocks({
        payToken: makePayToken({
          address: toChecksumHexAddress(ETHEREUM_USDT_ADDRESS) as Hex,
          balanceUsd: '80',
        }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('80');
      expect(result.current.percentage).toBe(100);
    });

    it('computes 100% for a flag-listed token that is absent from the fallback list', () => {
      setupMocks({
        payToken: makePayToken({
          address: ETHEREUM_DAI_ADDRESS,
          balanceUsd: '1000',
        }),
        stablecoins: {
          [CHAIN_ID_MOCK]: [ETHEREUM_USDT_ADDRESS, ETHEREUM_DAI_ADDRESS],
        },
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('1000');
      expect(result.current.percentage).toBe(100);
    });

    it('computes 50% for a fallback stablecoin the flag omits', () => {
      setupMocks({
        payToken: makePayToken({
          address: ETHEREUM_USDT_ADDRESS,
          balanceUsd: '1000',
        }),
        stablecoins: { [CHAIN_ID_MOCK]: [ETHEREUM_USDC_ADDRESS] },
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.percentage).toBe(50);
    });

    // The same address can be a stablecoin on one chain and something else on
    // another, so a listing must not leak across chains.
    it('computes 50% when the pay token is listed only on another chain', () => {
      setupMocks({
        payToken: makePayToken({
          address: ETHEREUM_USDT_ADDRESS,
          balanceUsd: '1000',
          chainId: '0xa4b1',
        }),
        stablecoins: { [CHAIN_ID_MOCK]: [ETHEREUM_USDT_ADDRESS] },
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.percentage).toBe(50);
    });

    it('computes 50% for non-stablecoin tokens', () => {
      setupMocks({
        stablecoin: false,
        payToken: makePayToken({ balanceUsd: '1000' }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.isUncappedMaxPrefill).toBe(false);
    });

    it('caps at deposit limit when balance exceeds it', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '200000' }),
        depositLimits: { moneyAccountDeposit: 100000 },
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('100000');
      expect(result.current.isUncappedMaxPrefill).toBe(false);
    });

    it('keeps uncapped max when balance is under the deposit limit', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
        depositLimits: { moneyAccountDeposit: 100000 },
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.isUncappedMaxPrefill).toBe(true);
    });

    it('does not commit uncapped max until live balanceRaw is available', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500', balanceRaw: '0' }),
      });

      const { result, rerender } = runHook();

      expect(result.current.isUncappedMaxPrefill).toBe(true);
      expect(result.current.status).not.toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).toBe(DepositPrefillStatus.Loading);

      usePayTokenAccountBalanceMock.mockReturnValue({
        balanceUsd: '500',
        balanceRaw: '500000000',
        isLiveBalance: true,
        isBalanceUsdKnown: true,
      });
      act(() => {
        rerender();
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).not.toBe(DepositPrefillStatus.Loading);
    });

    it('does not treat a controller-snapshot balance as an uncapped max prefill', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
        isLiveBalance: false,
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.isUncappedMaxPrefill).toBe(false);
    });

    it('waits for the funding account tokens before committing a snapshot balance', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
        isLiveBalance: false,
        isAccountTokensLoading: true,
      });

      const { result, rerender } = runHook();

      expect(result.current.status).not.toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).toBe(DepositPrefillStatus.Loading);

      usePayTokenAccountBalanceMock.mockReturnValue({
        balanceUsd: '20',
        balanceRaw: '20000000',
        isLiveBalance: true,
        isBalanceUsdKnown: true,
      });
      useAccountTokensLoadingMock.mockReturnValue(false);
      act(() => {
        rerender();
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBe('20');
      expect(result.current.isUncappedMaxPrefill).toBe(true);
    });

    it('commits the snapshot balance once the funding account tokens have loaded', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
        isLiveBalance: false,
        isAccountTokensLoading: false,
      });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).not.toBe(DepositPrefillStatus.Loading);
      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.isUncappedMaxPrefill).toBe(false);
    });

    it('does not commit a positive prefill until pay-token market data is available', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
      });
      marketDataMock = undefined;

      const { result, rerender } = runHook();

      expect(result.current.status).not.toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).toBe(DepositPrefillStatus.Loading);

      marketDataMock = {
        [CHAIN_ID_MOCK]: {
          [toChecksumHexAddress(ETHEREUM_USDT_ADDRESS)]: { price: 1 },
        },
      };
      act(() => {
        rerender();
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).not.toBe(DepositPrefillStatus.Loading);
    });

    it('returns undefined when no payToken', () => {
      setupMocks({ payToken: null });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBeUndefined();
      expect(result.current.isUncappedMaxPrefill).toBe(false);
    });

    it('returns 0.0 when balanceUsd is 0', () => {
      setupMocks({
        payToken: makePayToken({ balanceUsd: '0' }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('0.0');
      expect(result.current.isUncappedMaxPrefill).toBe(false);
    });

    it('formats integer amounts without decimals', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('500');
      expect(result.current.prefillAmount).not.toBe('500.00');
    });

    it('formats decimal amounts to 2 places', () => {
      setupMocks({
        stablecoin: false,
        payToken: makePayToken({ balanceUsd: '2.54' }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('1.27');
    });

    it('handles high-precision balanceUsd without throwing', () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '7.129952593380517' }),
      });

      const { result } = runHook();

      expect(result.current.prefillAmount).toBe('7.12');
    });
  });

  describe('commit effect', () => {
    it('settles to prefilled after commit', () => {
      setupMocks();

      const { result } = runHook();

      expect(result.current.status).not.toBe(DepositPrefillStatus.Loading);
      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
    });

    it('only commits once when balance changes on same token', async () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
      });

      const { result, rerender } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBe('500');

      useTransactionPayTokenMock.mockReturnValue({
        payToken: makePayToken({ balanceUsd: '9999' }),
        setPayToken: jest.fn(),
        isNative: false,
      } as ReturnType<typeof useTransactionPayToken>);

      await act(async () => {
        rerender();
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
    });
  });

  describe('reset effect', () => {
    it('resets when switching to a zero-balance account', async () => {
      setupMocks();

      const { result, rerender } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);

      useTransactionAccountOverrideMock.mockReturnValue(
        '0xnewaccount000000000000000000000000000000' as Hex,
      );
      useTransactionPayTokenMock.mockReturnValue({
        payToken: makePayToken({ balanceUsd: '0' }),
        setPayToken: jest.fn(),
        isNative: false,
      } as ReturnType<typeof useTransactionPayToken>);
      usePayTokenAccountBalanceMock.mockReturnValue({
        balanceUsd: '0',
        balanceRaw: '0',
        isLiveBalance: true,
        isBalanceUsdKnown: true,
      });

      await act(async () => {
        rerender();
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.status).not.toBe(DepositPrefillStatus.Loading);
      expect(result.current.prefillAmount).toBe('0.0');
    });

    it('recommits for a new confirmation rendered by the same mounted UI', async () => {
      setupMocks();

      const statuses: DepositPrefillStatus[] = [];
      const { result, rerender } = renderHook(() => {
        const value = useDepositPrefill();
        statuses.push(value.status);
        return value;
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      statuses.length = 0;

      useTransactionMetadataRequestMock.mockReturnValue(
        makeTransactionMeta({ id: 'second-tx-id' }),
      );

      await act(async () => {
        rerender();
      });

      // The commit is released before being re-applied so the consumer's
      // apply effect runs again for the new confirmation.
      expect(statuses).toContain(DepositPrefillStatus.Loading);
      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
    });

    it('recommits with new amount when payToken address changes', async () => {
      setupMocks({
        stablecoin: true,
        payToken: makePayToken({ balanceUsd: '500' }),
      });

      const { result, rerender } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBe('500');

      useTransactionPayTokenMock.mockReturnValue({
        payToken: makePayToken({
          address: ETHEREUM_USDC_ADDRESS,
          balanceUsd: '800',
          balanceRaw: '800000000',
        }),
        setPayToken: jest.fn(),
        isNative: false,
      } as ReturnType<typeof useTransactionPayToken>);
      usePayTokenAccountBalanceMock.mockReturnValue({
        balanceUsd: '800',
        balanceRaw: '800000000',
        isLiveBalance: true,
        isBalanceUsdKnown: true,
      });

      await act(async () => {
        rerender();
      });

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBe('800');
    });
  });

  describe('status', () => {
    it('true while no pay token has been auto-selected yet', () => {
      setupMocks({ payToken: null });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Loading);
    });

    it('true while the funding account tokens are still loading', () => {
      setupMocks({ payToken: null, isAccountTokensLoading: true });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Loading);
    });

    it('false when the selected pay token has a zero balance', () => {
      setupMocks({
        payToken: makePayToken({ balanceUsd: '0' }),
      });

      const { result } = runHook();

      expect(result.current.status).not.toBe(DepositPrefillStatus.Loading);
      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBe('0.0');
    });

    it('disabled when not enabled', () => {
      setupMocks({
        prefilledAmountDefault: { enabled: false },
        prefilledAmountOverrides: {},
      });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Disabled);
    });

    it('skipped when no pay token resolved and no funded token is available', () => {
      setupMocks({
        payToken: null,
        availableTokens: [{ fiat: { balance: 0 } }],
      });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Skipped);
    });

    it('skipped when no pay token resolved and the token list is empty', () => {
      setupMocks({ payToken: null, availableTokens: [] });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Skipped);
    });

    it('loading rather than skipped while the funding account tokens are still loading', () => {
      setupMocks({
        payToken: null,
        availableTokens: [],
        isAccountTokensLoading: true,
      });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Loading);
    });

    it('ignores disabled tokens when deciding the account has funds', () => {
      setupMocks({
        payToken: null,
        availableTokens: [{ disabled: true, fiat: { balance: 1000 } }],
      });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Skipped);
    });

    it('prefilled rather than skipped when a resolved pay token has a zero balance', () => {
      setupMocks({
        payToken: makePayToken({ balanceUsd: '0' }),
        availableTokens: [{ fiat: { balance: 0 } }],
      });

      const { result } = runHook();

      expect(result.current.status).toBe(DepositPrefillStatus.Prefilled);
      expect(result.current.prefillAmount).toBe('0.0');
    });
  });
});
