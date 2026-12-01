/* eslint-disable @typescript-eslint/naming-convention */
import { renderHook } from '@testing-library/react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import React from 'react';
import {
  TransactionPayQuote,
  TransactionPayStrategy,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { TransactionType } from '@metamask/transaction-controller';
import type { Json } from '@metamask/utils';
import {
  MetaMetricsEventAccountType,
  MetaMetricsHardwareWalletDeviceType,
} from '../../../../../shared/constants/metametrics';
import { ConfirmContext } from '../../context/confirm';
import { Asset } from '../../types/send';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';
import { useSendTokens } from '../send/useSendTokens';
import { useTransactionPayMetrics } from './useTransactionPayMetrics';
import { useTransactionPayToken } from './useTransactionPayToken';
import {
  useIsTransactionPayLoading,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayQuoteError,
  useTransactionPayQuotes,
  useTransactionPayTotals,
} from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import { usePaySourceAccountMetrics } from './usePaySourceAccountMetrics';
import { usePayRecipientAccountMetrics } from './usePayRecipientAccountMetrics';

jest.mock('../send/useSendTokens');
jest.mock('./useTransactionPayToken');
jest.mock('./useTransactionPayData');
jest.mock('./useTransactionPayAvailableTokens');
jest.mock('./usePaySourceAccountMetrics');
jest.mock('./usePayRecipientAccountMetrics');
jest.mock('../../../../store/actions', () => ({
  upsertTransactionUIMetricsFragment: jest.fn(),
}));

const TRANSACTION_ID_MOCK = 'transaction-id-mock';
const CHAIN_ID_MOCK = '0x1';
const TOKEN_ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';

const PAY_TOKEN_MOCK = {
  assetId: `eip155:1/erc20:${TOKEN_ADDRESS_MOCK}` as const,
  balanceFiat: '100.00',
  balanceHuman: '50',
  balanceRaw: '50000000000000000000',
  balanceUsd: '100.00',
  decimals: 18,
  symbol: 'TST',
};

const NATIVE_TOKEN_ADDRESS = '0x0000000000000000000000000000000000000000';

const QUOTE_MOCK = {
  dust: {
    fiat: '0.6',
    usd: '0.5',
  },
  request: {
    targetTokenAddress: '0xabcdef1234567890abcdef1234567890abcdef12',
  },
  strategy: TransactionPayStrategy.Relay,
} as unknown as TransactionPayQuote<Json>;

const GAS_QUOTE_MOCK = {
  dust: {
    fiat: '0.1',
    usd: '0.1',
  },
  request: {
    targetTokenAddress: NATIVE_TOKEN_ADDRESS,
  },
  strategy: TransactionPayStrategy.Relay,
} as unknown as TransactionPayQuote<Json>;

const TOTALS_MOCK: TransactionPayTotals = {
  estimatedDuration: 60,
  fees: {
    metaMask: { fiat: '0.50', usd: '0.50' },
    provider: { fiat: '0.25', usd: '0.25' },
    sourceNetwork: {
      estimate: { fiat: '0.10', usd: '0.10', human: '0.001', raw: '1000000' },
      max: { fiat: '0.20', usd: '0.20', human: '0.002', raw: '2000000' },
    },
    targetNetwork: { fiat: '0.05', usd: '0.05' },
  },
  sourceAmount: { fiat: '100', usd: '100', human: '50', raw: '50000000' },
  targetAmount: { fiat: '99', usd: '99' },
  total: { fiat: '100.85', usd: '100.85' },
};

const mockStore = configureStore([]);

function createWrapper(type: string = TransactionType.perpsDeposit) {
  const state = {
    metamask: {
      TransactionPayController: {
        transactionData: {},
      },
    },
  };

  const store = mockStore(state);

  const confirmContextValue = {
    currentConfirmation: {
      id: TRANSACTION_ID_MOCK,
      chainId: CHAIN_ID_MOCK,
      type,
      txParams: { from: '0x123' },
    },
    isScrollToBottomCompleted: true,
    setIsScrollToBottomCompleted: jest.fn(),
  };

  return ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <ConfirmContext.Provider value={confirmContextValue as never}>
        {children}
      </ConfirmContext.Provider>
    </Provider>
  );
}

describe('useTransactionPayMetrics', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayPrimaryRequiredTokenMock = jest.mocked(
    useTransactionPayPrimaryRequiredToken,
  );
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);
  const useTransactionPayTotalsMock = jest.mocked(useTransactionPayTotals);
  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useTransactionPayQuoteErrorMock = jest.mocked(
    useTransactionPayQuoteError,
  );
  const useSendTokensMock = jest.mocked(useSendTokens);
  const usePaySourceAccountMetricsMock = jest.mocked(
    usePaySourceAccountMetrics,
  );
  const usePayRecipientAccountMetricsMock = jest.mocked(
    usePayRecipientAccountMetrics,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    usePaySourceAccountMetricsMock.mockReturnValue({
      presented: MetaMetricsEventAccountType.Default,
      selected: MetaMetricsEventAccountType.Default,
      switchCount: 0,
    });
    usePayRecipientAccountMetricsMock.mockReturnValue({
      presented: 'perps',
      selected: 'perps',
      switchCount: 0,
    });

    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue(undefined);
    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useTransactionPayQuoteErrorMock.mockReturnValue(undefined);
    useSendTokensMock.mockReturnValue([]);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
    });

    useTransactionPayQuotesMock.mockReturnValue([]);
    useTransactionPayTotalsMock.mockReturnValue(undefined);

    useTransactionPayAvailableTokensMock.mockReturnValue([
      {},
      {},
      {},
      {},
      {},
    ] as Asset[]);
  });

  it('does not upsert fragment when no pay token is selected', () => {
    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalled();
  });

  it('upserts mm_pay properties via transaction UI metrics fragment when pay token is selected', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_payment_token_list_size: 5,
          mm_pay_token_presented: 'TST',
          mm_pay_chain_presented: CHAIN_ID_MOCK,
        }),
      },
    );
  });

  it('upserts the source account type properties', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    usePaySourceAccountMetricsMock.mockReturnValue({
      presented: MetaMetricsHardwareWalletDeviceType.Ledger,
      selected: MetaMetricsHardwareWalletDeviceType.Ledger,
      switchCount: 2,
    });
    usePayRecipientAccountMetricsMock.mockReturnValue({
      presented: 'perps',
      selected: 'money-account',
      switchCount: 1,
    });

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(usePaySourceAccountMetricsMock).toHaveBeenCalledWith(true);
    expect(usePayRecipientAccountMetricsMock).toHaveBeenCalledWith(
      'crypto',
      true,
    );
    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_account_type_source_presented: 'Ledger',
          mm_pay_account_type_source_selected: 'Ledger',
          mm_pay_source_mm_account_switch_count: 2,
          mm_pay_account_type_recipient_presented: 'perps',
          mm_pay_account_type_recipient_selected: 'money-account',
          mm_pay_recipient_mm_account_switch_count: 1,
        }),
      },
    );
  });

  it('reports a null presented source until it is captured', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    usePaySourceAccountMetricsMock.mockReturnValue({
      presented: undefined,
      selected: 'crypto',
      switchCount: 0,
    });

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_account_type_source_presented: null,
          mm_pay_account_type_source_selected: 'crypto',
        }),
      },
    );
  });

  it('sets mm_pay_quote_loaded to false initially', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_quote_loaded: false,
        }),
      },
    );
  });

  it('sets mm_pay_quote_loaded to true when quotes are available', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_quote_loaded: true,
        }),
      },
    );
  });

  it('updates mm_pay_quote_loaded from false to true when quotes arrive after initial render', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayQuotesMock.mockReturnValue([]);

    const { rerender } = renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenLastCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_quote_loaded: false,
        }),
      },
    );

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);
    rerender();

    expect(upsertTransactionUIMetricsFragment).toHaveBeenLastCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_quote_loaded: true,
        }),
      },
    );
  });

  it('does not set mm_pay_quote_requested (managed by useTransactionCustomAmount)', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    const call = jest.mocked(upsertTransactionUIMetricsFragment).mock.calls[0];
    const { properties } = call[1] as { properties: Record<string, unknown> };

    expect(properties).not.toHaveProperty('mm_pay_quote_requested');
  });

  it('sets mm_pay_token_selected from payToken symbol', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_token_selected: 'TST',
        }),
      },
    );
  });

  it('sets mm_pay_transaction_step_total and mm_pay_transaction_step based on quotes length', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK, GAS_QUOTE_MOCK]);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_transaction_step_total: 3,
          mm_pay_transaction_step: 3,
        }),
      },
    );
  });

  it('sets mm_pay_dust_usd from the non-gas quote', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK, GAS_QUOTE_MOCK]);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_dust_usd: '0.5',
        }),
      },
    );
  });

  it('sets mm_pay_strategy to relay for Relay quotes', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_strategy: 'relay',
        }),
      },
    );
  });

  it('sets mm_pay_network_fee_usd and mm_pay_provider_fee_usd from totals', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);
    useTransactionPayTotalsMock.mockReturnValue(TOTALS_MOCK);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_network_fee_usd: '0.15',
          mm_pay_provider_fee_usd: '0.25',
        }),
      },
    );
  });

  it('sets simulation_sending_assets_total_value for perpsDeposit transactions', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
      amountHuman: '42.5',
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(TransactionType.perpsDeposit),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 42.5,
        }),
      },
    );
  });

  it('sets simulation_sending_assets_total_value for musdConversion transactions', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
      amountHuman: '100',
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(TransactionType.musdConversion),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          simulation_sending_assets_total_value: 100,
        }),
      },
    );
  });

  it('does not set simulation_sending_assets_total_value for non-pay transaction types', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
      amountHuman: '50',
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(TransactionType.contractInteraction),
    });

    const call = jest.mocked(upsertTransactionUIMetricsFragment).mock.calls[0];
    const { properties } = call[1] as { properties: Record<string, unknown> };

    expect(properties).not.toHaveProperty(
      'simulation_sending_assets_total_value',
    );
  });

  it('passes non-crypto source sections directly to usePayRecipientAccountMetrics', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    usePaySourceAccountMetricsMock.mockReturnValue({
      presented: 'money-account',
      selected: 'money-account',
      switchCount: 0,
    });

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(TransactionType.perpsWithdraw),
    });

    expect(usePayRecipientAccountMetricsMock).toHaveBeenCalledWith(
      'money-account',
      true,
    );
  });

  it('sets mm_pay_chain_highest_balance_caip from aggregated token balances', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    useSendTokensMock.mockReturnValue([
      { chainId: '0x1', fiat: { balance: 150 } },
      { chainId: '0x89', fiat: { balance: 120 } },
      { chainId: '0x89', fiat: { balance: 80 } },
    ] as Asset[]);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_chain_highest_balance_caip: 'eip155:137',
        }),
      },
    );
  });

  it('preserves CAIP-2 chain IDs for mm_pay_chain_highest_balance_caip and returns null when empty', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    useSendTokensMock.mockReturnValue([
      { chainId: '0x1', fiat: { balance: 50 } },
      {
        chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        fiat: { balance: 250 },
      },
    ] as Asset[]);

    const { rerender } = renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_chain_highest_balance_caip:
            'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        }),
      },
    );

    jest.mocked(upsertTransactionUIMetricsFragment).mockClear();
    useSendTokensMock.mockReturnValue([]);
    rerender();

    expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
      TRANSACTION_ID_MOCK,
      {
        properties: expect.objectContaining({
          mm_pay_chain_highest_balance_caip: null,
        }),
      },
    );
  });

  it('ignores TransactionPayStrategy.None quotes for quote loaded, step count, strategy, and dust', () => {
    const noopQuote = {
      dust: { fiat: '0', usd: '0' },
      request: {
        targetTokenAddress: '0x1111111111111111111111111111111111111111',
      },
      strategy: TransactionPayStrategy.None,
    } as unknown as TransactionPayQuote<Json>;

    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN_MOCK,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    useTransactionPayQuotesMock.mockReturnValue([noopQuote]);

    renderHook(() => useTransactionPayMetrics(), {
      wrapper: createWrapper(),
    });

    const call = jest.mocked(upsertTransactionUIMetricsFragment).mock.calls[0];
    const { properties } = call[1] as { properties: Record<string, unknown> };

    expect(properties.mm_pay_quote_loaded).toBe(false);
    expect(properties.mm_pay_transaction_step_total).toBe(1);
    expect(properties.mm_pay_transaction_step).toBe(1);
    expect(properties).not.toHaveProperty('mm_pay_strategy');
    expect(properties).not.toHaveProperty('mm_pay_dust_usd');
  });

  describe('mm_pay_time_to_load_quote_ms', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('dispatches mm_pay_time_to_load_quote_ms once when executable quotes arrive after quote request', () => {
      let now = 1000;
      jest.spyOn(Date, 'now').mockImplementation(() => now);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = renderHook(
        ({ isQuoteRequested }: { isQuoteRequested: boolean }) =>
          useTransactionPayMetrics({ isQuoteRequested }),
        {
          initialProps: { isQuoteRequested: false },
          wrapper: createWrapper(),
        },
      );

      rerender({ isQuoteRequested: true });
      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalled();

      now = 1425;
      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);
      rerender({ isQuoteRequested: true });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: {
            mm_pay_time_to_load_quote_ms: 425,
          },
        },
      );

      jest.mocked(upsertTransactionUIMetricsFragment).mockClear();
      now = 2500;
      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK, GAS_QUOTE_MOCK]);
      rerender({ isQuoteRequested: true });

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: expect.objectContaining({
            mm_pay_time_to_load_quote_ms: expect.anything(),
          }),
        },
      );
    });

    it('does not dispatch mm_pay_time_to_load_quote_ms when quote was not requested or only no-op quotes exist', () => {
      const noopQuote = {
        dust: { fiat: '0', usd: '0' },
        request: {
          targetTokenAddress: '0x1111111111111111111111111111111111111111',
        },
        strategy: TransactionPayStrategy.None,
      } as unknown as TransactionPayQuote<Json>;

      useTransactionPayQuotesMock.mockReturnValue([QUOTE_MOCK]);
      renderHook(() => useTransactionPayMetrics({ isQuoteRequested: false }), {
        wrapper: createWrapper(),
      });

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: expect.objectContaining({
            mm_pay_time_to_load_quote_ms: expect.anything(),
          }),
        },
      );

      jest.mocked(upsertTransactionUIMetricsFragment).mockClear();
      useTransactionPayQuotesMock.mockReturnValue([noopQuote]);
      renderHook(() => useTransactionPayMetrics({ isQuoteRequested: true }), {
        wrapper: createWrapper(),
      });

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: expect.objectContaining({
            mm_pay_time_to_load_quote_ms: expect.anything(),
          }),
        },
      );
    });
  });

  describe('mm_pay_quote_errors', () => {
    it('records structured quote errors when loading finishes without quotes and sendingValue > 0', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: PAY_TOKEN_MOCK,
        setPayToken: jest.fn(),
      } as ReturnType<typeof useTransactionPayToken>);
      useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
        amountHuman: '25',
      } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      useTransactionPayQuotesMock.mockReturnValue([]);

      const { rerender } = renderHook(
        ({ amountInputType }: { amountInputType?: string }) =>
          useTransactionPayMetrics({ amountInputType }),
        {
          initialProps: { amountInputType: 'manual' },
          wrapper: createWrapper(),
        },
      );

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: expect.objectContaining({
            mm_pay_quote_errors: expect.anything(),
          }),
        },
      );

      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuoteErrorMock.mockReturnValue({
        detail: ['Required: 25 USDC', 'Current: 10 USDC'],
        message: 'Insufficient balance',
        reason: 'insufficient-source-balance',
      } as ReturnType<typeof useTransactionPayQuoteError>);
      rerender({ amountInputType: 'manual' });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: expect.objectContaining({
            mm_pay_quote_errors: [
              {
                amount: 25,
                amount_input_type: 'manual',
                error_detail: 'Required: 25 USDC | Current: 10 USDC',
                error_message: 'Insufficient balance',
                error_reason: 'insufficient-source-balance',
                pay_token: {
                  address: TOKEN_ADDRESS_MOCK,
                  chainId: CHAIN_ID_MOCK,
                  symbol: 'TST',
                },
              },
            ],
          }),
        },
      );

      // Accumulates a second failed cycle oldest-first.
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      rerender({ amountInputType: '50%' });

      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuoteErrorMock.mockReturnValue(undefined);
      rerender({ amountInputType: '50%' });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenLastCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: expect.objectContaining({
            mm_pay_quote_errors: [
              {
                amount: 25,
                amount_input_type: 'manual',
                error_detail: 'Required: 25 USDC | Current: 10 USDC',
                error_message: 'Insufficient balance',
                error_reason: 'insufficient-source-balance',
                pay_token: {
                  address: TOKEN_ADDRESS_MOCK,
                  chainId: CHAIN_ID_MOCK,
                  symbol: 'TST',
                },
              },
              {
                amount: 25,
                amount_input_type: '50%',
                error_detail: null,
                error_message: 'unknown',
                error_reason: null,
                pay_token: {
                  address: TOKEN_ADDRESS_MOCK,
                  chainId: CHAIN_ID_MOCK,
                  symbol: 'TST',
                },
              },
            ],
          }),
        },
      );
    });

    it('records null pay_token fields when a quote error occurs without a selected pay token', () => {
      useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
        amountHuman: '10',
      } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { rerender } = renderHook(() => useTransactionPayMetrics(), {
        wrapper: createWrapper(),
      });

      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuoteErrorMock.mockReturnValue({
        message: 'No quotes available',
        reason: 'no-quotes',
      } as ReturnType<typeof useTransactionPayQuoteError>);
      rerender();

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        {
          properties: {
            mm_pay_quote_errors: [
              {
                amount: 10,
                amount_input_type: null,
                error_detail: null,
                error_message: 'No quotes available',
                error_reason: 'no-quotes',
                pay_token: {
                  address: null,
                  chainId: null,
                  symbol: null,
                },
              },
            ],
          },
        },
      );
    });

    it('does not record a quote error when sendingValue is 0 or when a no-op quote is returned', () => {
      const noopQuote = {
        dust: { fiat: '0', usd: '0' },
        request: {
          targetTokenAddress: '0x1111111111111111111111111111111111111111',
        },
        strategy: TransactionPayStrategy.None,
      } as unknown as TransactionPayQuote<Json>;

      useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
        amountHuman: '0',
      } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const { rerender } = renderHook(() => useTransactionPayMetrics(), {
        wrapper: createWrapper(),
      });

      useIsTransactionPayLoadingMock.mockReturnValue(false);
      rerender();

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalled();

      useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
        amountHuman: '15',
      } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
      useIsTransactionPayLoadingMock.mockReturnValue(true);
      rerender();

      useIsTransactionPayLoadingMock.mockReturnValue(false);
      useTransactionPayQuotesMock.mockReturnValue([noopQuote]);
      rerender();

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalled();
    });
  });
});
