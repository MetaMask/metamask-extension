import type { Hex } from '@metamask/byte-utils';
import { useQuery } from '@metamask/react-data-query';
import type { CanonicalMoneyAccountBalanceResponse } from '@metamask/money-account-balance-service';
import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import { MoneyAccountBalanceServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import { invalidateMoneyAccountBalanceCaches } from '../../helpers/money/invalidate-balance-caches';
import { reportMoneyQueryErrorOnce } from '../../helpers/money/report-money-error';
import type { PersistedMoneyBalance } from '../../ducks/money-balance';
import { useMoneyAccountInfo } from './useMoneyAccountInfo';
import { useMoneyAccountBalance } from './useMoneyAccountBalance';

jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('../../helpers/money/invalidate-balance-caches', () => ({
  invalidateMoneyAccountBalanceCaches: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../helpers/money/report-money-error', () => ({
  ...jest.requireActual('../../helpers/money/report-money-error'),
  reportMoneyQueryErrorOnce: jest.fn(),
}));

jest.mock('./useMoneyAccountInfo', () => ({
  useMoneyAccountInfo: jest.fn(),
}));

const mockUseQuery = jest.mocked(useQuery);
const mockUseMoneyAccountInfo = jest.mocked(useMoneyAccountInfo);
const mockInvalidateCaches = jest.mocked(invalidateMoneyAccountBalanceCaches);
const mockReportMoneyQueryErrorOnce = jest.mocked(reportMoneyQueryErrorOnce);

const MONEY_ADDRESS: Hex = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';
const OTHER_ADDRESS: Hex = '0x2D49EA58A4C70b62c8B56DE971310d9e999c8117';

/**
 * The subset of a `UseQueryResult` this hook reads. Written as a partial rather
 * than the full result type so a test states only the fields it cares about.
 */
type QueryStub<Data> = {
  data: Data | undefined;
  isLoading: boolean;
  isError?: boolean;
  isFetching?: boolean;
  error?: unknown;
};

const LOADED_BALANCE: CanonicalMoneyAccountBalanceResponse = {
  // 6-decimal minimal units: 1 mUSD held bare, 2 mUSD of vault shares.
  musdBalance: '1000000',
  vmusdValueInMusd: '2000000',
  totalBalance: '3000000',
  source: 'api',
  usedFallback: false,
};

const BALANCE_LOADED: QueryStub<CanonicalMoneyAccountBalanceResponse> = {
  data: LOADED_BALANCE,
  isLoading: false,
  isError: false,
  isFetching: false,
};

const BALANCE_LOADING: QueryStub<CanonicalMoneyAccountBalanceResponse> = {
  data: undefined,
  isLoading: true,
  isError: false,
  isFetching: true,
};

const BALANCE_ERROR: QueryStub<CanonicalMoneyAccountBalanceResponse> = {
  data: undefined,
  isLoading: false,
  isError: true,
  isFetching: false,
};

/**
 * Answers the `useQuery` call the hook makes for the canonical balance.
 *
 * @param balance - State of the canonical balance query.
 */
function stubQueries(
  balance: QueryStub<CanonicalMoneyAccountBalanceResponse> = BALANCE_LOADED,
) {
  mockUseQuery.mockImplementation(() => balance as never);
}

/**
 * The `useQuery` options passed for the balance query.
 *
 * @returns The options the balance query was called with, if it was called at all.
 */
const balanceQueryOptions = () => {
  const call = mockUseQuery.mock.calls.find(
    ([options]) =>
      (options.queryKey as unknown[])[0] ===
      MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK,
  );
  return call?.[0] as { queryKey: unknown[]; enabled?: boolean } | undefined;
};

type StateOptions = {
  lastKnownBalance?: PersistedMoneyBalance | null;
};

const buildState = ({ lastKnownBalance = null }: StateOptions = {}) => ({
  metamask: {},
  moneyBalance: { lastKnownBalance },
});

const renderBalanceHook = (
  options?: Parameters<typeof useMoneyAccountBalance>[0],
  state?: StateOptions,
) =>
  renderHookWithProvider(
    () => useMoneyAccountBalance(options),
    buildState(state),
  );

describe('useMoneyAccountBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateCaches.mockResolvedValue(undefined);
    mockUseMoneyAccountInfo.mockReturnValue({
      isMoneyAccountFeatureEnabled: true,
      hasMoneyAccount: true,
      primaryMoneyAccount: { address: MONEY_ADDRESS },
      isGeoIneligible: false,
    });
    stubQueries();
  });

  describe('while the balance is loading', () => {
    beforeEach(() => {
      stubQueries(BALANCE_LOADING);
    });

    it('reports loading rather than an error', () => {
      const { result } = renderBalanceHook();

      expect(result.current.isBalanceLoading).toBe(true);
      expect(result.current.isBalanceFetchError).toBe(false);
      expect(result.current.isBalanceUnavailable).toBe(true);
    });

    it('leaves the amounts undefined, not zero', () => {
      const { result } = renderBalanceHook();

      expect(result.current.tokenTotal).toBeUndefined();
      expect(result.current.withdrawableMusd).toBeUndefined();
      expect(result.current.totalFiatFormatted).toBeUndefined();
      expect(result.current.totalFiatRaw).toBeUndefined();
      expect(result.current.withdrawableFiatFormatted).toBeUndefined();
      expect(result.current.withdrawableFiatRaw).toBeUndefined();
    });

    it('reports no provenance yet', () => {
      const { result } = renderBalanceHook();

      expect(result.current.balanceSource).toBeUndefined();
      expect(result.current.usedFallback).toBe(false);
      expect(result.current.isBalanceDegraded).toBe(false);
    });
  });

  describe('when the balance has loaded', () => {
    it('totals the bare mUSD and the vault position, scaled by the mUSD decimals', () => {
      const { result } = renderBalanceHook();

      expect(result.current.tokenTotal?.toString()).toBe('3');
      expect(result.current.totalFiatFormatted).toBe('$3.00');
      expect(result.current.totalFiatRaw).toBe('3');
      expect(result.current.isBalanceUnavailable).toBe(false);
    });

    it('reports only the vault position as withdrawable', () => {
      const { result } = renderBalanceHook();

      expect(result.current.withdrawableMusd?.toString()).toBe('2');
      expect(result.current.withdrawableFiatFormatted).toBe('$2.00');
      expect(result.current.withdrawableFiatRaw).toBe('2');
    });

    it('rounds the withdrawable display down so it stays withdrawable', () => {
      // Regression: CONF-2196. A $0.50 deposit credits 499,999 micro-units
      // (one unit lost to vault-share conversion). Half-up rounding showed
      // "Available balance: $0.50", but the amount field only accepts two
      // decimals, so the smallest typable match was 0.50 — a hundredth of a
      // cent more than held. That failed the balance check and blocked the
      // withdraw outright, with no typable amount that would work.
      stubQueries({
        ...BALANCE_LOADED,
        data: {
          ...LOADED_BALANCE,
          musdBalance: '0',
          vmusdValueInMusd: '499999',
          totalBalance: '499999',
        },
      });

      const { result } = renderBalanceHook();

      expect(result.current.withdrawableFiatFormatted).toBe('$0.49');
      // Raw keeps full precision so Max still drains the whole vault.
      expect(result.current.withdrawableFiatRaw).toBe('0.499999');
      expect(result.current.withdrawableMusd?.toString()).toBe('0.499999');
    });

    it('keeps the total balance on half-up rounding', () => {
      // Only the withdrawable figure doubles as a spendable target. The total
      // is read-only, so it stays byte-identical with mobile's formatting.
      stubQueries({
        ...BALANCE_LOADED,
        data: {
          ...LOADED_BALANCE,
          musdBalance: '0',
          vmusdValueInMusd: '499999',
          totalBalance: '499999',
        },
      });

      const { result } = renderBalanceHook();

      expect(result.current.totalFiatFormatted).toBe('$0.50');
    });

    it('distinguishes a genuine zero from an unknown balance', () => {
      stubQueries({
        ...BALANCE_LOADED,
        data: {
          ...LOADED_BALANCE,
          musdBalance: '0',
          vmusdValueInMusd: '0',
          totalBalance: '0',
        },
      });

      const { result } = renderBalanceHook();

      // Defined and zero, where the loading and error cases are undefined.
      expect(result.current.tokenTotal?.toString()).toBe('0');
      expect(result.current.withdrawableMusd?.toString()).toBe('0');
      expect(result.current.totalFiatFormatted).toBe('$0.00');
      expect(result.current.totalFiatRaw).toBe('0');
      expect(result.current.isBalanceUnavailable).toBe(false);
    });

    it('collapses a sub-cent balance to $0.00', () => {
      stubQueries({
        ...BALANCE_LOADED,
        data: {
          ...LOADED_BALANCE,
          musdBalance: '1',
          vmusdValueInMusd: '1',
          totalBalance: '2',
        },
      });

      const { result } = renderBalanceHook();

      expect(result.current.totalFiatFormatted).toBe('$0.00');
      // The unrounded amount is still available to a caller that needs it.
      expect(result.current.totalFiatRaw).toBe('0.000002');
    });

    it('surfaces the balance query object', () => {
      const { result } = renderBalanceHook();

      expect(result.current.moneyBalanceQuery.data).toStrictEqual(
        LOADED_BALANCE,
      );
    });
  });

  describe('when the balance fetch fails', () => {
    beforeEach(() => {
      stubQueries(BALANCE_ERROR);
    });

    it('reports the error and withholds every amount', () => {
      const { result } = renderBalanceHook();

      expect(result.current.isBalanceFetchError).toBe(true);
      expect(result.current.isBalanceLoading).toBe(false);
      expect(result.current.isBalanceUnavailable).toBe(true);
      expect(result.current.tokenTotal).toBeUndefined();
      expect(result.current.withdrawableMusd).toBeUndefined();
      expect(result.current.totalFiatFormatted).toBeUndefined();
      expect(result.current.totalFiatRaw).toBeUndefined();
      expect(result.current.withdrawableFiatFormatted).toBeUndefined();
      expect(result.current.withdrawableFiatRaw).toBeUndefined();
    });

    it('forwards the failure to Sentry', () => {
      const error = new Error('balance down');
      stubQueries({ ...BALANCE_ERROR, error });

      renderBalanceHook();

      expect(mockReportMoneyQueryErrorOnce).toHaveBeenCalledWith(
        'fetchBalanceWithFallback',
        '[Money Account] Balance fetch failed',
        error,
        { query: 'fetchBalanceWithFallback' },
      );
    });

    it('offers the last known balance instead', () => {
      const { result } = renderBalanceHook(undefined, {
        lastKnownBalance: {
          address: MONEY_ADDRESS,
          value: '$2,384.34',
          updatedAt: 1,
        },
      });

      expect(result.current.lastKnownTotalFiatFormatted).toBe('$2,384.34');
    });
  });

  describe('provenance and degradation', () => {
    it('reports the API as the source when no failover was needed', () => {
      const { result } = renderBalanceHook();

      expect(result.current.balanceSource).toBe('api');
      expect(result.current.usedFallback).toBe(false);
      expect(result.current.isBalanceDegraded).toBe(false);
    });

    it('reports a degraded RPC balance, still with its amounts', () => {
      stubQueries({
        ...BALANCE_LOADED,
        data: { ...LOADED_BALANCE, source: 'rpc', usedFallback: true },
      });

      const { result } = renderBalanceHook();

      expect(result.current.balanceSource).toBe('rpc');
      expect(result.current.usedFallback).toBe(true);
      expect(result.current.isBalanceDegraded).toBe(true);
      // Degraded is not unavailable: the figure is real, just second-source.
      expect(result.current.totalFiatFormatted).toBe('$3.00');
    });
  });

  describe('the last known balance', () => {
    const persisted: PersistedMoneyBalance = {
      address: MONEY_ADDRESS,
      value: '$2,384.34',
      updatedAt: 1,
    };

    // The last known figure only matters while the live one is unavailable —
    // and a successful fetch immediately overwrites it with the fresh value.
    beforeEach(() => {
      stubQueries(BALANCE_LOADING);
    });

    it('is offered when the account still matches', () => {
      const { result } = renderBalanceHook(undefined, {
        lastKnownBalance: persisted,
      });

      expect(result.current.lastKnownTotalFiatFormatted).toBe('$2,384.34');
    });

    it('is withheld when it belongs to a different account', () => {
      const { result } = renderBalanceHook(undefined, {
        lastKnownBalance: { ...persisted, address: OTHER_ADDRESS },
      });

      expect(result.current.lastKnownTotalFiatFormatted).toBeUndefined();
    });

    it('is persisted on every successful fetch', () => {
      stubQueries(BALANCE_LOADED);

      const { store } = renderBalanceHook();

      expect(store.getState().moneyBalance.lastKnownBalance).toStrictEqual(
        expect.objectContaining({
          address: MONEY_ADDRESS,
          value: '$3.00',
        }),
      );
    });

    it('is not written while the balance is loading', () => {
      stubQueries(BALANCE_LOADING);

      const { store } = renderBalanceHook();

      expect(store.getState().moneyBalance.lastKnownBalance).toBeNull();
    });

    it('is not written on a fetch error', () => {
      stubQueries(BALANCE_ERROR);

      const { store } = renderBalanceHook();

      expect(store.getState().moneyBalance.lastKnownBalance).toBeNull();
    });
  });

  describe('what it costs when there is nothing to show', () => {
    it('fetches nothing when there is no money account', () => {
      mockUseMoneyAccountInfo.mockReturnValue({
        isMoneyAccountFeatureEnabled: false,
        hasMoneyAccount: false,
        primaryMoneyAccount: undefined,
        isGeoIneligible: false,
      });

      renderBalanceHook();

      expect(balanceQueryOptions()?.enabled).toBe(false);
    });

    it('fetches nothing when the caller disables the hook', () => {
      renderBalanceHook({ enabled: false });

      expect(balanceQueryOptions()?.enabled).toBe(false);
    });

    it('keys the balance query by the money account address', () => {
      renderBalanceHook();

      expect(balanceQueryOptions()?.enabled).toBe(true);
      expect(balanceQueryOptions()?.queryKey).toStrictEqual([
        MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK,
        MONEY_ADDRESS,
      ]);
    });
  });

  describe('refetchBalance', () => {
    it('busts both source caches and the UI facade for the account', async () => {
      const { result } = renderBalanceHook();

      await result.current.refetchBalance();

      expect(mockInvalidateCaches).toHaveBeenCalledTimes(1);
      expect(mockInvalidateCaches).toHaveBeenCalledWith(MONEY_ADDRESS);
    });

    it('is a no-op when there is no money account', async () => {
      mockUseMoneyAccountInfo.mockReturnValue({
        isMoneyAccountFeatureEnabled: true,
        hasMoneyAccount: false,
        primaryMoneyAccount: undefined,
        isGeoIneligible: false,
      });

      const { result } = renderBalanceHook();

      await expect(result.current.refetchBalance()).resolves.toBeUndefined();
      expect(mockInvalidateCaches).not.toHaveBeenCalled();
    });

    it('is a no-op when the hook is disabled', async () => {
      const { result } = renderBalanceHook({ enabled: false });

      await expect(result.current.refetchBalance()).resolves.toBeUndefined();
      expect(mockInvalidateCaches).not.toHaveBeenCalled();
    });
  });
});
