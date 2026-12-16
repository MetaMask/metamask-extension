import { act } from '@testing-library/react';
import mockState from '../../../../../test/data/mock-state.json';
import { renderHookWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '../../../../../shared/constants/perps-events';
import { MetaMetricsEventName } from '../../../../../shared/constants/metametrics';
import { CONFIRM_TRANSACTION_ROUTE } from '../../../../helpers/constants/routes';
import {
  ConfirmationLoader,
  PayWithOption,
} from '../../../../pages/confirmations/hooks/useConfirmationNavigation';
import { createPerpsDepositTransaction } from './createPerpsDepositTransaction';
import { usePerpsDepositConfirmation } from './usePerpsDepositConfirmation';

const mockNavigate = jest.fn();
const mockTrack = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('./createPerpsDepositTransaction', () => ({
  createPerpsDepositTransaction: jest.fn(),
}));

jest.mock('../../../../hooks/perps/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

const mockEnsureArbitrumNetworkExists = jest.fn().mockResolvedValue(undefined);

jest.mock('./usePerpsNetworkManagement', () => ({
  usePerpsNetworkManagement: () => ({
    ensureArbitrumNetworkExists: mockEnsureArbitrumNetworkExists,
  }),
}));

const mockSetLastPerpsDepositEntryPoint = jest.fn();
jest.mock('../../../../store/actions', () => ({
  ...jest.requireActual('../../../../store/actions'),
  setLastPerpsDepositEntryPoint: (...args: unknown[]) =>
    mockSetLastPerpsDepositEntryPoint(...args),
}));

const mockCreatePerpsDepositTransaction =
  createPerpsDepositTransaction as jest.MockedFunction<
    typeof createPerpsDepositTransaction
  >;

describe('usePerpsDepositConfirmation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates transaction and navigates to confirmation by default', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-123',
    });

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation(),
      mockState,
    );

    let triggerResult: Awaited<ReturnType<typeof result.current.trigger>> =
      null;
    await act(async () => {
      triggerResult = await result.current.trigger();
    });

    expect(mockCreatePerpsDepositTransaction).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      {
        pathname: `${CONFIRM_TRANSACTION_ROUTE}/tx-123`,
        search: `loader=${ConfirmationLoader.CustomAmount}`,
      },
      { replace: true },
    );
    expect(triggerResult).toStrictEqual({ transactionId: 'tx-123' });
    // The property is always emitted so a funded deposit is distinguishable
    // from an older client that reported nothing.
    expect(mockTrack).toHaveBeenCalledWith(
      MetaMetricsEventName.PerpsUiInteraction,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.DEPOSIT_FLOW_OPENED,
        [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: true,
      },
    );
  });

  it('ensures the Arbitrum network exists before creating the deposit transaction', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-net',
    });

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation(),
      mockState,
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(mockEnsureArbitrumNetworkExists).toHaveBeenCalledTimes(1);
    // The network must be ensured BEFORE the deposit tx is created, otherwise
    // the controller throws "Invalid chain ID" and the deposit silently fails.
    expect(
      mockEnsureArbitrumNetworkExists.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockCreatePerpsDepositTransaction.mock.invocationCallOrder[0],
    );
  });

  it('includes goBackTo param when triggered from a non-root route', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-return',
    });

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation(),
      mockState,
      '/perps/trade/BTC',
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      {
        pathname: `${CONFIRM_TRANSACTION_ROUTE}/tx-return`,
        search: `loader=${ConfirmationLoader.CustomAmount}&goBackTo=%2Fperps%2Ftrade%2FBTC`,
      },
      { replace: true },
    );
  });

  it('includes goToAfterSubmit alongside goBackTo when provided', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-after-submit',
    });

    const { result } = renderHookWithProvider(
      () =>
        usePerpsDepositConfirmation({
          goToAfterSubmit: '/perps-home?source=hyperliquid_connection_bar',
        }),
      mockState,
      '/perps/trade/BTC',
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      {
        pathname: `${CONFIRM_TRANSACTION_ROUTE}/tx-after-submit`,
        search: `loader=${ConfirmationLoader.CustomAmount}&goBackTo=%2Fperps%2Ftrade%2FBTC&goToAfterSubmit=%2Fperps-home%3Fsource%3Dhyperliquid_connection_bar`,
      },
      { replace: true },
    );
  });

  it('returns transaction id without navigating when navigateOnCreate is false', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-456',
    });

    const { result } = renderHookWithProvider(
      () =>
        usePerpsDepositConfirmation({
          navigateOnCreate: false,
        }),
      mockState,
    );

    let triggerResult: Awaited<ReturnType<typeof result.current.trigger>> =
      null;
    await act(async () => {
      triggerResult = await result.current.trigger();
    });

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(triggerResult).toStrictEqual({ transactionId: 'tx-456' });
  });

  it('invokes onCreated callback with transaction id', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-789',
    });
    const onCreated = jest.fn();

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation({ onCreated }),
      mockState,
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(onCreated).toHaveBeenCalledWith('tx-789');
  });

  it('includes payWithOption in the confirmation URL when provided', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-money',
    });

    const { result } = renderHookWithProvider(
      () =>
        usePerpsDepositConfirmation({
          payWithOption: PayWithOption.MoneyAccount,
        }),
      mockState,
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      {
        pathname: `${CONFIRM_TRANSACTION_ROUTE}/tx-money`,
        search: `loader=${ConfirmationLoader.CustomAmount}&payWithOption=${PayWithOption.MoneyAccount}`,
      },
      { replace: true },
    );
  });

  it('returns null when there is no selected account', async () => {
    const stateWithoutSelectedAccount = {
      ...mockState,
      metamask: {
        ...mockState.metamask,
        internalAccounts: {
          ...mockState.metamask.internalAccounts,
          selectedAccount: '',
        },
      },
    };

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation(),
      stateWithoutSelectedAccount,
    );

    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    let triggerResult: Awaited<ReturnType<typeof result.current.trigger>> =
      null;
    await act(async () => {
      triggerResult = await result.current.trigger();
    });

    expect(mockCreatePerpsDepositTransaction).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(triggerResult).toBeNull();
    consoleErrorSpy.mockRestore();
  });

  it('prevents duplicate trigger while a request is in flight', async () => {
    let resolveCreate: ((value: { transactionId: string }) => void) | undefined;
    mockCreatePerpsDepositTransaction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation(),
      mockState,
    );

    let firstTriggerPromise:
      | Promise<Awaited<ReturnType<typeof result.current.trigger>>>
      | undefined;

    await act(async () => {
      firstTriggerPromise = result.current.trigger();
    });

    let secondTriggerResult: Awaited<
      ReturnType<typeof result.current.trigger>
    > = null;
    await act(async () => {
      secondTriggerResult = await result.current.trigger();
    });

    expect(secondTriggerResult).toBeNull();
    expect(mockCreatePerpsDepositTransaction).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate?.({ transactionId: 'tx-001' });
      await firstTriggerPromise;
    });
  });

  it('sets entry point to null when not provided', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-no-entry',
    });

    const { result } = renderHookWithProvider(
      () => usePerpsDepositConfirmation(),
      mockState,
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(mockSetLastPerpsDepositEntryPoint).toHaveBeenCalledWith(null);
  });

  it('sets entry point when provided', async () => {
    mockCreatePerpsDepositTransaction.mockResolvedValue({
      transactionId: 'tx-with-entry',
    });

    const { result } = renderHookWithProvider(
      () =>
        usePerpsDepositConfirmation({
          entryPoint: 'hyperliquid_deposit_prompt',
        }),
      mockState,
    );

    await act(async () => {
      await result.current.trigger();
    });

    expect(mockSetLastPerpsDepositEntryPoint).toHaveBeenCalledWith(
      'hyperliquid_deposit_prompt',
    );
  });
});
