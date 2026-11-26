import React from 'react';
import { act, renderHook } from '@testing-library/react';
import {
  PaymentOverride,
  type TransactionPaymentToken,
} from '@metamask/transaction-pay-controller';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { useSelector } from 'react-redux';
import { useConfirmContext } from '../../context/confirm';
import { getInternalAccountByAddress } from '../../../../selectors/accounts';
import { selectPaymentOverrideByTransactionId } from '../../../../selectors/transactionPayController';
import { useMoneyAccountWithdrawableFiat } from '../../../../hooks/money/useMoneyAccountWithdrawableFiat';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';
import { useTransactionPayToken } from './useTransactionPayToken';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import { useIsMoneyAccountPerpsNavigation } from './useIsMoneyAccountPerpsNavigation';
import { usePayTokenAccountBalance } from './usePayTokenAccountBalance';
import { usePayWithToken } from './usePayWithToken';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../../context/confirm', () => ({
  useConfirmContext: jest.fn(),
}));
jest.mock('./useTransactionPayToken', () => ({
  useTransactionPayToken: jest.fn(),
}));
jest.mock('./useTransactionPayData', () => ({
  useTransactionPayRequiredTokens: jest.fn(),
}));
jest.mock('./useTransactionPayAvailableTokens', () => ({
  useTransactionPayAvailableTokens: jest.fn(),
}));
jest.mock('./usePayTokenAccountBalance', () => ({
  usePayTokenAccountBalance: jest.fn(),
}));
jest.mock('../../../../selectors/accounts', () => ({
  getInternalAccountByAddress: jest.fn(),
}));
jest.mock('../../../../selectors/transactionPayController', () => ({
  selectPaymentOverrideByTransactionId: jest.fn(),
}));
jest.mock('./useIsMoneyAccountFlagDefault', () => ({
  useIsMoneyAccountFlagDefault: jest.fn(),
}));
jest.mock('./useIsMoneyAccountPerpsNavigation', () => ({
  useIsMoneyAccountPerpsNavigation: jest.fn(),
}));
jest.mock('../../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string) => {
    const messages: Record<string, string> = {
      convert: 'Convert',
      payWith: 'Pay with',
      withdrawTo: 'Withdraw to',
      payWithMoneyAccount: 'Money account',
    };
    return messages[key] ?? key;
  },
}));
jest.mock('../../../../hooks/money/useMoneyAccountWithdrawableFiat', () => ({
  useMoneyAccountWithdrawableFiat: jest.fn(),
}));
jest.mock('../../../../hooks/useFiatFormatter', () => ({
  useFiatFormatter: () => (value: number) => `$${value.toFixed(2)}`,
}));
jest.mock('../../components/modals/pay-with-modal', () => ({
  PayWithModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="pay-with-modal" /> : null,
}));
jest.mock('../../../../store/actions', () => ({
  upsertTransactionUIMetricsFragment: jest.fn(),
}));

const FROM_ADDRESS = '0xabcdef1234567890abcdef1234567890abcdef12';

const PAY_TOKEN_ADDRESS = '0x1111111111111111111111111111111111111111';
const PAY_TOKEN_CHAIN_ID = '0x1';

const PAY_TOKEN: TransactionPaymentToken = {
  assetId: `eip155:1/erc20:${PAY_TOKEN_ADDRESS}`,
  symbol: 'USDC',
  balanceUsd: '25',
  balanceFiat: '$25.00',
  balanceHuman: '25',
  balanceRaw: '25000000',
  decimals: 6,
};

const REQUIRED_TOKEN = {
  address: PAY_TOKEN_ADDRESS,
  chainId: PAY_TOKEN_CHAIN_ID,
  symbol: 'USDC',
  balanceUsd: '25',
};

const ACCOUNT = {
  address: FROM_ADDRESS,
  metadata: { keyring: { type: 'HD Key Tree' } },
};

describe('usePayWithToken', () => {
  const useSelectorMock = jest.mocked(useSelector);
  const useConfirmContextMock = jest.mocked(useConfirmContext);
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );
  const usePayTokenAccountBalanceMock = jest.mocked(usePayTokenAccountBalance);
  const getInternalAccountByAddressMock = jest.mocked(
    getInternalAccountByAddress,
  );
  const selectPaymentOverrideByTransactionIdMock = jest.mocked(
    selectPaymentOverrideByTransactionId,
  );
  const useIsMoneyAccountFlagDefaultMock = jest.mocked(
    useIsMoneyAccountFlagDefault,
  );
  const useIsMoneyAccountPerpsNavigationMock = jest.mocked(
    useIsMoneyAccountPerpsNavigation,
  );
  const useMoneyAccountWithdrawableFiatMock = jest.mocked(
    useMoneyAccountWithdrawableFiat,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        id: 'tx-1',
        type: TransactionType.perpsDeposit,
        txParams: { from: FROM_ADDRESS },
      } as TransactionMeta,
    } as ReturnType<typeof useConfirmContext>);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: PAY_TOKEN,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    useTransactionPayAvailableTokensMock.mockReturnValue([]);
    usePayTokenAccountBalanceMock.mockReturnValue({
      balanceUsd: '25',
      balanceRaw: '25000000',
      isLiveBalance: true,
      isBalanceUsdKnown: true,
    });
    getInternalAccountByAddressMock.mockReturnValue(ACCOUNT as never);
    selectPaymentOverrideByTransactionIdMock.mockReturnValue(undefined);
    useIsMoneyAccountFlagDefaultMock.mockReturnValue(false);
    useIsMoneyAccountPerpsNavigationMock.mockReturnValue(false);
    useMoneyAccountWithdrawableFiatMock.mockReturnValue({
      isLoading: false,
      withdrawableFiatFormatted: '$12.34',
      withdrawableFiatRaw: '12.34',
    });

    useSelectorMock.mockImplementation(
      (selector: (state: unknown) => unknown) => selector({}),
    );
  });

  it('returns the crypto pay token display values by default', () => {
    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.displayToken).toMatchObject({
      address: PAY_TOKEN_ADDRESS,
      chainId: PAY_TOKEN_CHAIN_ID,
      symbol: 'USDC',
    });
    expect(result.current.balanceUsdFormatted).toBe('$25.00');
    expect(result.current.label).toBe('Convert');
    expect(result.current.isMoneyAccountSelected).toBe(false);
  });

  for (const transactionType of [
    TransactionType.moneyAccountDeposit,
    TransactionType.perpsDeposit,
  ]) {
    it(`uses the Convert label for ${transactionType}`, () => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          id: 'tx-1',
          type: transactionType,
          txParams: { from: FROM_ADDRESS },
        } as TransactionMeta,
      } as ReturnType<typeof useConfirmContext>);

      const { result } = renderHook(() => usePayWithToken());

      expect(result.current.label).toBe('Convert');
    });
  }

  for (const transactionType of [
    TransactionType.musdConversion,
    TransactionType.contractInteraction,
  ]) {
    it(`keeps the Pay with label for ${transactionType}`, () => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          id: 'tx-1',
          type: transactionType,
          txParams: { from: FROM_ADDRESS },
        } as TransactionMeta,
      } as ReturnType<typeof useConfirmContext>);

      const { result } = renderHook(() => usePayWithToken());

      expect(result.current.label).toBe('Pay with');
    });
  }

  it('uses the live account balance when the payment token snapshot is stale', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        ...PAY_TOKEN,
        balanceUsd: '0',
      },
      setPayToken: jest.fn(),
      isNative: false,
    });
    usePayTokenAccountBalanceMock.mockReturnValue({
      balanceUsd: '0.10',
      balanceRaw: '100000',
      isLiveBalance: true,
      isBalanceUsdKnown: true,
    });

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.balanceUsdFormatted).toBe('$0.10');
    expect(result.current.displayToken).toMatchObject({
      balanceUsd: '0.10',
    });
  });

  it('returns Money account display values when paymentOverride is MoneyAccount', () => {
    selectPaymentOverrideByTransactionIdMock.mockReturnValue(
      PaymentOverride.MoneyAccount,
    );

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.isMoneyAccountSelected).toBe(true);
    expect(result.current.label).toBe('Pay with');
    expect(result.current.displayToken).toMatchObject({
      address: '',
      symbol: 'Money account',
      balanceUsd: '$12.34',
    });
    expect(result.current.balanceUsdFormatted).toBe('$12.34');
  });

  it('shows the Solana source for a Money Account deposit funded from Solana', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        id: 'tx-1',
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: FROM_ADDRESS },
      } as TransactionMeta,
    } as ReturnType<typeof useConfirmContext>);
    selectPaymentOverrideByTransactionIdMock.mockReturnValue(
      PaymentOverride.MoneyAccount,
    );
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        balanceFiat: '150',
        balanceHuman: '1.5',
        balanceRaw: '1500000000',
        balanceUsd: '150',
        decimals: 9,
        symbol: 'SOL',
      },
      setPayToken: jest.fn(),
      isNative: true,
    });

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.isMoneyAccountSelected).toBe(false);
    expect(result.current.displayToken).toStrictEqual({
      address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
      balanceUsd: '25',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      symbol: 'SOL',
    });
  });

  it('returns Money account display values when the flag default is set and no crypto token is selected', () => {
    useIsMoneyAccountFlagDefaultMock.mockReturnValue(true);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([
      REQUIRED_TOKEN as never,
    ]);

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.isMoneyAccountSelected).toBe(true);
    expect(result.current.label).toBe('Pay with');
    expect(result.current.displayToken).toMatchObject({
      address: '',
      symbol: 'Money account',
    });
  });

  it('keeps the Pay with label for Money Account-navigated perps deposits', () => {
    useIsMoneyAccountPerpsNavigationMock.mockReturnValue(true);

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.label).toBe('Pay with');
  });

  it('keeps a user-selected crypto token when the flag default is set', () => {
    useIsMoneyAccountFlagDefaultMock.mockReturnValue(true);

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.isMoneyAccountSelected).toBe(false);
    expect(result.current.label).toBe('Convert');
    expect(result.current.displayToken).toMatchObject({
      symbol: 'USDC',
    });
  });

  it('uses the withdraw label for perps withdraw', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        id: 'tx-1',
        type: TransactionType.perpsWithdraw,
        txParams: { from: FROM_ADDRESS },
      } as TransactionMeta,
    } as ReturnType<typeof useConfirmContext>);

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.label).toBe('Withdraw to');
    expect(result.current.isPostQuoteWithdraw).toBe(true);
  });

  it('opens the pay with modal when editable', () => {
    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.modal).toBeNull();

    act(() => {
      result.current.openModal();
    });

    expect(result.current.modal).not.toBeNull();
  });

  it('waits for payToken on perps withdraw instead of falling back to required token', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        id: 'tx-1',
        type: TransactionType.perpsWithdraw,
        txParams: { from: FROM_ADDRESS },
      } as TransactionMeta,
    } as ReturnType<typeof useConfirmContext>);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([
      REQUIRED_TOKEN as never,
    ]);

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.displayToken).toBeUndefined();
  });

  it('reports hasAvailableTokens when a selectable funding token exists', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: PAY_TOKEN_ADDRESS,
        chainId: PAY_TOKEN_CHAIN_ID,
        disabled: false,
      },
    ] as never);

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.hasAvailableTokens).toBe(true);
  });

  it('reports no available tokens when the list is empty', () => {
    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.hasAvailableTokens).toBe(false);
  });

  it('formats crypto balance with "$" and en-US separators for moneyAccountDeposit', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        id: 'tx-1',
        type: TransactionType.moneyAccountDeposit,
        txParams: { from: FROM_ADDRESS },
      } as TransactionMeta,
    } as ReturnType<typeof useConfirmContext>);
    usePayTokenAccountBalanceMock.mockReturnValue({
      balanceUsd: '25327.86',
      balanceRaw: '25327860000',
      isLiveBalance: true,
      isBalanceUsdKnown: true,
    });

    const { result } = renderHook(() => usePayWithToken());

    expect(result.current.balanceUsdFormatted).toBe('$25,327.86');
    expect(result.current.label).toBe('Convert');
  });

  it('records mm_pay_token_list_opened when openModal runs with txId', () => {
    const upsert = jest.mocked(upsertTransactionUIMetricsFragment);
    const h1 = renderHook(() => usePayWithToken());
    act(() => h1.result.current.openModal());
    expect(upsert).toHaveBeenCalledWith('tx-1', {
      // eslint-disable-next-line @typescript-eslint/naming-convention
      properties: { mm_pay_token_list_opened: true },
    });
    upsert.mockClear();
    useConfirmContextMock.mockReturnValue({} as never);
    const h2 = renderHook(() => usePayWithToken());
    act(() => h2.result.current.openModal());
    expect(upsert).not.toHaveBeenCalled();
  });
});
