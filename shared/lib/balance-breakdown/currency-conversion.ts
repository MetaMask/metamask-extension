import type { FiatConverter } from './types';

const ETH_TICKER = 'ETH';

/**
 * A `CurrencyRateController` entry. Only the fields used for conversion are
 * required.
 */
export type CurrencyRateEntryLike = {
  conversionRate?: number | null;
  usdConversionRate?: number | null;
};

export type CurrencyRatesLike = Record<
  string,
  CurrencyRateEntryLike | undefined
>;

/**
 * Picks a rate entry for fiat conversion: prefers `preferredTicker` when both
 * `conversionRate` and `usdConversionRate` are present, otherwise falls back to
 * the first map entry that has both.
 *
 * @param currencyRates - `CurrencyRateController` `currencyRates`.
 * @param preferredTicker - The native ticker to prefer.
 * @returns The resolved rates, or `undefined` when none are usable.
 */
export function resolveCurrencyRateEntry(
  currencyRates: CurrencyRatesLike | undefined,
  preferredTicker: string,
): { conversionRate: number; usdConversionRate: number } | undefined {
  if (!currencyRates) {
    return undefined;
  }
  const preferredEntry = currencyRates[preferredTicker];
  const hasValidRates = (entry: CurrencyRateEntryLike | undefined): boolean =>
    Boolean(entry?.conversionRate && entry?.usdConversionRate);

  const rateEntry = hasValidRates(preferredEntry)
    ? preferredEntry
    : Object.values(currencyRates).find(hasValidRates);

  if (
    rateEntry?.conversionRate === null ||
    rateEntry?.conversionRate === undefined ||
    rateEntry.usdConversionRate === null ||
    rateEntry.usdConversionRate === undefined
  ) {
    return undefined;
  }

  return {
    conversionRate: rateEntry.conversionRate,
    usdConversionRate: rateEntry.usdConversionRate,
  };
}

/**
 * USD → user's selected fiat rate, derived as (currency per ETH) ÷ (USD per
 * ETH). Returns `1` implicitly when the selected currency already is USD (the
 * two ETH rates match).
 *
 * @param currencyRates - `CurrencyRateController` `currencyRates`.
 * @returns The rate, or `undefined` when rates are not available.
 */
export function getUsdToFiatConversionRate(
  currencyRates: CurrencyRatesLike | undefined,
): number | undefined {
  const entry = resolveCurrencyRateEntry(currencyRates, ETH_TICKER);
  if (!entry) {
    return undefined;
  }
  return entry.conversionRate / entry.usdConversionRate;
}

/**
 * Creates a converter from USD-denominated balances (Money, Perps) into the
 * user's display currency.
 *
 * @param params - The converter inputs.
 * @param params.userCurrency - The user's display currency.
 * @param params.currencyRates - `CurrencyRateController` `currencyRates`.
 * @returns A converter that returns `undefined` when no rate is available, so
 * callers never show a missing rate as zero.
 */
export function createUsdToUserCurrencyConverter({
  userCurrency,
  currencyRates,
}: {
  userCurrency: string;
  currencyRates: CurrencyRatesLike | undefined;
}): FiatConverter {
  const usdToFiatRate = getUsdToFiatConversionRate(currencyRates);
  return (amount: number): number | undefined => {
    if (!Number.isFinite(amount)) {
      return 0;
    }
    if (userCurrency.toLowerCase() === 'usd') {
      return amount;
    }
    if (usdToFiatRate === undefined) {
      return undefined;
    }
    return amount * usdToFiatRate;
  };
}
