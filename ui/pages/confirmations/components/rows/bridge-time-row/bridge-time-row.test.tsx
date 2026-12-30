import React from 'react';
import configureMockStore from 'redux-mock-store';
import { TransactionType } from '@metamask/transaction-controller';
import type {
  TransactionPayQuote,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/byte-utils';
import type { Json } from '@metamask/type-utils';
import { getMockPersonalSignConfirmState } from '../../../../../../test/data/confirmations/helper';
import { renderWithProvider } from '../../../../../../test/lib/render-helpers-navigate';
import {
  useIsTransactionPayQuotePending,
  useTransactionPayQuotes,
  useTransactionPayTotals,
} from '../../../hooks/pay/useTransactionPayData';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { enLocale as messages } from '../../../../../../test/lib/i18n-helpers';
import { useConfirmContext } from '../../../context/confirm';
import { ConfirmInfoRowSize } from '../../../../../components/app/confirm/info/row/row';
import { BridgeTimeRow, BridgeTimeRowProps } from './bridge-time-row';

jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../context/confirm');

const mockStore = configureMockStore([]);

function render(props: BridgeTimeRowProps = {}) {
  const state = getMockPersonalSignConfirmState();
  return renderWithProvider(<BridgeTimeRow {...props} />, mockStore(state));
}

describe('BridgeTimeRow', () => {
  const useTransactionPayTotalsMock = jest.mocked(useTransactionPayTotals);
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);
  const useIsTransactionPayQuotePendingMock = jest.mocked(
    useIsTransactionPayQuotePending,
  );
  const useConfirmContextMock = jest.mocked(useConfirmContext);

  beforeEach(() => {
    jest.resetAllMocks();

    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        chainId: '0x1' as Hex,
      },
      isScrollToBottomCompleted: true,
      setIsScrollToBottomCompleted: jest.fn(),
      goBackTo: undefined,
      suppressAutoExit: jest.fn(),
      isAmountPending: false,
      setIsAmountPending: jest.fn(),
      setMaxTokenFeeAdjustment: jest.fn(),
      setMaxTokenFeeSettled: jest.fn(),
    } as ReturnType<typeof useConfirmContext>);

    useIsTransactionPayQuotePendingMock.mockReturnValue(false);

    useTransactionPayQuotesMock.mockReturnValue([
      {} as TransactionPayQuote<Json>,
    ]);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      isNative: undefined,
      setPayToken: jest.fn(),
    });
  });

  it('renders less than 1 min for durations under 30 seconds', () => {
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 29,
    } as TransactionPayTotals);

    const { getByTestId, getByText } = render();
    expect(getByText(messages.estimatedTime.message)).toBeInTheDocument();
    expect(getByTestId('bridge-time-value')).toHaveTextContent('< 1 min');
  });

  it('renders Est. time and Less than 1 min for moneyAccountDeposit transactions', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        chainId: '0x1' as Hex,
        type: TransactionType.batch,
        nestedTransactions: [{ type: TransactionType.moneyAccountDeposit }],
      },
      isScrollToBottomCompleted: true,
      setIsScrollToBottomCompleted: jest.fn(),
      goBackTo: undefined,
      suppressAutoExit: jest.fn(),
      isAmountPending: false,
      setIsAmountPending: jest.fn(),
      setMaxTokenFeeAdjustment: jest.fn(),
      setMaxTokenFeeSettled: jest.fn(),
    } as ReturnType<typeof useConfirmContext>);
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 29,
    } as TransactionPayTotals);

    const { getByTestId, getByText } = render();
    expect(
      getByText(messages.moneyAccountDepositEstTime.message),
    ).toBeInTheDocument();
    expect(getByTestId('bridge-time-value')).toHaveTextContent(
      messages.moneyAccountDepositLessThanOneMinute.message,
    );
  });

  it('renders 1 min for durations between 30 and 60 seconds', () => {
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 45,
    } as TransactionPayTotals);

    const { getByTestId } = render();
    expect(getByTestId('bridge-time-value')).toHaveTextContent('1 min');
  });

  it('renders 2 min for durations over 60 seconds', () => {
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 61,
    } as TransactionPayTotals);

    const { getByTestId } = render();
    expect(getByTestId('bridge-time-value')).toHaveTextContent('2 min');
  });

  it('renders total estimated time if payment token on same chain', () => {
    useTransactionPayTotalsMock.mockReturnValue({
      estimatedDuration: 120,
    } as TransactionPayTotals);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: 'eip155:1/erc20:0x0000000000000000000000000000000000000123',
        symbol: 'TST',
        decimals: 18,
        balanceFiat: '100',
        balanceHuman: '50',
        balanceRaw: '50000000000000000000',
        balanceUsd: '100',
      },
      isNative: false,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);

    const { getByTestId } = render();

    expect(getByTestId('bridge-time-value')).toHaveTextContent('< 10 sec');
  });

  it('renders skeleton with label when loading (Default variant)', () => {
    useIsTransactionPayQuotePendingMock.mockReturnValue(true);

    const { getByTestId, getByText } = render();

    expect(getByTestId('bridge-time-row-skeleton')).toBeInTheDocument();
    expect(getByText(messages.estimatedTime.message)).toBeInTheDocument();
  });

  it('renders full skeleton without label when loading (Small variant)', () => {
    useIsTransactionPayQuotePendingMock.mockReturnValue(true);

    const { getByTestId, queryByText } = render({
      rowVariant: ConfirmInfoRowSize.Small,
    });

    expect(getByTestId('bridge-time-row-skeleton')).toBeInTheDocument();
    expect(queryByText(messages.estimatedTime.message)).not.toBeInTheDocument();
  });
});
