import { type BalanceChangePeriod } from '@metamask/assets-controllers';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectAnyEnabledNetworksAreAvailable } from '../../../../selectors';
import { selectBalanceChangeBySelectedAccountGroup } from '../../../../selectors/assets';
import { isZeroAmount } from '../../../../helpers/utils/number-utils';

export const useAccountGroupBalanceDisplay = (period: BalanceChangePeriod) => {
  const anyEnabledNetworksAreAvailable = useSelector(
    selectAnyEnabledNetworksAreAvailable,
  );

  // Memoized selector for the specified period
  const changeSelector = useMemo(
    () => selectBalanceChangeBySelectedAccountGroup(period),
    [period],
  );

  // Get the data
  const portfolioChange = useSelector(changeSelector);
  const { amountChangeInUserCurrency, percentChange } = portfolioChange ?? {};

  // True while the balance data hasn't arrived yet (networks unavailable + no amount change).
  const isLoading =
    !anyEnabledNetworksAreAvailable &&
    isZeroAmount(amountChangeInUserCurrency ?? 0);

  return {
    amountChange: amountChangeInUserCurrency ?? 0,
    percentChange: (percentChange ?? 0) / 100,
    isLoading,
  };
};
