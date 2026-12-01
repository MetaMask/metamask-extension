import { useEffect, useMemo, useRef, useState } from 'react';
import {
  isCaipChainId,
  isHexString,
  type Hex,
  type Json,
} from '@metamask/utils';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import type { TransactionPaymentToken } from '@metamask/transaction-pay-controller';
import { TransactionPayStrategy } from '@metamask/transaction-pay-controller';
import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { BigNumber } from 'bignumber.js';
import { useConfirmContext } from '../../context/confirm';
import { hasTransactionType } from '../../../../../shared/lib/transactions.utils';
import { decodePaymentTokenAssetId } from '../../../../../shared/lib/transaction/pay-token';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';
import { useSendTokens } from '../send/useSendTokens';
import { useTransactionPayToken } from './useTransactionPayToken';
import {
  useIsTransactionPayLoading,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayQuoteError,
  useTransactionPayQuotes,
  useTransactionPayTotals,
} from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import {
  CRYPTO_PAY_SOURCE,
  PAYMENT_OVERRIDE_SOURCES,
  usePaySourceAccountMetrics,
} from './usePaySourceAccountMetrics';
import { usePayRecipientAccountMetrics } from './usePayRecipientAccountMetrics';

const NON_CRYPTO_PAY_SOURCES = new Set<string>(
  Object.values(PAYMENT_OVERRIDE_SOURCES),
);
const EMPTY_QUOTE_ERRORS: Json[] = [];

export type UseTransactionPayMetricsOptions = {
  amountInputType?: string;
  isQuoteRequested?: boolean;
};

export function useTransactionPayMetrics({
  amountInputType,
  isQuoteRequested = false,
}: UseTransactionPayMetricsOptions = {}) {
  const { currentConfirmation: transactionMeta } =
    useConfirmContext<TransactionMeta>();
  const { payToken } = useTransactionPayToken();
  const primaryRequiredToken = useTransactionPayPrimaryRequiredToken();
  const [hasLoadedQuote, setHasLoadedQuote] = useState(false);
  const rawQuotes = useTransactionPayQuotes();
  const quotes = useMemo(
    () =>
      rawQuotes?.filter(
        (quote) => quote.strategy !== TransactionPayStrategy.None,
      ),
    [rawQuotes],
  );
  const totals = useTransactionPayTotals();
  const tokens = useTransactionPayAvailableTokens();
  const isQuoteLoading = useIsTransactionPayLoading();
  const quoteError = useTransactionPayQuoteError();
  const highestBalanceChainId = useHighestBalanceCaipChainId();
  const {
    presented: sourcePresented,
    selected: sourceSelected,
    switchCount: sourceSwitchCount,
  } = usePaySourceAccountMetrics(Boolean(payToken));
  const recipientSource = NON_CRYPTO_PAY_SOURCES.has(sourceSelected)
    ? sourceSelected
    : CRYPTO_PAY_SOURCE;
  const recipient = usePayRecipientAccountMetrics(
    recipientSource,
    Boolean(payToken),
  );

  const hasQuotes = Boolean(quotes?.length);
  if (hasQuotes && !hasLoadedQuote) {
    setHasLoadedQuote(true);
  }

  const availableTokens = useMemo(
    () => tokens.filter((t) => !t.disabled),
    [tokens],
  );

  const transactionId = transactionMeta?.id ?? '';
  const { chainId } = transactionMeta ?? {};
  const sendingValue = Number(primaryRequiredToken?.amountHuman ?? '0');

  const [presentedPayToken, setPresentedPayToken] = useState<
    TransactionPaymentToken | undefined
  >();
  if (!presentedPayToken && payToken) {
    setPresentedPayToken(payToken);
  }

  const payTokenAsset = decodePaymentTokenAssetId(payToken);

  const [quoteErrorState, setQuoteErrorState] = useState<{
    errors: Json[];
    transactionId: string;
    wasLoading: boolean;
  }>({ errors: EMPTY_QUOTE_ERRORS, transactionId, wasLoading: false });
  const isSameErrorTx = quoteErrorState.transactionId === transactionId;
  const wasQuoteLoading = isSameErrorTx && quoteErrorState.wasLoading;
  const quoteErrors = isSameErrorTx
    ? quoteErrorState.errors
    : EMPTY_QUOTE_ERRORS;
  if (!isSameErrorTx || wasQuoteLoading !== isQuoteLoading) {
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
    setQuoteErrorState({
      errors: nextErrors,
      transactionId,
      wasLoading: isQuoteLoading,
    });
  }

  const quoteTimingRef = useRef({
    dispatched: false,
    requestedAt: 0,
    transactionId,
  });
  useEffect(() => {
    const t = quoteTimingRef.current;
    if (t.transactionId !== transactionId) {
      t.transactionId = transactionId;
      t.requestedAt = 0;
      t.dispatched = false;
    }
    if (isQuoteRequested && t.requestedAt === 0) {
      t.requestedAt = Date.now();
    }
    if (transactionId && hasQuotes && t.requestedAt > 0 && !t.dispatched) {
      t.dispatched = true;
      upsertTransactionUIMetricsFragment(transactionId, {
        properties: {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          mm_pay_time_to_load_quote_ms: Math.round(Date.now() - t.requestedAt),
        },
      });
    }
  }, [hasQuotes, isQuoteRequested, transactionId]);

  const nativeTokenAddress = getNativeTokenAddress(chainId as Hex);

  const nonGasQuote = quotes?.find(
    (q) => q.request?.targetTokenAddress !== nativeTokenAddress,
  );

  const strategy = quotes?.[0]?.strategy;

  const properties = useMemo(() => {
    const props: Record<string, Json> = {};

    if (payToken) {
      props.mm_pay = true;
      props.mm_pay_token_selected = payToken.symbol;
      props.mm_pay_chain_selected = payTokenAsset?.chainId ?? null;
      props.mm_pay_chain_highest_balance_caip = highestBalanceChainId;
      props.mm_pay_transaction_step_total = (quotes?.length ?? 0) + 1;
      props.mm_pay_transaction_step = props.mm_pay_transaction_step_total;
      props.mm_pay_token_presented = presentedPayToken?.symbol ?? null;
      props.mm_pay_chain_presented =
        decodePaymentTokenAssetId(presentedPayToken)?.chainId ?? null;
      props.mm_pay_payment_token_list_size = availableTokens.length;
      props.mm_pay_quote_loaded = hasQuotes || hasLoadedQuote;
      props.mm_pay_account_type_source_presented = sourcePresented ?? null;
      props.mm_pay_account_type_source_selected = sourceSelected;
      props.mm_pay_source_mm_account_switch_count = sourceSwitchCount;
      props.mm_pay_account_type_recipient_presented =
        recipient.presented ?? null;
      props.mm_pay_account_type_recipient_selected = recipient.selected;
      props.mm_pay_recipient_mm_account_switch_count = recipient.switchCount;

      if (
        hasTransactionType(transactionMeta, [
          TransactionType.perpsDeposit,
          TransactionType.perpsWithdraw,
          TransactionType.musdConversion,
          TransactionType.musdClaim,
        ])
      ) {
        props.simulation_sending_assets_total_value = sendingValue;
      }
    }

    if (nonGasQuote) {
      props.mm_pay_dust_usd = nonGasQuote.dust.usd;
    }

    if (strategy === TransactionPayStrategy.Relay) {
      props.mm_pay_strategy = 'relay';
    }

    if (totals) {
      props.mm_pay_network_fee_usd = new BigNumber(
        totals.fees.sourceNetwork.estimate.usd,
      )
        .plus(totals.fees.targetNetwork.usd)
        .toString(10);

      props.mm_pay_provider_fee_usd = totals.fees.provider.usd;
    }

    if (quoteErrors.length > 0) {
      props.mm_pay_quote_errors = quoteErrors;
    }

    return props;
  }, [
    availableTokens.length,
    nonGasQuote,
    payToken,
    quotes?.length,
    sendingValue,
    strategy,
    totals,
    transactionMeta,
    hasQuotes,
    hasLoadedQuote,
    presentedPayToken,
    sourcePresented,
    sourceSelected,
    sourceSwitchCount,
    highestBalanceChainId,
    payTokenAsset?.chainId,
    quoteErrors,
    recipient.presented,
    recipient.selected,
    recipient.switchCount,
  ]);

  useEffect(() => {
    if (transactionId && Object.keys(properties).length > 0) {
      upsertTransactionUIMetricsFragment(transactionId, { properties });
    }
  }, [transactionId, properties]);
}

function useHighestBalanceCaipChainId(): string | null {
  const tokens = useSendTokens();
  return useMemo(() => {
    const totals: Record<string, number> = {};
    let bestChain: string | undefined;
    let bestBalance = 0;
    for (const { chainId, fiat } of tokens) {
      if (chainId && fiat?.balance) {
        const key = String(chainId);
        totals[key] = (totals[key] ?? 0) + fiat.balance;
        if (totals[key] > bestBalance) {
          bestBalance = totals[key];
          bestChain = key;
        }
      }
    }
    if (!bestChain) {
      return null;
    }
    return !isCaipChainId(bestChain) && isHexString(bestChain)
      ? toEvmCaipChainId(bestChain as Hex)
      : bestChain;
  }, [tokens]);
}
