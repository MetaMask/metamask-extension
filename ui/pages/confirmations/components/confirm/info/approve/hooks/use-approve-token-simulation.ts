import { TransactionMeta } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Hex } from '@metamask/utils';
import { calcTokenAmount } from '../../../../../../../../shared/lib/transactions-controller-utils';
import { getIntlLocale } from '../../../../../../../ducks/locale/locale';
import { formatAmount } from '../../../../../../../../shared/lib/format-amount';
import { TOKEN_VALUE_UNLIMITED_THRESHOLD } from '../../shared/constants';
import { parseApprovalTransactionData } from '../../../../../../../../shared/lib/transaction.utils';
import { useIsNFT } from './use-is-nft';

const MAX_UINT256 = new BigNumber(2).pow(256).minus(1);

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
    const isUnlimited =
      !isNFT &&
      (decimals
        ? isSpendingCapUnlimited(parseInt(decodedSpendingCap, 10))
        : value.gte(MAX_UINT256));
    if (isUnlimited) {
      return { spendingCap: decodedSpendingCap, isUnlimitedSpendingCap: true };
    }
    return {
      spendingCap: `${tokenPrefix}${decodedSpendingCap}`,
      isUnlimitedSpendingCap: false,
    };
  }, [decimals, decodedSpendingCap, isNFT, tokenPrefix, value]);

  return {
    isUnlimitedSpendingCap,
    spendingCap,
    formattedSpendingCap,
    value,
    pending: isNFTPending,
  };
};
