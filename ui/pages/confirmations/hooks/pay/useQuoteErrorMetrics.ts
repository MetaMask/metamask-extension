import { useState } from 'react';
import type {
  QuoteErrorInfo,
  TransactionPaymentToken,
} from '@metamask/transaction-pay-controller';
import type { Json } from '@metamask/type-utils';
import { decodePaymentTokenAssetId } from '../../../../../shared/lib/transaction/pay-token';

const EMPTY_QUOTE_ERRORS: Json[] = [];

export type UseQuoteErrorMetricsOptions = {
  amountInputType?: string;
  isQuoteLoading: boolean;
  payToken: TransactionPaymentToken | undefined;
  quoteError: QuoteErrorInfo | undefined;
  rawQuotes: readonly unknown[] | undefined;
  sendingValue: number;
  transactionId: string;
};

export function useQuoteErrorMetrics({
  amountInputType,
  isQuoteLoading,
  payToken,
  quoteError,
  rawQuotes,
  sendingValue,
  transactionId,
}: UseQuoteErrorMetricsOptions): Json[] {
  const [state, setState] = useState<{
    errors: Json[];
    transactionId: string;
    wasLoading: boolean;
  }>({ errors: EMPTY_QUOTE_ERRORS, transactionId, wasLoading: false });
  const isSameErrorTx = state.transactionId === transactionId;
  const wasQuoteLoading = isSameErrorTx && state.wasLoading;
  const quoteErrors = isSameErrorTx ? state.errors : EMPTY_QUOTE_ERRORS;

  if (!isSameErrorTx || wasQuoteLoading !== isQuoteLoading) {
    const payTokenAsset = decodePaymentTokenAssetId(payToken);
    /* eslint-disable @typescript-eslint/naming-convention */
    const nextErrors =
      wasQuoteLoading &&
      !isQuoteLoading &&
      !rawQuotes?.length &&
      sendingValue > 0
        ? [
            ...quoteErrors,
            {
              amount: sendingValue,
              amount_input_type: amountInputType ?? null,
              error_detail: quoteError?.detail?.join(' | ') ?? null,
              error_message: quoteError?.message ?? 'unknown',
              error_reason: quoteError?.reason ?? null,
              pay_token: {
                address: payTokenAsset?.address ?? null,
                chainId: payTokenAsset?.chainId ?? null,
                symbol: payToken?.symbol ?? null,
              },
            },
          ]
        : quoteErrors;
    /* eslint-enable @typescript-eslint/naming-convention */
    setState({ errors: nextErrors, transactionId, wasLoading: isQuoteLoading });
  }
  return quoteErrors;
}
