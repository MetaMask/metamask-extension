import { TransactionMeta } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Hex } from '@metamask/byte-utils';
import { calcTokenAmount } from '../../../../../../../../shared/lib/transactions-controller-utils';
import { getIntlLocale } from '../../../../../../../ducks/locale/locale';
import { formatAmount } from '../../../../../../../../shared/lib/format-amount';
import { TOKEN_VALUE_UNLIMITED_THRESHOLD } from '../../shared/constants';
import { parseApprovalTransactionData } from '../../../../../../../../shared/lib/transaction.utils';
import { useIsNFT } from './use-is-nft';

export function isSpendingCapUnlimited(
  value: number | string | BigNumber,
  decimals: number = 0,
) {
  const finalValue = calcTokenAmount(value, decimals);
  return finalValue.gte(TOKEN_VALUE_UNLIMITED_THRESHOLD);
}

export const useApproveTokenSimulation = (
  transactionMeta: TransactionMeta,
  decimals: string | undefined,
) => {
  const locale = useSelector(getIntlLocale);
  const { isNFT: isToNFT, pending: isNFTPending } = useIsNFT(transactionMeta);
  const transactionData = transactionMeta?.txParams?.data as Hex | undefined;

  const { amountOrTokenId: parsedValue, tokenAddress } =
    parseApprovalTransactionData(transactionData ?? '0x') ?? {};

  const isNFT = isToNFT && !tokenAddress;
  const value = useMemo(() => parsedValue ?? new BigNumber(0), [parsedValue]);

  const decodedSpendingCap = calcTokenAmount(
    value,
    Number(decimals ?? '0'),
  ).toFixed();

  const tokenPrefix = isNFT ? '#' : '';

  const formattedSpendingCap = useMemo(() => {
    return isNFT
      ? `${tokenPrefix}${decodedSpendingCap}`
      : formatAmount(locale, new BigNumber(decodedSpendingCap));
  }, [decodedSpendingCap, isNFT, locale, tokenPrefix]);

  const { spendingCap, isUnlimitedSpendingCap } = useMemo(() => {
    if (
      !isNFT &&
      decimals !== undefined &&
      isSpendingCapUnlimited(Number.parseInt(decodedSpendingCap, 10))
    ) {
      return { spendingCap: decodedSpendingCap, isUnlimitedSpendingCap: true };
    }
    return {
      spendingCap: `${tokenPrefix}${decodedSpendingCap}`,
      isUnlimitedSpendingCap: false,
    };
  }, [decimals, decodedSpendingCap, isNFT, tokenPrefix]);

  return {
    isUnlimitedSpendingCap,
    spendingCap,
    formattedSpendingCap,
    value,
    pending: isNFTPending,
  };
};
