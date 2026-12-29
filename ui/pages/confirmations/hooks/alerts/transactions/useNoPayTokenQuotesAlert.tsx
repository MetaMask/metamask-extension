import React, { useMemo } from 'react';
import { Alert } from '../../../../../ducks/confirm-alerts/confirm-alerts';
import { Severity } from '../../../../../helpers/constants/design-system';
import { RowAlertKey } from '../../../../../components/app/confirm/info/row/constants';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { isPerpsWithdrawTransaction } from '../../../../../../shared/lib/transactions.utils';
import { NoQuoteAlert } from '../../../components/no-quote-alert';
import { useTransactionPayToken } from '../../pay/useTransactionPayToken';
import { useTransactionMetadataRequestOptional } from '../../transactions/useTransactionMetadataRequest';
import {
  useIsTransactionPayQuotePending,
  useTransactionPayHasExecutableQuote,
  useTransactionPayHasPositiveRequiredAmount,
  useTransactionPayQuoteError,
  useTransactionPayQuotes,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
} from '../../pay/useTransactionPayData';
import { AlertsName } from '../constants';

export function useNoPayTokenQuotesAlert(): Alert[] {
  const t = useI18nContext();
  const transactionMeta = useTransactionMetadataRequestOptional();
  const { payToken } = useTransactionPayToken();
  const quotes = useTransactionPayQuotes();
  const isQuotePending = useIsTransactionPayQuotePending();
  const hasExecutableQuote = useTransactionPayHasExecutableQuote();
  const hasPositiveRequiredAmount =
    useTransactionPayHasPositiveRequiredAmount();
  const sourceAmounts = useTransactionPaySourceAmounts();
  const requiredTokens = useTransactionPayRequiredTokens();
  const quoteError = useTransactionPayQuoteError();

  const isPerpsWithdrawNotReady =
    isPerpsWithdrawTransaction(transactionMeta) &&
    hasPositiveRequiredAmount &&
    !isQuotePending &&
    (!payToken || !hasExecutableQuote);

  const isOptionalOnly =
    Boolean(sourceAmounts?.length) &&
    (sourceAmounts ?? []).every(
      (sourceAmount) =>
        requiredTokens?.find(
          (rt) => rt.address === sourceAmount.targetTokenAddress,
        )?.skipIfBalance,
    );

  const isMissingQuotes =
    Boolean(payToken) &&
    hasPositiveRequiredAmount &&
    !isQuotePending &&
    !quotes?.length &&
    !isOptionalOnly;

  const showAlert =
    isPerpsWithdrawNotReady ||
    // A quote can be returned but fail validation (e.g. insufficient balance,
    // simulation revert). Prices and fees still render, but confirmation is
    // blocked and the structured reason from the pay controller is surfaced.
    Boolean(quoteError) ||
    isMissingQuotes;

  return useMemo(() => {
    if (!showAlert) {
      return [];
    }

    return [
      {
        key: AlertsName.NoPayTokenQuotes,
        field: RowAlertKey.PayWith,
        ...(quoteError
          ? {
              content: <NoQuoteAlert error={quoteError} />,
              message: quoteError.message,
            }
          : { message: t('alertNoPayTokenQuotesMessage') }),
        reason: t('alertNoPayTokenQuotesTitle'),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
  }, [quoteError, showAlert, t]);
}
