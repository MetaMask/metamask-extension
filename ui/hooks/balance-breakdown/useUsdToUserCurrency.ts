import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  createUsdToUserCurrencyConverter,
  type FiatConverter,
} from '../../../shared/lib/balance-breakdown';
import { getCurrencyRateControllerCurrencyRates } from '../../../shared/lib/selectors/assets-migration';
import { getCurrentCurrency } from '../../ducks/metamask/metamask';

/**
 * @returns The user's display currency and a converter from USD into it,
 * using the same rate resolution as mobile.
 */
export function useUsdToUserCurrency(): {
  userCurrency: string;
  toUserCurrency: FiatConverter;
} {
  const userCurrency: string = useSelector(getCurrentCurrency);
  const currencyRates = useSelector(getCurrencyRateControllerCurrencyRates);

  const toUserCurrency = useMemo(
    () => createUsdToUserCurrencyConverter({ userCurrency, currencyRates }),
    [userCurrency, currencyRates],
  );

  return { userCurrency, toUserCurrency };
}
