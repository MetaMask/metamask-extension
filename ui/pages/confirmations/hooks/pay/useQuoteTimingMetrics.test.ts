/* eslint-disable @typescript-eslint/naming-convention */
import { renderHook } from '@testing-library/react';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';
import { useQuoteTimingMetrics } from './useQuoteTimingMetrics';

jest.mock('../../../../store/actions', () => ({
  upsertTransactionUIMetricsFragment: jest.fn(),
}));

describe('useQuoteTimingMetrics', () => {
  it('dispatches mm_pay_time_to_load_quote_ms once per tx and resets', () => {
    const upsert = jest.mocked(upsertTransactionUIMetricsFragment);
    let now = 1000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    const { rerender } = renderHook(useQuoteTimingMetrics, {
      initialProps: {
        hasQuotes: true,
        isQuoteRequested: false,
        transactionId: 'tx-1',
      },
    });
    const s = (hasQuotes: boolean, isQuoteRequested: boolean, id: string) =>
      rerender({ hasQuotes, isQuoteRequested, transactionId: id });
    expect(upsert).not.toHaveBeenCalled();
    s(false, true, 'tx-1');
    now = 1425;
    s(true, true, 'tx-1');
    s(true, true, 'tx-1');
    s(true, true, '');
    now = 2000;
    s(false, true, 'tx-2');
    now = 2300;
    s(true, true, 'tx-2');
    expect(upsert.mock.calls).toStrictEqual([
      ['tx-1', { properties: { mm_pay_time_to_load_quote_ms: 425 } }],
      ['tx-2', { properties: { mm_pay_time_to_load_quote_ms: 300 } }],
    ]);
    spy.mockRestore();
  });
});
