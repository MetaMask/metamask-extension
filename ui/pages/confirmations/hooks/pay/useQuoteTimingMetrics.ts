import { useEffect, useRef } from 'react';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';

export type UseQuoteTimingMetricsOptions = {
  hasQuotes: boolean;
  isQuoteRequested: boolean;
  transactionId: string;
};

export function useQuoteTimingMetrics({
  hasQuotes,
  isQuoteRequested,
  transactionId,
}: UseQuoteTimingMetricsOptions): void {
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
}
