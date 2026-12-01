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

  // @ts-expect-error This is missing from the Mocha type definitions
  it.each([
    ['an unsettled max token transfer', {}, true],
    [
      'an adjustment in progress',
      {
        maxTokenFee: {
          transactionId: TRANSACTION_ID,
          adjustment: { data: '0x', simulationKey: '' },
        },
      },
      true,
    ],
    [
      'a settled transfer',
      {
        maxTokenFee: { transactionId: TRANSACTION_ID, isSettled: true },
      },
      false,
    ],
    ['a non-max send', { isMaxValueMode: false }, false],
    ['a native send', { type: TransactionType.simpleSend }, false],
  ])(
    'for %s returns %s',
    (_: string, options: Parameters<typeof run>[0], expected: boolean) => {
      expect(run(options)).toBe(expected);
    },
  );
});
