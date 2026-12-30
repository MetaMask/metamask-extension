/* eslint-disable @typescript-eslint/naming-convention */
import { GasFeeToken, TransactionMeta } from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import { act } from '@testing-library/react';

import { NATIVE_TOKEN_ADDRESS } from '../../../../shared/constants/transaction';
import { genUnapprovedContractInteractionConfirmation } from '../../../../test/data/confirmations/contract-interaction';
import { getMockConfirmStateForTransaction } from '../../../../test/data/confirmations/helper';
import { renderHookWithConfirmContextProvider } from '../../../../test/lib/confirmations/render-helpers';
import { flushPromises } from '../../../../test/lib/timer-helpers';
import { updateSelectedGasFeeToken } from '../../../store/controller-actions/transaction-controller';
import { forceUpdateMetamaskState } from '../../../store/actions';
import { UPDATE_METAMASK_STATE } from '../../../store/actionConstants';
import { GAS_FEE_TOKEN_MOCK } from '../../../../test/data/confirmations/gas';
import { useAutomaticGasFeeTokenSelect } from './useAutomaticGasFeeTokenSelect';
import { useIsGaslessSupported } from './gas/useIsGaslessSupported';
import { useHasInsufficientBalance } from './useHasInsufficientBalance';
import { useIsMaxTokenFeePending } from './send/useIsMaxTokenFeePending';

jest.mock('../../../store/controller-actions/transaction-controller');
jest.mock('./useHasInsufficientBalance');
jest.mock('../../../../shared/lib/selectors');
jest.mock('./gas/useIsGaslessSupported');
jest.mock('./send/useIsMaxTokenFeePending');

const mockUpdateTransactionEventFragment = jest.fn();
jest.mock('./useTransactionEventFragment', () => ({
  useTransactionEventFragment: () => ({
    updateTransactionEventFragment: mockUpdateTransactionEventFragment,
  }),
}));

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
  forceUpdateMetamaskState: jest.fn(),
}));

function runHook({
  gasFeeTokens,
  selectedGasFeeToken,
  excludeNativeTokenForFee,
}: {
  gasFeeTokens?: GasFeeToken[];
  selectedGasFeeToken?: Hex;
  excludeNativeTokenForFee?: boolean;
} = {}) {
  const state = getMockConfirmStateForTransaction(
    genUnapprovedContractInteractionConfirmation({
      gasFeeTokens: gasFeeTokens ?? [GAS_FEE_TOKEN_MOCK],
      selectedGasFeeToken,
      excludeNativeTokenForFee,
    }),
  );

  const result = renderHookWithConfirmContextProvider(
    useAutomaticGasFeeTokenSelect,
    state,
  );

  return { ...result, state };
}

async function flushAsyncUpdates() {
  await act(async () => {
    await flushPromises();
  });
}

describe('useAutomaticGasFeeTokenSelect', () => {
  const updateSelectedGasFeeTokenMock = jest.mocked(updateSelectedGasFeeToken);
  const forceUpdateMetamaskStateMock = jest.mocked(forceUpdateMetamaskState);
  const useIsGaslessSupportedMock = jest.mocked(useIsGaslessSupported);

  const useHasInsufficientBalanceMock = jest.mocked(useHasInsufficientBalance);
  const useIsMaxTokenFeePendingMock = jest.mocked(useIsMaxTokenFeePending);

  beforeEach(() => {
    jest.resetAllMocks();
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: true,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    });
    updateSelectedGasFeeTokenMock.mockResolvedValue();
    forceUpdateMetamaskStateMock.mockResolvedValue();
    useIsMaxTokenFeePendingMock.mockReturnValue(false);

    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: true,
      pending: false,
    });
  });

  it('selects first gas fee token', async () => {
    const { store } = runHook();

    await flushAsyncUpdates();

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      GAS_FEE_TOKEN_MOCK.tokenAddress,
    );
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledWith(
      {
        properties: {
          gas_insufficient_native_asset: true,
          gas_payment_token_default: true,
          gas_payment_token_default_symbol: GAS_FEE_TOKEN_MOCK.symbol,
        },
      },
      expect.any(String),
    );
  });

  it('does not select a gas fee token while a max token amount is being adjusted', async () => {
    useIsMaxTokenFeePendingMock.mockReturnValue(true);

    runHook();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if gas fee token already selected', async () => {
    runHook({ selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress });

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('selects first gas fee token if gas fee token already selected but doesnt correspond to any gasFeeTokens (only if `excludeNativeTokenForFee` is set)', async () => {
    const { store } = runHook({
      selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      gasFeeTokens: [
        {
          // When a gasFeeToken is available but is not the same as `selectedGasFeeToken`.
          tokenAddress: '0x9876543210000000000000000000000000000000',
        } as unknown as GasFeeToken,
      ],
      excludeNativeTokenForFee: true,
    });

    await flushAsyncUpdates();

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      '0x9876543210000000000000000000000000000000',
    );
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledWith(
      {
        properties: {
          gas_payment_token_default: true,
          gas_payment_token_default_symbol: undefined,
        },
      },
      expect.any(String),
    );
  });

  it('does not select first gas fee token if no gas fee tokens', async () => {
    runHook({ gasFeeTokens: [] });

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('selects first gas fee token on rerender when selection becomes eligible', async () => {
    const { rerender, state, store } = runHook({
      selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
    });

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();

    act(() => {
      store.dispatch({
        type: UPDATE_METAMASK_STATE,
        value: {
          transactions: [
            {
              ...(state.metamask.transactions[0] as unknown as TransactionMeta),
              selectedGasFeeToken: undefined,
            },
          ],
        },
      });
    });

    rerender();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      GAS_FEE_TOKEN_MOCK.tokenAddress,
    );
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledWith(
      {
        properties: {
          gas_insufficient_native_asset: true,
          gas_payment_token_default: true,
          gas_payment_token_default_symbol: GAS_FEE_TOKEN_MOCK.symbol,
        },
      },
      expect.any(String),
    );
  });

  it('does not select first gas fee token if gasless not supported', async () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: false,
      isSmartTransaction: false,
      pending: false,
    });

    runHook();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if sufficient balance', async () => {
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: false,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    });

    runHook();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('selects first gas fee token when insufficient balance appears after first render', async () => {
    let balanceInfo = {
      hasInsufficientBalance: false,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    };
    useHasInsufficientBalanceMock.mockImplementation(() => balanceInfo);

    const { rerender, store } = runHook({
      selectedGasFeeToken: undefined,
    });

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();

    balanceInfo = {
      hasInsufficientBalance: true,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    };

    rerender();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      GAS_FEE_TOKEN_MOCK.tokenAddress,
    );
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledWith(
      {
        properties: {
          gas_insufficient_native_asset: true,
          gas_payment_token_default: true,
          gas_payment_token_default_symbol: GAS_FEE_TOKEN_MOCK.symbol,
        },
      },
      expect.any(String),
    );
  });

  it('does not select first gas fee token until native balance is known', async () => {
    let balanceInfo = {
      hasInsufficientBalance: true,
      isNativeBalanceKnown: false,
      nativeCurrency: 'ETH',
    };
    useHasInsufficientBalanceMock.mockImplementation(() => balanceInfo);

    const { rerender, store } = runHook({
      selectedGasFeeToken: undefined,
    });

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();

    balanceInfo = {
      hasInsufficientBalance: true,
      isNativeBalanceKnown: true,
      nativeCurrency: 'ETH',
    };

    rerender();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      GAS_FEE_TOKEN_MOCK.tokenAddress,
    );
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1);
  });

  it('does not select first gas fee token after firstCheck is set to false', async () => {
    const { rerender, state, store } = runHook();

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    await flushAsyncUpdates();

    // Simulate a rerender with new state that would otherwise trigger selection
    act(() => {
      (
        state.metamask.transactions[0] as unknown as TransactionMeta
      ).selectedGasFeeToken = undefined;
    });

    rerender();

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1); // Only first run
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1); // Only first run
  });

  it('does not select if transactionId is falsy', async () => {
    const state = getMockConfirmStateForTransaction(
      // Remove transactionId
      Object.assign(
        genUnapprovedContractInteractionConfirmation({
          gasFeeTokens: [GAS_FEE_TOKEN_MOCK],
          selectedGasFeeToken: undefined,
        }),
        { id: '' },
      ),
    );

    renderHookWithConfirmContextProvider(useAutomaticGasFeeTokenSelect, state);

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('does not select if gasFeeTokens is falsy', async () => {
    runHook({ gasFeeTokens: [] });

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if 7702 and future native token', async () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: false,
      pending: false,
    });

    runHook({
      gasFeeTokens: [
        {
          ...GAS_FEE_TOKEN_MOCK,
          tokenAddress: NATIVE_TOKEN_ADDRESS,
        },
      ],
    });

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(0);
    expect(mockUpdateTransactionEventFragment).not.toHaveBeenCalled();
  });

  it('selects second gas fee token if 7702 and future native token', async () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: false,
      pending: false,
    });

    const { store } = runHook({
      gasFeeTokens: [
        {
          ...GAS_FEE_TOKEN_MOCK,
          tokenAddress: NATIVE_TOKEN_ADDRESS,
        },
        GAS_FEE_TOKEN_MOCK,
      ],
    });

    if (!store) {
      throw new Error('Expected store to be defined');
    }

    await flushAsyncUpdates();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      GAS_FEE_TOKEN_MOCK.tokenAddress,
    );
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskStateMock).toHaveBeenCalledWith(store.dispatch);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledTimes(1);
    expect(mockUpdateTransactionEventFragment).toHaveBeenCalledWith(
      {
        properties: {
          gas_insufficient_native_asset: true,
          gas_payment_token_default: true,
          gas_payment_token_default_symbol: GAS_FEE_TOKEN_MOCK.symbol,
        },
      },
      expect.any(String),
    );
  });
});
