import { type BalanceChangePeriod } from '@metamask/assets-controllers';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  getPrivacyMode,
  selectAnyEnabledNetworksAreAvailable,
} from '../../../../selectors';
import { selectBalanceChangeBySelectedAccountGroup } from '../../../../selectors/assets';
import { isZeroAmount } from '../../../../helpers/utils/number-utils';
import type { BalanceSliceDelta } from '../../../../../shared/lib/balance-breakdown';
import { determineBalanceColor, isValidAmount } from './get-display-balance';

/**
 * @param period - The balance change period.
 * @param deltaOverride - Replaces the account group change with a change
 * across products (the homepage balance breakdown). `percent` is a fraction.
 * @returns The balance change and how to display it.
 */
export const useAccountGroupBalanceDisplay = (
  period: BalanceChangePeriod,
  deltaOverride?: BalanceSliceDelta,
) => {
  const privacyMode = useSelector(getPrivacyMode);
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
  const { amountChangeInUserCurrency, percentChange } = deltaOverride
    ? {
        amountChangeInUserCurrency: deltaOverride.amount,
        percentChange:
          deltaOverride.percent === undefined
            ? undefined
            : deltaOverride.percent * 100,
      }
    : (portfolioChange ?? {});

  const valueChange: number | undefined = [
    isValidAmount(amountChangeInUserCurrency) && amountChangeInUserCurrency,
    isValidAmount(percentChange) && percentChange,
  ].find((v): v is number => v !== false);

  const color = useMemo(
    () => determineBalanceColor(valueChange, privacyMode),
    [valueChange, privacyMode],
  );

  // True while the balance data hasn't arrived yet (networks unavailable + no amount change).
  const isLoading =
    !deltaOverride &&
    !anyEnabledNetworksAreAvailable &&
    isZeroAmount(amountChangeInUserCurrency ?? 0);

  return {
    privacyMode,
    color,
    amountChange: amountChangeInUserCurrency ?? 0,
    percentChange: (percentChange ?? 0) / 100,
    portfolioChange,
    isLoading,
  };
};
