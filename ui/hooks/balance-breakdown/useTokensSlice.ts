import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { BalanceSlice } from '../../../shared/lib/balance-breakdown/types';
import { useAccountGroupLiveTotal } from '../assets/use-account-group-live-total';
import { selectBalanceChangeBySelectedAccountGroup } from '../../selectors/assets';
import { useAssetsHaveLoaded } from '../../components/app/assets/hooks/useAssetsHaveLoaded';

const selectBalanceChange1d = selectBalanceChangeBySelectedAccountGroup('1d');

/**
 * The Tokens slice: the same live account group total and 1-day change the
 * wallet overview shows today, scoped to the enabled networks.
 *
 * @returns The Tokens slice.
 */
export function useTokensSlice(): BalanceSlice {
  const { total, hasBalance } = useAccountGroupLiveTotal();
  const balanceChange1d = useSelector(selectBalanceChange1d);
  const assetsHaveLoaded = useAssetsHaveLoaded();

  const status =
    !hasBalance || total === undefined || !assetsHaveLoaded
      ? 'loading'
      : 'ready';
  const valueFiat = status === 'ready' ? (total ?? 0) : 0;

  return useMemo(
    () => ({
      key: 'tokens' as const,
      isVisible: true,
      valueFiat,
      delta:
        status === 'ready' && balanceChange1d
          ? {
              amount: balanceChange1d.amountChangeInUserCurrency,
              percent: balanceChange1d.percentChange / 100,
            }
          : undefined,
      status,
    }),
    [balanceChange1d, status, valueFiat],
  );
}
