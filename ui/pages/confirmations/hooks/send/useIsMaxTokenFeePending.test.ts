import { renderHook } from '@testing-library/react';
import { TransactionType } from '@metamask/transaction-controller';

import { selectMaxValueModeForTransaction } from '../../../../ducks/send-max-value/send-max-value';
import { MaxTokenFeeState, useConfirmContext } from '../../context/confirm';
import { useIsMaxTokenFeePending } from './useIsMaxTokenFeePending';

jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector: () => unknown) => selector()),
}));

jest.mock('../../../../ducks/send-max-value/send-max-value', () => ({
  selectMaxValueModeForTransaction: jest.fn(),
}));

jest.mock('../../context/confirm', () => ({
  useConfirmContext: jest.fn(),
}));

const TRANSACTION_ID = 'transaction-id';

describe('useIsMaxTokenFeePending', () => {
  const useConfirmContextMock = jest.mocked(useConfirmContext);
  const selectMaxValueModeMock = jest.mocked(selectMaxValueModeForTransaction);

  function run({
    isMaxValueMode = true,
    type = TransactionType.tokenMethodTransfer,
    maxTokenFee,
  }: {
    isMaxValueMode?: boolean;
    type?: TransactionType;
    maxTokenFee?: MaxTokenFeeState;
  } = {}) {
    selectMaxValueModeMock.mockReturnValue(isMaxValueMode);
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: { id: TRANSACTION_ID, type },
      maxTokenFee,
    } as unknown as ReturnType<typeof useConfirmContext>);

    return renderHook(() => useIsMaxTokenFeePending()).result.current;
  }

  it('returns true for a max token transfer that has not settled', () => {
    expect(run()).toBe(true);
  });

  it('returns true while an adjustment is in progress', () => {
    expect(
      run({
        maxTokenFee: {
          transactionId: TRANSACTION_ID,
          adjustment: { data: '0x', simulationKey: '' },
        },
      }),
    ).toBe(true);
  });

  it('returns false once settled', () => {
    expect(
      run({
        maxTokenFee: { transactionId: TRANSACTION_ID, isSettled: true },
      }),
    ).toBe(false);
  });

  it('returns false when not in max mode', () => {
    expect(run({ isMaxValueMode: false })).toBe(false);
  });

  it('returns false for native sends', () => {
    expect(run({ type: TransactionType.simpleSend })).toBe(false);
  });
});
