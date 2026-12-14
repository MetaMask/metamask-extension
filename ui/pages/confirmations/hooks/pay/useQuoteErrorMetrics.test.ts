/* eslint-disable @typescript-eslint/naming-convention */
import { renderHook } from '@testing-library/react';
import type { TransactionPaymentToken } from '@metamask/transaction-pay-controller';
import { useQuoteErrorMetrics } from './useQuoteErrorMetrics';

type Opts = Parameters<typeof useQuoteErrorMetrics>[0];
const ADDR = '0x1111111111111111111111111111111111111111';
const base: Opts = {
  amountInputType: 'prefilled_50',
  isQuoteLoading: false,
  payToken: {
    assetId: `eip155:1/erc20:${ADDR}`,
    symbol: 'TST',
  } as unknown as TransactionPaymentToken,
  quoteError: undefined,
  rawQuotes: undefined,
  sendingValue: 25,
  transactionId: 'tx-1',
};

describe('useQuoteErrorMetrics', () => {
  it('accumulates errors on failed loads and resets per tx', () => {
    const { result, rerender } = renderHook(useQuoteErrorMetrics, {
      initialProps: { ...base, sendingValue: 0 },
    });
    const fail = (extra: Partial<Opts> = {}) => {
      rerender({ ...base, ...extra, isQuoteLoading: true });
      rerender({ ...base, ...extra, isQuoteLoading: false });
    };
    fail({ sendingValue: 0 });
    fail({ rawQuotes: [{}] });
    expect(result.current).toStrictEqual([]);
    fail({
      quoteError: {
        detail: ['a', 'b'],
        message: 'err',
        reason: 'insufficient-source-balance',
      },
    });
    fail({ amountInputType: undefined, payToken: undefined });
    expect(result.current).toStrictEqual([
      {
        amount: 25,
        amount_input_type: 'prefilled_50',
        error_detail: 'a | b',
        error_message: 'err',
        error_reason: 'insufficient-source-balance',
        pay_token: { address: ADDR, chainId: '0x1', symbol: 'TST' },
      },
      {
        amount: 25,
        amount_input_type: null,
        error_detail: null,
        error_message: 'unknown',
        error_reason: null,
        pay_token: { address: null, chainId: null, symbol: null },
      },
    ]);
    rerender({ ...base, transactionId: 'tx-2' });
    expect(result.current).toStrictEqual([]);
  });
});
