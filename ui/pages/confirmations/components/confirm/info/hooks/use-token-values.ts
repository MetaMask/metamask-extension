import { TransactionMeta } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';
import { Hex } from '@metamask/byte-utils';
import { calcTokenAmount } from '../../../../../../../shared/lib/transactions-controller-utils';
import useTokenExchangeRate from '../../../../../../components/app/currency-input/hooks/useTokenExchangeRate';
import { getIntlLocale } from '../../../../../../ducks/locale/locale';
import { useFiatFormatter } from '../../../../../../hooks/useFiatFormatter';
import { getUseCurrencyRateCheck } from '../../../../../../selectors';
import { useAssetDetails } from '../../../../hooks/useAssetDetails';
import { formatAmount } from '../../../../../../../shared/lib/format-amount';
import { useTokenTransactionData } from './useTokenTransactionData';

export const useTokenValues = (transactionMeta: TransactionMeta) => {
  const locale = useSelector(getIntlLocale);
  const shouldShowFiat = useSelector(getUseCurrencyRateCheck);
  const parsedTransactionData = useTokenTransactionData();
  const { txParams, txParamsOriginal } = transactionMeta;
  const tokenAddress = txParamsOriginal?.to ?? txParams.to;
  const userAddress = txParamsOriginal?.from ?? txParams.from;
  const transactionData = txParamsOriginal?.data ?? txParams.data;
  const exchangeRate = useTokenExchangeRate(
    tokenAddress,
    transactionMeta.chainId as Hex,
  );
  const fiatFormatter = useFiatFormatter();

  const { decimals } = useAssetDetails(
    tokenAddress,
    userAddress,
    transactionData,
    transactionMeta.chainId,
  );

  const value = parsedTransactionData?.args?._value as BigNumber | undefined;

  const decodedTransferValue =
    decimals !== undefined && value
      ? calcTokenAmount(value, Number(decimals)).toFixed()
      : '0';

  const fiatValue = shouldShowFiat
    ? exchangeRate &&
      decodedTransferValue &&
      exchangeRate.times(decodedTransferValue, 10).toNumber()
    : undefined;

  const isNonZeroSmallValue =
    fiatValue &&
    new BigNumber(String(fiatValue)).greaterThan(new BigNumber(0)) &&
    new BigNumber(String(fiatValue)).lt(new BigNumber(0.01));
  const fiatDisplayValue = isNonZeroSmallValue
    ? `< ${fiatFormatter(0.01, { shorten: true })}`
    : fiatValue && fiatFormatter(fiatValue, { shorten: true });

  const displayTransferValue = formatAmount(
    locale,
    new BigNumber(decodedTransferValue),
  );

  // Fiat value is pending if token data hasn't loaded yet.
  // Note: We don't include !exchangeRate here because exchange rates can be
  // legitimately unavailable (API failed or token not supported), and we don't
  // want to show a skeleton indefinitely. When exchange rate is unavailable,
  // fiatDisplayValue will be undefined and nothing will render.
  const pending = decimals === undefined || !value;

  return {
    decodedTransferValue,
    displayTransferValue,
    fiatDisplayValue,
    fiatValue,
    pending,
    shouldShowFiat,
  };
};
