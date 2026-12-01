import { act, renderHook } from '@testing-library/react';
import {
  GasFeeToken,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Interface } from '@ethersproject/abi';
import type { Hex } from '@metamask/utils';

import {
  forceUpdateMetamaskState,
  updateEditableParams,
} from '../../../../../../store/actions';
import {
  getGasFeeTokens,
  updateSelectedGasFeeToken,
} from '../../../../../../store/controller-actions/transaction-controller';
import {
  MaxTokenFeeAdjustment,
  MaxTokenFeeState,
  useConfirmContext,
} from '../../../../context/confirm';
import { useHasInsufficientBalance } from '../../../../hooks/useHasInsufficientBalance';
import { useIsGaslessSupported } from '../../../../hooks/gas/useIsGaslessSupported';
import { useIsMaxTokenFeePending } from '../../../../hooks/send/useIsMaxTokenFeePending';
import { useMaxTokenFeeRefresher } from './useMaxTokenFeeRefresher';

const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => true),
}));

jest.mock('../../../../../../store/hooks', () => ({
  useDispatch: () => mockDispatch,
}));

jest.mock('../../../../../../selectors', () => ({
  getUseTransactionSimulations: jest.fn(),
}));

jest.mock('../../../../../../store/actions', () => ({
  forceUpdateMetamaskState: jest.fn(),
  updateEditableParams: jest.fn(),
}));

jest.mock('../../../../../../store/controller-actions/transaction-controller');
jest.mock('../../../../context/confirm', () => ({
  useConfirmContext: jest.fn(),
}));
jest.mock('../../../../hooks/useHasInsufficientBalance');
jest.mock('../../../../hooks/gas/useIsGaslessSupported');
jest.mock('../../../../hooks/send/useIsMaxTokenFeePending');

const TRANSACTION_ID = 'max-token-transfer';
const TOKEN_ADDRESS = '0x076146c765189d51be3160a2140cf80bfc73ad68' as Hex;
const RECIPIENT = '0x2e0d7e8c45221fca00d74a3609a0f7097035d09b';
const FROM = '0x2e0d7e8c45221fca00d74a3609a0f7097035d09c' as Hex;
const BALANCE = 1_000_000;
const PROBE_AMOUNT = 100_000;
const FEE = 1_000;
// Balance minus the fee with the 10% buffer.
const REDUCED_AMOUNT = 998_900;

const erc20Interface = new Interface([
  'function transfer(address to, uint256 amount)',
]);

function transferData(amount: number) {
  return erc20Interface.encodeFunctionData('transfer', [
    RECIPIENT,
    amount,
  ]) as Hex;
}

function gasFeeToken(overrides: Partial<GasFeeToken> = {}): GasFeeToken {
  return {
    amount: `0x${FEE.toString(16)}`,
    balance: `0x${BALANCE.toString(16)}`,
    decimals: 6,
    gas: '0x5208',
    maxFeePerGas: '0x1',
    maxPriorityFeePerGas: '0x1',
    rateWei: '0x1',
    recipient: '0x1234',
    symbol: 'USDC',
    tokenAddress: TOKEN_ADDRESS,
    ...overrides,
  } as GasFeeToken;
}

function transaction(
  overrides: Partial<TransactionMeta> & { data?: Hex } = {},
): TransactionMeta {
  const { data = transferData(BALANCE), ...rest } = overrides;

  return {
    id: TRANSACTION_ID,
    chainId: '0x1',
    type: TransactionType.tokenMethodTransfer,
    gasFeeTokens: [],
    txParams: {
      from: FROM,
      to: TOKEN_ADDRESS,
      data,
      value: '0x0',
      gas: '0x5208',
      maxFeePerGas: '0x1',
    },
    ...rest,
  } as TransactionMeta;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useMaxTokenFeeRefresher', () => {
  const useConfirmContextMock = jest.mocked(useConfirmContext);
  const useHasInsufficientBalanceMock = jest.mocked(useHasInsufficientBalance);
  const useIsGaslessSupportedMock = jest.mocked(useIsGaslessSupported);
  const useIsMaxTokenFeePendingMock = jest.mocked(useIsMaxTokenFeePending);
  const getGasFeeTokensMock = jest.mocked(getGasFeeTokens);
  const updateEditableParamsMock = jest.mocked(updateEditableParams);
  const updateSelectedGasFeeTokenMock = jest.mocked(updateSelectedGasFeeToken);
  const forceUpdateMetamaskStateMock = jest.mocked(forceUpdateMetamaskState);
  const setMaxTokenFeeAdjustmentMock = jest.fn();
  const setMaxTokenFeeSettledMock = jest.fn();

  let currentTransaction: TransactionMeta;
  let maxTokenFee: MaxTokenFeeState | undefined;

  function render() {
    return renderHook(() => useMaxTokenFeeRefresher());
  }

  beforeEach(() => {
    jest.clearAllMocks();

    currentTransaction = transaction();
    maxTokenFee = undefined;

    useConfirmContextMock.mockImplementation(
      () =>
        ({
          currentConfirmation: currentTransaction,
          maxTokenFee,
          setMaxTokenFeeAdjustment: setMaxTokenFeeAdjustmentMock,
          setMaxTokenFeeSettled: setMaxTokenFeeSettledMock,
        }) as unknown as ReturnType<typeof useConfirmContext>,
    );

    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: true,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    });

    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: true,
      pending: false,
    });

    useIsMaxTokenFeePendingMock.mockReturnValue(true);
    getGasFeeTokensMock.mockResolvedValue([gasFeeToken()]);
    updateEditableParamsMock.mockReturnValue(
      jest.fn() as unknown as ReturnType<typeof updateEditableParams>,
    );
    updateSelectedGasFeeTokenMock.mockResolvedValue(undefined);
    forceUpdateMetamaskStateMock.mockResolvedValue(undefined);
  });

  it('does nothing when the amount is not pending', async () => {
    useIsMaxTokenFeePendingMock.mockReturnValue(false);

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
  });

  it('waits while the simulation is pending', async () => {
    currentTransaction = transaction({ gasFeeTokens: undefined });

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
  });

  it('waits while gas is not estimated', async () => {
    const { txParams } = transaction();
    currentTransaction = transaction({
      txParams: { ...txParams, gas: undefined },
    });

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
  });

  it('waits while gasless support is pending', async () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: false,
      isSmartTransaction: false,
      pending: true,
    });

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
  });

  it('settles without probing when native balance covers gas', async () => {
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: false,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    });

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
  });

  it('settles without probing when gas is sponsored', async () => {
    currentTransaction = transaction({ isGasFeeSponsored: true });

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
  });

  it('settles without probing when the token is already a fee option', async () => {
    currentTransaction = transaction({ gasFeeTokens: [gasFeeToken()] });

    render();
    await flush();

    expect(getGasFeeTokensMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
  });

  it('reduces the amount by the probed fee plus buffer', async () => {
    render();
    await flush();

    expect(getGasFeeTokensMock).toHaveBeenCalledTimes(1);
    expect(getGasFeeTokensMock).toHaveBeenCalledWith({
      chainId: '0x1',
      data: transferData(PROBE_AMOUNT),
      from: FROM,
      to: TOKEN_ADDRESS,
      value: '0x0',
    });

    expect(setMaxTokenFeeAdjustmentMock).toHaveBeenCalledWith(TRANSACTION_ID, {
      data: transferData(REDUCED_AMOUNT),
      simulationKey: expect.any(String),
    });
    expect(updateEditableParamsMock).toHaveBeenCalledWith(TRANSACTION_ID, {
      data: transferData(REDUCED_AMOUNT),
      updateType: false,
    });
    expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
  });

  it('settles without changing the amount when the probe offers no fee in the token', async () => {
    getGasFeeTokensMock.mockResolvedValue([
      gasFeeToken({
        tokenAddress: '0x0000000000000000000000000000000000000001',
      }),
    ]);

    render();
    await flush();

    expect(updateEditableParamsMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
  });

  it('settles without changing the amount when the probe fails', async () => {
    getGasFeeTokensMock.mockRejectedValue(new Error('Sentinel error'));

    render();
    await flush();

    expect(updateEditableParamsMock).not.toHaveBeenCalled();
    expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
  });

  describe('after the amount is reduced', () => {
    async function reduceAmount() {
      const result = render();
      await flush();

      const adjustment = setMaxTokenFeeAdjustmentMock.mock
        .calls[0][1] as MaxTokenFeeAdjustment;

      maxTokenFee = { transactionId: TRANSACTION_ID, adjustment };
      setMaxTokenFeeSettledMock.mockClear();

      return result;
    }

    it('waits until the reduced amount reaches the transaction', async () => {
      const { rerender } = await reduceAmount();

      rerender();
      await flush();

      expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
    });

    it('waits until the reduced amount is resimulated', async () => {
      const { rerender } = await reduceAmount();

      currentTransaction = transaction({ data: transferData(REDUCED_AMOUNT) });
      rerender();
      await flush();

      expect(updateSelectedGasFeeTokenMock).not.toHaveBeenCalled();
      expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();
    });

    it('selects the token as gas fee token, then settles once selected', async () => {
      const { rerender } = await reduceAmount();

      currentTransaction = transaction({
        data: transferData(REDUCED_AMOUNT),
        gasFeeTokens: [gasFeeToken()],
      });
      rerender();
      await flush();

      expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
      expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
        TRANSACTION_ID,
        TOKEN_ADDRESS,
      );
      expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(mockDispatch);
      expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();

      currentTransaction = transaction({
        data: transferData(REDUCED_AMOUNT),
        gasFeeTokens: [gasFeeToken()],
        selectedGasFeeToken: TOKEN_ADDRESS,
      });
      rerender();
      await flush();

      expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
      expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
    });

    it('settles when the resimulation does not offer the token', async () => {
      const { rerender } = await reduceAmount();

      currentTransaction = transaction({
        data: transferData(REDUCED_AMOUNT),
        gasFeeTokens: [
          gasFeeToken({
            tokenAddress: '0x0000000000000000000000000000000000000001',
          }),
        ],
      });
      rerender();
      await flush();

      expect(updateSelectedGasFeeTokenMock).not.toHaveBeenCalled();
      expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
    });

    it('settles when the resimulation fails', async () => {
      const { rerender } = await reduceAmount();

      currentTransaction = transaction({
        data: transferData(REDUCED_AMOUNT),
        simulationFails: { reason: 'reverted', debug: {} },
      });
      rerender();
      await flush();

      expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
    });
  });

  it('settles after the timeout if the adjustment never finishes', () => {
    jest.useFakeTimers();

    try {
      currentTransaction = transaction({ gasFeeTokens: undefined });
      render();

      act(() => {
        jest.advanceTimersByTime(14_999);
      });
      expect(setMaxTokenFeeSettledMock).not.toHaveBeenCalled();

      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(setMaxTokenFeeSettledMock).toHaveBeenCalledWith(TRANSACTION_ID);
    } finally {
      jest.useRealTimers();
    }
  });
});
