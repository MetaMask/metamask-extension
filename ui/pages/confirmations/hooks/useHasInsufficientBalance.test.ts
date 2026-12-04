import {
  TransactionMeta,
  TransactionParams,
  TransactionType,
} from '@metamask/transaction-controller';
import { ApprovalType } from '@metamask/controller-utils';
import { renderHookWithConfirmContextProvider } from '../../../../test/lib/confirmations/render-helpers';
import {
  buildNativeEvmBalancePatch,
  getMockConfirmState,
} from '../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../test/data/confirmations/contract-interaction';
import { useHasInsufficientBalance } from './useHasInsufficientBalance';

jest.mock('../../../store/background-connection', () => ({
  ...jest.requireActual('../../../store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

const TRANSACTION_ID_MOCK = '123-456';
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

function buildState({
  balance,
  currentConfirmation = TRANSACTION_MOCK,
  transaction = TRANSACTION_MOCK,
  selectedNetworkClientId,
  chainId,
  excludeNativeTokenForFee,
  omitNativeBalance,
}: {
  balance?: number;
  currentConfirmation?: Partial<TransactionMeta>;
  transaction?: Partial<TransactionMeta>;
  selectedNetworkClientId?: string;
  chainId?: string;
  excludeNativeTokenForFee?: boolean;
  omitNativeBalance?: boolean;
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
  const nativeBalancePatch = omitNativeBalance
    ? { assetsBalance: {}, assetsInfo: {} }
    : buildNativeEvmBalancePatch({
        hexChainId: resolvedChainId,
        amountWei: balance ?? 0,
      });

  return getMockConfirmState({
    metamask: {
      selectedNetworkClientId: selectedNetworkClientId ?? 'goerli',
      pendingApprovals,
      ...nativeBalancePatch,
      transactions: transaction
        ? [
            {
              ...transaction,
              ...(excludeNativeTokenForFee ? { excludeNativeTokenForFee } : {}),
              ...(chainId ? { chainId } : {}),
            },
          ]
        : [],
    },
  });
}

function runHook(stateOptions?: Parameters<typeof buildState>[0]) {
  const state = buildState(stateOptions);
  const response = renderHookWithConfirmContextProvider(
    () => useHasInsufficientBalance(),
    state,
  );

  return response.result.current;
}

describe('useHasInsufficientBalance', () => {
  it('returns false if balance sufficient for value + fee', () => {
    const result = runHook({ balance: 900000000000 });
    expect(result.hasInsufficientBalance).toBe(false);
    expect(result.isNativeBalanceKnown).toBe(true);
    expect(result.nativeCurrency).toBe('ETH');
  });

  it('returns true if balance insufficient for value + fee', () => {
    const result = runHook({ balance: 0 });
    expect(result.hasInsufficientBalance).toBe(true);
    expect(result.isNativeBalanceKnown).toBe(true);
  });

  it('uses original value when enforced simulations wraps the transaction', () => {
    const transaction = {
      ...TRANSACTION_MOCK,
      containerTypes: ['enforcedSimulations'],
      txParams: {
        ...TRANSACTION_MOCK.txParams,
        value: '0x0',
      },
      txParamsOriginal: {
        ...TRANSACTION_MOCK.txParams,
        value: '0x1f438daa06000',
      },
    } as TransactionMeta;

    const result = runHook({
      balance: 500000000000000,
      currentConfirmation: transaction,
      transaction,
    });

    expect(result.hasInsufficientBalance).toBe(true);
  });

  it('uses submitted gas limit instead of simulation gas for balance check', () => {
    const transaction = {
      ...TRANSACTION_MOCK,
      gasUsed: '0xe429',
      gasLimitNoBuffer: '0xf807',
      txParams: {
        ...TRANSACTION_MOCK.txParams,
        value: '0x0',
        gas: '0x1740a',
        maxFeePerGas: '0x83fdd112',
      },
    } as TransactionMeta;

    const result = runHook({
      balance: 167208508861377,
      currentConfirmation: transaction,
      transaction,
    });

    expect(result.hasInsufficientBalance).toBe(true);
  });

  it('sums nested transaction values correctly', () => {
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
    const result = runHook({
      currentConfirmation: BATCH_TRANSACTION_MOCK as Partial<TransactionMeta>,
      transaction: BATCH_TRANSACTION_MOCK as Partial<TransactionMeta>,
      balance: 0x10,
    });
    expect(result.hasInsufficientBalance).toBe(true);
  });

  it('returns nativeCurrency from evmNetworks if multichain missing', () => {
    const result = runHook();
    expect(result.nativeCurrency).toBe('ETH');
  });

  it('returns whether native balance is missing from state', () => {
    const result = runHook({ omitNativeBalance: true });
    expect(result.hasInsufficientBalance).toBe(true);
    expect(result.isNativeBalanceKnown).toBe(false);
  });

  it('always return true for Tempo if `excludeNativeTokenForFee` is true', () => {
    const result = runHook({
      balance: 0,
      chainId: '0x1079',
      excludeNativeTokenForFee: true,
    });
    expect(result.hasInsufficientBalance).toBe(true);
    expect(result.isNativeBalanceKnown).toBe(true);
    expect(result.nativeCurrency).toBe('OUSD');
  });

  it('always return true for Tempo Testnet if `excludeNativeTokenForFee` is true', () => {
    const result = runHook({
      balance: 0,
      chainId: '0xa5bf',
      excludeNativeTokenForFee: true,
    });
    expect(result.hasInsufficientBalance).toBe(true);
    expect(result.isNativeBalanceKnown).toBe(true);
    expect(result.nativeCurrency).toBe('pathUSD');
  });

  it('always return false for Tempo if `excludeNativeTokenForFee` is unset', () => {
    const result = runHook({
      balance: 0,
      chainId: '0x1079',
    });
    expect(result.hasInsufficientBalance).toBe(false);
    expect(result.isNativeBalanceKnown).toBe(true);
    expect(result.nativeCurrency).toBe('OUSD');
  });

  it('always return false for Tempo Testnet if `excludeNativeTokenForFee` is unset', () => {
    const result = runHook({
      balance: 0,
      chainId: '0xa5bf',
    });
    expect(result.hasInsufficientBalance).toBe(false);
    expect(result.isNativeBalanceKnown).toBe(true);
    expect(result.nativeCurrency).toBe('pathUSD');
  });
});
