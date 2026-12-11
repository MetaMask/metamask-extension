import { ApprovalType } from '@metamask/controller-utils';
import {
  GasFeeToken,
  TransactionMeta,
  TransactionParams,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  buildNativeEvmBalancePatch,
  getMockConfirmState,
} from '../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../test/data/confirmations/contract-interaction';
import { renderHookWithConfirmContextProvider } from '../../../../../../test/lib/confirmations/render-helpers';
import { useIsGaslessSupported } from '../../gas/useIsGaslessSupported';
import { useTransactionPayHasSourceAmount } from '../../pay/useTransactionPayHasSourceAmount';
import {
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayRequiredTokens,
} from '../../pay/useTransactionPayData';
import { useTransactionPayToken } from '../../pay/useTransactionPayToken';
import { useInsufficientBalanceAlerts } from './useInsufficientBalanceAlerts';

jest.mock('../../../../../store/background-connection', () => ({
  ...jest.requireActual('../../../../../store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));
jest.mock('../../gas/useIsGaslessSupported');
jest.mock('../../pay/useTransactionPayHasSourceAmount');
jest.mock('../../pay/useTransactionPayData');
jest.mock('../../pay/useTransactionPayToken');

const useIsGaslessSupportedMock = jest.mocked(useIsGaslessSupported);
const useTransactionPayHasSourceAmountMock = jest.mocked(
  useTransactionPayHasSourceAmount,
);
const useTransactionPayPrimaryRequiredTokenMock = jest.mocked(
  useTransactionPayPrimaryRequiredToken,
);
const useTransactionPayRequiredTokensMock = jest.mocked(
  useTransactionPayRequiredTokens,
);
const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);

const TRANSACTION_ID_MOCK = '123-456';
const TRANSACTION_ID_MOCK_2 = '456-789';
const ACCOUNT_ADDRESS = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';

const TRANSACTION_MOCK = {
  ...genUnapprovedContractInteractionConfirmation({
    chainId: '0x5',
  }),
  id: TRANSACTION_ID_MOCK,
  txParams: {
    from: ACCOUNT_ADDRESS,
    value: '0x2',
    maxFeePerGas: '0x2',
    gas: '0x3',
  } as TransactionParams,
} as TransactionMeta;

const ALERT = [
  {
    actions: [
      {
        key: 'buy',
        label: 'Buy ETH',
      },
    ],
    field: 'estimatedFee',
    isBlocking: true,
    key: 'insufficientBalance',
    message:
      'You do not have enough ETH in your account to pay for network fees.',
    reason: 'Insufficient funds',
    severity: 'danger',
  },
];

function buildState({
  balance,
  currentConfirmation,
  transaction,
  selectedNetworkClientId,
  chainId,
  remoteFeatureFlags,
  gasSponsorshipOptOutByChainId,
}: {
  balance?: number;
  currentConfirmation?: Partial<TransactionMeta>;
  transaction?: Partial<TransactionMeta>;
  selectedNetworkClientId?: string;
  chainId?: string;
  remoteFeatureFlags?: Record<string, unknown>;
  gasSponsorshipOptOutByChainId?: Record<string, boolean>;
} = {}) {
  let pendingApprovals = {};
  if (currentConfirmation) {
    pendingApprovals = {
      [currentConfirmation.id as string]: {
        id: currentConfirmation.id,
        type: ApprovalType.Transaction,
      },
    };
  }

  const resolvedChainId = chainId ?? '0x5';

  return getMockConfirmState({
    metamask: {
      selectedNetworkClientId: selectedNetworkClientId ?? 'goerli',
      pendingApprovals,
      ...(remoteFeatureFlags ? { remoteFeatureFlags } : {}),
      ...(gasSponsorshipOptOutByChainId
        ? { preferences: { gasSponsorshipOptOutByChainId } }
        : {}),
      ...buildNativeEvmBalancePatch({
        hexChainId: resolvedChainId,
        amountWei: balance ?? 0,
      }),
      transactions: transaction ? [transaction] : [],
    },
  });
}

function runHook(
  stateOptions?: Parameters<typeof buildState>[0],
  args: Parameters<typeof useInsufficientBalanceAlerts>[0] = {},
) {
  const state = buildState(stateOptions);
  const response = renderHookWithConfirmContextProvider(
    () => useInsufficientBalanceAlerts(args),
    state,
  );

  return response.result.current;
}

describe('useInsufficientBalanceAlerts', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: false,
      pending: false,
    });
    useTransactionPayHasSourceAmountMock.mockReturnValue(false);
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
    });
  });

  it('returns no alerts if no confirmation', () => {
    expect(runHook()).toEqual([]);
  });

  it('returns no alerts if transaction is gas fee sponsored and gasless transactions are supported', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: true,
      pending: false,
    });

    const alerts = runHook({
      balance: 7,
      currentConfirmation: {
        ...TRANSACTION_MOCK,
        isGasFeeSponsored: true,
      },
      transaction: {
        ...TRANSACTION_MOCK,
        isGasFeeSponsored: true,
      },
    });

    expect(alerts).toEqual([]);
  });

  it('returns alert if transaction is gas fee sponsored but user opted out of sponsorship on the chain', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: true,
      pending: false,
    });

    const alerts = runHook({
      balance: 7,
      currentConfirmation: {
        ...TRANSACTION_MOCK,
        isGasFeeSponsored: true,
      },
      transaction: {
        ...TRANSACTION_MOCK,
        isGasFeeSponsored: true,
      },
      gasSponsorshipOptOutByChainId: { '0x5': true },
    });

    expect(alerts).toEqual(ALERT);
  });

  it('returns no alerts if transaction is gas fee sponsored and user opted out of sponsorship on another chain', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: true,
      pending: false,
    });

    const alerts = runHook({
      balance: 7,
      currentConfirmation: {
        ...TRANSACTION_MOCK,
        isGasFeeSponsored: true,
      },
      transaction: {
        ...TRANSACTION_MOCK,
        isGasFeeSponsored: true,
      },
      gasSponsorshipOptOutByChainId: { '0x1': true },
    });

    expect(alerts).toEqual([]);
  });

  it('returns no alerts if pay quote is being used', () => {
    useTransactionPayHasSourceAmountMock.mockReturnValue(true);

    const alerts = runHook({
      balance: 7,
      currentConfirmation: TRANSACTION_MOCK,
      transaction: TRANSACTION_MOCK,
    });

    expect(alerts).toEqual([]);
  });

  it('return alert when balance is insufficient and has GasFeeTokens but not selected gas fee token', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    const alerts = runHook({
      balance: 7,
      currentConfirmation: {
        ...TRANSACTION_MOCK,
        gasFeeTokens: [
          {
            tokenAddress: '0xabc',
            symbol: 'ALT',
            decimals: 18,
            amount: '0x1',
            balance: '0x0',
            gas: '0x0',
            maxFeePerGas: '0x0',
            maxPriorityFeePerGas: '0x0',
          } as unknown as GasFeeToken,
        ],
        selectedGasFeeToken: undefined,
      },
      transaction: {
        ...TRANSACTION_MOCK,
      },
    });

    expect(alerts).toEqual(ALERT);
  });

  it('return alert when balance is insufficient, has `selectedGasFeeToken` but empty gasFeeTokens (Tempo)', () => {
    const transactionFromTempoMock = {
      ...genUnapprovedContractInteractionConfirmation({
        chainId: '0x1079',
        excludeNativeTokenForFee: true,
        gasFeeTokens: [],
        selectedGasFeeToken: '0x20c0000000000000000000006a37da5c996874be',
      }),
      id: TRANSACTION_ID_MOCK,
      txParams: {
        from: ACCOUNT_ADDRESS,
        value: '0x2',
        maxFeePerGas: '0x2',
        gas: '0x3',
      } as TransactionParams,
    } as TransactionMeta;
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: true,
      pending: false,
    });
    const alerts = runHook({
      balance: 0,
      currentConfirmation: transactionFromTempoMock,
      transaction: {
        ...transactionFromTempoMock,
      },
    });

    expect(alerts).toEqual([
      {
        actions: [
          {
            key: 'buy',
            label: 'Buy OUSD',
          },
        ],
        field: 'estimatedFee',
        isBlocking: true,
        key: 'insufficientBalance',
        message:
          'You do not have enough OUSD in your account to pay for network fees.',
        reason: 'Insufficient funds',
        severity: 'danger',
      },
    ]);
  });

  it('returns no alerts when pay is active but required token amount is zero', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: { address: '0xabc', chainId: '0x1' } as never,
      setPayToken: jest.fn(),
    });
    useTransactionPayPrimaryRequiredTokenMock.mockReturnValue({
      amountRaw: '0',
    } as never);

    const alerts = runHook({
      balance: 7,
      currentConfirmation: TRANSACTION_MOCK,
      transaction: TRANSACTION_MOCK,
    });

    expect(alerts).toEqual([]);
  });

  it('returns no alerts if no transaction matching confirmation', () => {
    expect(
      runHook({
        balance: 7,
        currentConfirmation: TRANSACTION_MOCK,
        transaction: {
          ...TRANSACTION_MOCK,
          id: TRANSACTION_ID_MOCK_2,
        },
      }),
    ).toEqual([]);
  });

  it('returns no alerts if account has balance equal to gas fee plus value', () => {
    expect(
      runHook({
        balance: 210000000002,
        currentConfirmation: TRANSACTION_MOCK,
        transaction: TRANSACTION_MOCK,
      }),
    ).toEqual([]);
  });

  it('returns alerts for batch transaction if account has balance less than total of the transactions in the batch', () => {
    const BATCH_TRANSACTION_MOCK = {
      ...TRANSACTION_MOCK,
      nestedTransactions: [
        {
          to: '0x1234567890123456789012345678901234567890',
          value: '0x3B9ACA00',
          type: TransactionType.simpleSend,
        },
        {
          to: '0x1234567890123456789012345678901234567891',
          value: '0x1DCD6500',
          type: TransactionType.simpleSend,
        },
      ],
    };
    // Balance of 1500000005 is sufficient for a single send (value=0x2, gas=0x6)
    // but insufficient for the batch total (value + nested values + gas = 1500000008)
    expect(
      runHook({
        balance: 1500000005,
        currentConfirmation: TRANSACTION_MOCK as Partial<TransactionMeta>,
        transaction: TRANSACTION_MOCK as Partial<TransactionMeta>,
      }),
    ).toEqual([]);
    expect(
      runHook({
        balance: 1500000005,
        currentConfirmation: BATCH_TRANSACTION_MOCK as Partial<TransactionMeta>,
        transaction: BATCH_TRANSACTION_MOCK as Partial<TransactionMeta>,
      }),
    ).toEqual(ALERT);
  });

  it('returns no alerts if account has balance greater than gas fee plus value', () => {
    expect(
      runHook({
        balance: 400000000000,
        currentConfirmation: TRANSACTION_MOCK,
        transaction: TRANSACTION_MOCK,
      }),
    ).toEqual([]);
  });

  it('returns no alerts if account has balance less than gas fee plus value but gas fee token is selected', () => {
    const alerts = runHook({
      balance: 7,
      currentConfirmation: TRANSACTION_MOCK,
      transaction: { ...TRANSACTION_MOCK, selectedGasFeeToken: '0x123' },
    });

    expect(alerts).toEqual([]);
  });

  it('returns alert if insufficient balance and selected gas fee token is not in gasFeeTokens', () => {
    const transaction = {
      ...TRANSACTION_MOCK,
      gasFeeTokens: [
        {
          tokenAddress: '0x6b175474e89094c44da98b954eedeac495271d0f',
          symbol: 'DAI',
          decimals: 18,
          amount: '0x10',
          balance: '0x0',
          gas: '0x0',
          maxFeePerGas: '0x0',
          maxPriorityFeePerGas: '0x0',
        } as unknown as GasFeeToken,
      ],
      selectedGasFeeToken: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    } as TransactionMeta;

    const alerts = runHook({
      balance: 7,
      currentConfirmation: transaction,
      transaction,
    });

    expect(alerts).toEqual(ALERT);
  });

  it('returns no alerts if selected gas fee token is not in gasFeeTokens but excludeNativeTokenForFee is set (Tempo)', () => {
    const transaction = {
      ...TRANSACTION_MOCK,
      excludeNativeTokenForFee: true,
      gasFeeTokens: [
        {
          tokenAddress: '0x6b175474e89094c44da98b954eedeac495271d0f',
          symbol: 'DAI',
          decimals: 18,
          amount: '0x10',
          balance: '0x0',
          gas: '0x0',
          maxFeePerGas: '0x0',
          maxPriorityFeePerGas: '0x0',
        } as unknown as GasFeeToken,
      ],
      selectedGasFeeToken: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    } as TransactionMeta;
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: true,
      pending: false,
    });

    const alerts = runHook({
      balance: 7,
      currentConfirmation: transaction,
      transaction,
    });

    expect(alerts).toEqual([]);
  });

  it('returns alerts if insufficient balance and gas fee token selected and ignoreGasFeeToken set', () => {
    const alerts = runHook(
      {
        balance: 7,
        currentConfirmation: TRANSACTION_MOCK,
        transaction: { ...TRANSACTION_MOCK, selectedGasFeeToken: '0x123' },
      },
      {
        ignoreGasFeeToken: true,
      },
    );

    expect(alerts).toEqual(ALERT);
  });

  it('returns alert if account has balance less than gas fee plus value', () => {
    const alerts = runHook({
      balance: 7,
      currentConfirmation: TRANSACTION_MOCK,
      transaction: TRANSACTION_MOCK,
    });

    expect(alerts).toEqual(ALERT);
  });

  it('returns no alerts on Monad when reserve violation is the root cause', () => {
    const monadTransaction = {
      ...TRANSACTION_MOCK,
      chainId: '0x8f',
      isGasFeeSponsored: false,
      simulationData: {
        callTraceErrors: ['reserve balance violation'],
        tokenBalanceChanges: [],
      },
    } as TransactionMeta;

    const alerts = runHook({
      balance: 7,
      currentConfirmation: monadTransaction,
      transaction: monadTransaction,
      chainId: '0x8f',
    });

    // Generic fee alert must not mask the Monad reserve-balance alert.
    expect(alerts).toEqual([]);
  });

  it('returns alert on Monad for an undelegated account when only the proactive reserve check would fail', () => {
    // Undelegated accounts have no `delegationAddress` and may dip below the
    // 10 MON reserve, so the generic fee alert must still be shown.
    const monadTransaction = {
      ...TRANSACTION_MOCK,
      chainId: '0x8f',
      delegationAddress: undefined,
      isGasFeeSponsored: false,
    } as TransactionMeta;
    const alerts = runHook({
      balance: 7,
      currentConfirmation: monadTransaction,
      transaction: monadTransaction,
      chainId: '0x8f',
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toStrictEqual(
      expect.objectContaining({ key: 'insufficientBalance', isBlocking: true }),
    );
  });

  it('returns no alerts on Monad for a delegated account when the proactive reserve check fails', () => {
    const monadTransaction = {
      ...TRANSACTION_MOCK,
      chainId: '0x8f',
      delegationAddress: '0x63c0c19a282a1b52b07dd5a65b58948a07dae32b',
      isGasFeeSponsored: false,
    } as TransactionMeta;
    const alerts = runHook({
      balance: 7,
      currentConfirmation: monadTransaction,
      transaction: monadTransaction,
      chainId: '0x8f',
    });
    expect(alerts).toEqual([]);
  });

  it('returns no alerts for money account deposits even when native balance is insufficient', () => {
    const moneyAccountDeposit = {
      ...TRANSACTION_MOCK,
      nestedTransactions: [{ type: TransactionType.moneyAccountDeposit }],
    } as TransactionMeta;

    const alerts = runHook({
      balance: 7,
      currentConfirmation: moneyAccountDeposit,
      transaction: moneyAccountDeposit,
    });

    expect(alerts).toEqual([]);
  });

  describe('post-quote withdraws', () => {
    const WITHDRAW_TRANSACTION_MOCK = {
      ...TRANSACTION_MOCK,
      type: TransactionType.moneyAccountWithdraw,
    } as Partial<TransactionMeta>;

    const buildPostQuoteFlags = (enabled: boolean) => ({
      /* eslint-disable @typescript-eslint/naming-convention */
      confirmations_pay_post_quote: {
        overrides: { moneyAccountWithdraw: { enabled } },
      },
      /* eslint-enable @typescript-eslint/naming-convention */
    });

    it('returns no alerts when post-quote is enabled for the type', () => {
      const alerts = runHook({
        balance: 7,
        currentConfirmation: WITHDRAW_TRANSACTION_MOCK,
        transaction: WITHDRAW_TRANSACTION_MOCK,
        remoteFeatureFlags: buildPostQuoteFlags(true),
      });

      expect(alerts).toEqual([]);
    });

    it('returns no alerts for a direct money-account withdraw, which is sponsored from the money account', () => {
      const alerts = runHook({
        balance: 7,
        currentConfirmation: WITHDRAW_TRANSACTION_MOCK,
        transaction: WITHDRAW_TRANSACTION_MOCK,
        remoteFeatureFlags: buildPostQuoteFlags(false),
      });

      expect(alerts).toEqual([]);
    });
  });

  it('returns correct alert if selected chain is different from chain in confirmation', () => {
    const alerts = runHook({
      balance: 1,
      currentConfirmation: TRANSACTION_MOCK,
      transaction: { ...TRANSACTION_MOCK, chainId: '0x1' },
      selectedNetworkClientId: 'testNetworkConfigurationId',
      chainId: '0x1',
    });

    expect(alerts).toEqual(ALERT);
  });
});
