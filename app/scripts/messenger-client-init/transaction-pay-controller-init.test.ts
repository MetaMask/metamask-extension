import {
  TransactionPayController,
  TransactionPayControllerMessenger,
} from '@metamask/transaction-pay-controller';
import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { MOCK_ACCOUNT_EOA } from '../../../test/data/mock-accounts';
import { getRootMessenger } from '../lib/messenger';
import {
  getMaxSourceBalance,
  resetMaxSourceBalancesForTests,
} from '../lib/money/pay/max-source-balance';
import { createMoneyAccountDepositTransaction } from '../lib/money/pay/create-deposit-transaction';
import { createMoneyAccountWithdrawTransaction } from '../lib/money/pay/create-withdraw-transaction';
import {
  getMoneyAccountAmountData,
  updateMoneyAccountDepositAmount,
} from '../lib/money/pay/update-deposit-amount';
import { getPaymentOverrideData } from '../lib/money/pay/payment-override-callback';
import {
  syncMoneyAccountWithdrawTransfer,
  updateMoneyAccountWithdrawAmount,
} from '../lib/money/pay/update-withdraw-amount';
import {
  createPlusSubscription,
  PREMIUM_VAULT_CONFIG_MOCK,
  VAULT_CONFIG_MOCK,
  type PremiumCandidateMockOptions,
} from '../lib/money/pay/test-mocks';
import { getDelegationTransaction } from '../lib/transaction/delegation';
import { MessengerClientInitRequest } from './types';
import { buildControllerInitRequestMock } from './test/utils';
import {
  getTransactionPayControllerMessenger,
  getTransactionPayControllerInitMessenger,
  TransactionPayControllerInitMessenger,
} from './messengers';
import { TransactionPayControllerInit } from './transaction-pay-controller-init';

jest.mock('@metamask/transaction-pay-controller');
jest.mock('../lib/transaction/delegation', () => ({
  getDelegationTransaction: jest.fn(),
}));
jest.mock('../lib/money/pay/create-deposit-transaction', () => ({
  createMoneyAccountDepositTransaction: jest.fn(),
}));
jest.mock('../lib/money/pay/create-withdraw-transaction', () => ({
  createMoneyAccountWithdrawTransaction: jest.fn(),
}));
jest.mock('../lib/money/pay/update-deposit-amount', () => ({
  getMoneyAccountAmountData: jest.fn(),
  updateMoneyAccountDepositAmount: jest.fn(),
}));
jest.mock('../lib/money/pay/payment-override-callback', () => ({
  getPaymentOverrideData: jest.fn(),
}));
jest.mock('../lib/money/pay/update-withdraw-amount', () => ({
  syncMoneyAccountWithdrawTransfer: jest.fn(),
  updateMoneyAccountWithdrawAmount: jest.fn(),
}));
const createDepositTransactionMock = jest.mocked(
  createMoneyAccountDepositTransaction,
);
const createWithdrawTransactionMock = jest.mocked(
  createMoneyAccountWithdrawTransaction,
);
const updateDepositAmountMock = jest.mocked(updateMoneyAccountDepositAmount);
const updateWithdrawAmountMock = jest.mocked(updateMoneyAccountWithdrawAmount);
const syncWithdrawTransferMock = jest.mocked(syncMoneyAccountWithdrawTransfer);
const getMoneyAccountAmountDataMock = jest.mocked(getMoneyAccountAmountData);
const getPaymentOverrideDataMock = jest.mocked(getPaymentOverrideData);

const EVM_ASSET_ID_MOCK =
  'eip155:1/erc20:0x1234567890abcdef1234567890abcdef12345678';
const ACCOUNT_OVERRIDE_MOCK = MOCK_ACCOUNT_EOA.id;
const ACCOUNT_OVERRIDE_ADDRESS_MOCK = MOCK_ACCOUNT_EOA.address;
const ACCOUNTS_MOCK = {
  [MOCK_ACCOUNT_EOA.id]: MOCK_ACCOUNT_EOA,
};

const PREMIUM_CANDIDATE_OPTIONS = {
  remoteFeatureFlags: {
    moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
    moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
  },
  subscriptions: [createPlusSubscription(SUBSCRIPTION_STATUSES.active)],
};

function getInitRequestMock(
  transactions: TransactionMeta[] = [],
  options: PremiumCandidateMockOptions = {},
): jest.Mocked<
  MessengerClientInitRequest<
    TransactionPayControllerMessenger,
    TransactionPayControllerInitMessenger
  >
> {
  const baseMessenger = getRootMessenger<never, never>();
  const initMessenger = getTransactionPayControllerInitMessenger(baseMessenger);
  jest.spyOn(initMessenger, 'call').mockImplementation(((action: string) => {
    if (action === 'AccountsController:getState') {
      return { internalAccounts: { accounts: ACCOUNTS_MOCK } };
    }
    if (action === 'RemoteFeatureFlagController:getState') {
      return { remoteFeatureFlags: options.remoteFeatureFlags ?? {} };
    }
    if (action === 'SubscriptionController:getState') {
      return { subscriptions: options.subscriptions ?? [] };
    }
    return { transactions };
  }) as never);

  const requestMock = {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getTransactionPayControllerMessenger(baseMessenger),
    initMessenger,
  };

  return requestMock;
}

describe('TransactionPayControllerInit', () => {
  it('initializes the controller', () => {
    const { messengerClient } =
      TransactionPayControllerInit(getInitRequestMock());
    expect(messengerClient).toBeInstanceOf(TransactionPayController);
  });

  it('passes the proper arguments to the controller', () => {
    TransactionPayControllerInit(getInitRequestMock());

    const controllerMock = jest.mocked(TransactionPayController);
    expect(controllerMock).toHaveBeenCalledWith({
      clientId: 'extension',
      getAmountData: expect.any(Function),
      getBalance: expect.any(Function),
      getDelegationTransaction: expect.any(Function),
      getPaymentOverrideData: expect.any(Function),
      getStrategy: expect.any(Function),
      messenger: expect.any(Object),
      state: undefined,
    });
  });

  it('forwards isSubsidized to getDelegationTransaction', async () => {
    TransactionPayControllerInit(getInitRequestMock());

    const controllerMock = jest.mocked(TransactionPayController);
    const lastCall =
      controllerMock.mock.calls[controllerMock.mock.calls.length - 1][0];
    const getDelegationTransactionCallback =
      lastCall.getDelegationTransaction as (request: {
        transaction: { id: string };
        isSubsidized?: boolean;
      }) => Promise<unknown>;

    const transaction = { id: 'tx-1' };
    await getDelegationTransactionCallback({
      transaction,
      isSubsidized: true,
    });

    expect(jest.mocked(getDelegationTransaction)).toHaveBeenCalledWith(
      expect.objectContaining({ isSubsidized: true }),
      transaction,
    );
  });

  describe('api.setTransactionPayPostQuote', () => {
    function initApi() {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, setTransactionConfigMock };
    }

    it('flips `isPostQuote` and `isHyperliquidSource` when isHyperliquidSource is set', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayPostQuote('tx-1', { isHyperliquidSource: true });

      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        'tx-1',
        expect.any(Function),
      );

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        isPostQuote?: boolean;
        isHyperliquidSource?: boolean;
      } = {};
      updater(config as never);

      expect(config).toEqual({ isPostQuote: true, isHyperliquidSource: true });
    });

    it('only sets `isPostQuote` when no options are provided', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayPostQuote('tx-2');

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        isPostQuote?: boolean;
        isHyperliquidSource?: boolean;
      } = {};
      updater(config as never);

      expect(config).toEqual({ isPostQuote: true });
    });

    it('does not set `isHyperliquidSource` when explicitly false', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayPostQuote('tx-3', { isHyperliquidSource: false });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        isPostQuote?: boolean;
        isHyperliquidSource?: boolean;
      } = {};
      updater(config as never);

      expect(config).toEqual({ isPostQuote: true });
    });
  });

  describe('api.setTransactionPayIsMaxAmount', () => {
    const maxSourceBalanceKey = {
      transactionId: 'tx-max',
      accountAddress: '0xaccount1',
      chainId: '0x1',
      tokenAddress: '0xtoken1',
    };

    afterEach(resetMaxSourceBalancesForTests);

    function initApi(
      transactions: TransactionMeta[] = [],
      options?: PremiumCandidateMockOptions,
    ) {
      const { api, messengerClient } = TransactionPayControllerInit(
        getInitRequestMock(transactions, options),
      );
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, setTransactionConfigMock };
    }

    it('sets isMaxAmount without touching atomic by default', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayIsMaxAmount('tx-1', true);

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {};
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: true });
    });

    it('sets isMaxAmount and non-atomic for money-account deposits', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayIsMaxAmount('tx-1', true, {
        isMoneyAccountDeposit: true,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {};
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: true, atomic: false });
    });

    it('leaves atomic unset for a deposit max that atomic max allows', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayIsMaxAmount('tx-1', true, {
        isAtomicMaxAllowed: true,
        isMoneyAccountDeposit: true,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {};
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: true, atomic: undefined });
    });

    it('restores the default atomic mode when clearing max on a money-account deposit', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayIsMaxAmount('tx-1', false, {
        isMoneyAccountDeposit: true,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {
        atomic: false,
      };
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: false, atomic: undefined });
    });

    it('keeps non-atomic mode when clearing max on a premium-candidate deposit', () => {
      const { api, setTransactionConfigMock } = initApi(
        [
          {
            id: 'tx-1',
            chainId: VAULT_CONFIG_MOCK.chainId,
            type: TransactionType.moneyAccountDeposit,
          } as TransactionMeta,
        ],
        PREMIUM_CANDIDATE_OPTIONS,
      );

      api.setTransactionPayIsMaxAmount('tx-1', false, {
        isMoneyAccountDeposit: true,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {};
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: false, atomic: false });
    });

    it('keeps atomic-max rules when arming max on a premium-candidate deposit', () => {
      const { api, setTransactionConfigMock } = initApi(
        [
          {
            id: 'tx-1',
            chainId: VAULT_CONFIG_MOCK.chainId,
            type: TransactionType.moneyAccountDeposit,
          } as TransactionMeta,
        ],
        PREMIUM_CANDIDATE_OPTIONS,
      );

      api.setTransactionPayIsMaxAmount('tx-1', true, {
        isAtomicMaxAllowed: true,
        isMoneyAccountDeposit: true,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {
        atomic: false,
      };
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: true, atomic: undefined });
    });

    it('records the source balance so getBalance can supply it for deposit max', () => {
      const { api } = initApi();

      api.setTransactionPayIsMaxAmount('tx-max', true, {
        isMoneyAccountDeposit: true,
        sourceAccountAddress: maxSourceBalanceKey.accountAddress,
        sourceBalanceRaw: '5879662',
        sourceChainId: maxSourceBalanceKey.chainId,
        sourceTokenAddress: maxSourceBalanceKey.tokenAddress,
      });

      expect(getMaxSourceBalance(maxSourceBalanceKey)).toBe('5879662');
    });

    it('drops the recorded source balance when max is cleared', () => {
      const { api } = initApi();

      api.setTransactionPayIsMaxAmount('tx-max', true, {
        isMoneyAccountDeposit: true,
        sourceAccountAddress: maxSourceBalanceKey.accountAddress,
        sourceBalanceRaw: '5879662',
        sourceChainId: maxSourceBalanceKey.chainId,
        sourceTokenAddress: maxSourceBalanceKey.tokenAddress,
      });
      api.setTransactionPayIsMaxAmount('tx-max', false, {
        isMoneyAccountDeposit: true,
      });

      expect(getMaxSourceBalance(maxSourceBalanceKey)).toBeUndefined();
    });

    it('does not record a source balance for other flows', () => {
      const { api } = initApi();

      api.setTransactionPayIsMaxAmount('tx-max', true, {
        sourceAccountAddress: maxSourceBalanceKey.accountAddress,
        sourceBalanceRaw: '5879662',
        sourceChainId: maxSourceBalanceKey.chainId,
        sourceTokenAddress: maxSourceBalanceKey.tokenAddress,
      });

      expect(getMaxSourceBalance(maxSourceBalanceKey)).toBeUndefined();
    });
  });

  describe('api.setTransactionPayAtomic', () => {
    function initApi() {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, setTransactionConfigMock };
    }

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      // Each case starts from the opposite hint so the refresh has to flip it.
      { allowed: true, initialAtomic: false, atomic: undefined },
      { allowed: false, initialAtomic: undefined, atomic: false },
    ])(
      'refreshes an armed max hint of $allowed to atomic $atomic',
      ({
        allowed,
        initialAtomic,
        atomic,
      }: {
        allowed: boolean;
        initialAtomic?: boolean;
        atomic?: boolean;
      }) => {
        const { api, setTransactionConfigMock } = initApi();

        api.setTransactionPayAtomic('tx-1', allowed);

        const updater = setTransactionConfigMock.mock.calls[0][1];
        const config: { isMaxAmount?: boolean; atomic?: boolean } = {
          isMaxAmount: true,
          atomic: initialAtomic,
        };
        updater(config as never);

        expect(config).toEqual({ isMaxAmount: true, atomic });
      },
    );

    it('leaves atomic alone when max is not armed', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayAtomic('tx-1', true);

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { isMaxAmount?: boolean; atomic?: boolean } = {
        isMaxAmount: false,
        atomic: false,
      };
      updater(config as never);

      expect(config).toEqual({ isMaxAmount: false, atomic: false });
    });
  });

  describe('api.setTransactionPayAccountOverride', () => {
    const ACCOUNT_OVERRIDE = ACCOUNT_OVERRIDE_MOCK;
    const WITHDRAW_TRANSACTION = {
      id: 'tx-withdraw',
      type: TransactionType.moneyAccountWithdraw,
    } as TransactionMeta;

    function initApi(transactions: TransactionMeta[] = []) {
      const { api, messengerClient } = TransactionPayControllerInit(
        getInitRequestMock(transactions),
      );
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, messengerClient, setTransactionConfigMock };
    }

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('writes the supplied account ID to config.accountOverride', async () => {
      const { api, setTransactionConfigMock } = initApi();

      await api.setTransactionPayAccountOverride('tx-1', ACCOUNT_OVERRIDE);

      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        'tx-1',
        expect.any(Function),
      );

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { accountOverride?: string } = {};
      updater(config as never);

      expect(config).toEqual({ accountOverride: ACCOUNT_OVERRIDE });
      expect(syncWithdrawTransferMock).not.toHaveBeenCalled();
    });

    it('sets the withdraw recipient, then syncs the transfer', async () => {
      const { api, messengerClient, setTransactionConfigMock } = initApi([
        WITHDRAW_TRANSACTION,
      ]);
      (
        messengerClient as {
          state: {
            transactionData: Record<string, { accountOverride: string }>;
          };
        }
      ).state = {
        transactionData: {
          'tx-withdraw': { accountOverride: ACCOUNT_OVERRIDE },
        },
      };

      await api.setTransactionPayAccountOverride(
        'tx-withdraw',
        ACCOUNT_OVERRIDE,
      );

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { accountOverride?: string } = {};
      updater(config as never);

      expect(config).toEqual({ accountOverride: ACCOUNT_OVERRIDE });
      expect(syncWithdrawTransferMock).toHaveBeenCalledWith(
        expect.anything(),
        'tx-withdraw',
        ACCOUNT_OVERRIDE_ADDRESS_MOCK,
        undefined,
      );
    });
  });

  describe('api.setTransactionPayPaymentOverride', () => {
    function initApi(transactions: TransactionMeta[] = []) {
      const { api, messengerClient } = TransactionPayControllerInit(
        getInitRequestMock(transactions),
      );
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, setTransactionConfigMock };
    }

    it('writes paymentOverride and refundTo', () => {
      const { api, setTransactionConfigMock } = initApi();
      const refundTo = '0xabcdef1234567890abcdef1234567890abcdef12' as const;

      api.setTransactionPayPaymentOverride('tx-1', {
        paymentOverride: 'moneyAccount' as never,
        refundTo,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        paymentOverride?: string;
        refundTo?: string;
      } = {};
      updater(config as never);

      expect(config).toEqual({
        paymentOverride: 'moneyAccount',
        refundTo,
      });
    });

    it('clears paymentOverride and refundTo when override is undefined', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayPaymentOverride('tx-2', {
        paymentOverride: undefined,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        paymentOverride?: string;
        refundTo?: string;
        atomic?: boolean;
      } = {
        paymentOverride: 'moneyAccount',
        refundTo: '0xabc',
        atomic: false,
      };
      updater(config as never);

      expect(config).toEqual({
        paymentOverride: undefined,
        refundTo: undefined,
        atomic: undefined,
      });
    });

    it('keeps non-max money-account deposits non-atomic when clearing the override', () => {
      const { api, setTransactionConfigMock } = initApi([
        {
          id: 'tx-deposit',
          type: TransactionType.moneyAccountDeposit,
        } as TransactionMeta,
      ]);

      api.setTransactionPayPaymentOverride('tx-deposit', {
        paymentOverride: undefined,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        paymentOverride?: string;
        refundTo?: string;
        atomic?: boolean;
        isMaxAmount?: boolean;
      } = {
        paymentOverride: 'moneyAccount',
        atomic: false,
        isMaxAmount: false,
      };
      updater(config as never);

      expect(config).toEqual({
        paymentOverride: undefined,
        refundTo: undefined,
        atomic: false,
        isMaxAmount: false,
      });
    });

    it('keeps max-amount money-account deposits non-atomic when clearing the override', () => {
      const { api, setTransactionConfigMock } = initApi([
        {
          id: 'tx-deposit',
          type: TransactionType.moneyAccountDeposit,
        } as TransactionMeta,
      ]);

      api.setTransactionPayPaymentOverride('tx-deposit', {
        paymentOverride: undefined,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        paymentOverride?: string;
        refundTo?: string;
        atomic?: boolean;
        isMaxAmount?: boolean;
      } = {
        paymentOverride: 'moneyAccount',
        atomic: false,
        isMaxAmount: true,
      };
      updater(config as never);

      expect(config).toEqual({
        paymentOverride: undefined,
        refundTo: undefined,
        atomic: false,
        isMaxAmount: true,
      });
    });

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      { label: 'atomic-max allowed', allowed: true, expected: undefined },
      { label: 'atomic-max not allowed', allowed: false, expected: false },
    ])(
      'preserves the armed max hint when clearing the override ($label)',
      ({ allowed, expected }: { allowed: boolean; expected?: boolean }) => {
        const { api, setTransactionConfigMock } = initApi([
          {
            id: 'tx-deposit',
            type: TransactionType.moneyAccountDeposit,
          } as TransactionMeta,
        ]);

        // Thread ONE config object through the real call sequence rather than
        // hand-seeding it, so the starting state is actually reachable.
        const config: {
          paymentOverride?: string;
          refundTo?: string;
          atomic?: boolean;
          isMaxAmount?: boolean;
        } = {};

        api.setTransactionPayIsMaxAmount('tx-deposit', true, {
          isAtomicMaxAllowed: allowed,
          isMoneyAccountDeposit: true,
        });
        setTransactionConfigMock.mock.calls.forEach((c) =>
          c[1](config as never),
        );
        expect(config.atomic).toBe(expected);

        // Selecting Money Account does not pass `atomic` for deposits.
        setTransactionConfigMock.mockClear();
        api.setTransactionPayPaymentOverride('tx-deposit', {
          paymentOverride: 'moneyAccount' as never,
        });
        setTransactionConfigMock.mock.calls.forEach((c) =>
          c[1](config as never),
        );
        expect(config.atomic).toBe(expected);

        setTransactionConfigMock.mockClear();
        api.setTransactionPayPaymentOverride('tx-deposit', {
          paymentOverride: undefined,
        });
        setTransactionConfigMock.mock.calls.forEach((c) =>
          c[1](config as never),
        );

        expect(config).toEqual({
          paymentOverride: undefined,
          refundTo: undefined,
          atomic: expected,
          isMaxAmount: true,
        });
      },
    );

    it('writes atomic when supplied', () => {
      const { api, setTransactionConfigMock } = initApi();

      api.setTransactionPayPaymentOverride('tx-3', {
        paymentOverride: 'moneyAccount' as never,
        atomic: false,
      });

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        paymentOverride?: string;
        atomic?: boolean;
      } = {};
      updater(config as never);

      expect(config).toEqual({
        paymentOverride: 'moneyAccount',
        atomic: false,
      });
    });
  });

  describe('api.createMoneyAccountDepositTransaction', () => {
    const BATCH_ID = '0xb47c41d0000000000000000000000000' as const;
    const ACCOUNT_OVERRIDE = ACCOUNT_OVERRIDE_MOCK;

    function initApi(
      transactions: TransactionMeta[] = [],
      options?: PremiumCandidateMockOptions,
    ) {
      const { api, messengerClient } = TransactionPayControllerInit(
        getInitRequestMock(transactions, options),
      );
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, setTransactionConfigMock };
    }

    beforeEach(() => {
      createDepositTransactionMock.mockResolvedValue({
        transactionId: 'tx-deposit',
        batchId: BATCH_ID,
      });
    });

    it('seeds accountOverride and requires a quote after creating the batch', async () => {
      const { api, setTransactionConfigMock } = initApi();

      const result = await api.createMoneyAccountDepositTransaction(
        BATCH_ID,
        ACCOUNT_OVERRIDE,
      );

      expect(result).toEqual({
        transactionId: 'tx-deposit',
        batchId: BATCH_ID,
      });
      expect(createDepositTransactionMock).toHaveBeenCalledWith(
        expect.anything(),
        BATCH_ID,
      );

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        accountOverride?: string;
        isQuoteRequired?: boolean;
        atomic?: boolean;
      } = {};
      updater(config as never);

      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        'tx-deposit',
        expect.any(Function),
      );
      expect(config).toEqual({
        accountOverride: ACCOUNT_OVERRIDE,
        isQuoteRequired: true,
      });
    });

    it('seeds atomic false for a premium deposit candidate', async () => {
      const { api, setTransactionConfigMock } = initApi(
        [
          {
            id: 'tx-deposit',
            chainId: VAULT_CONFIG_MOCK.chainId,
            type: TransactionType.moneyAccountDeposit,
          } as TransactionMeta,
        ],
        PREMIUM_CANDIDATE_OPTIONS,
      );

      await api.createMoneyAccountDepositTransaction(
        BATCH_ID,
        ACCOUNT_OVERRIDE,
      );

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        accountOverride?: string;
        isQuoteRequired?: boolean;
        atomic?: boolean;
      } = {};
      updater(config as never);

      expect(config).toEqual({
        accountOverride: ACCOUNT_OVERRIDE,
        isQuoteRequired: true,
        atomic: false,
      });
    });
  });

  describe('api.createMoneyAccountWithdrawTransaction', () => {
    const ACCOUNT_OVERRIDE = ACCOUNT_OVERRIDE_MOCK;

    function initApi() {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );
      return { api, setTransactionConfigMock };
    }

    beforeEach(() => {
      jest.clearAllMocks();
      createWithdrawTransactionMock.mockResolvedValue({
        transactionId: 'tx-withdraw',
        batchId: '0x1234',
      });
    });

    it('seeds the recipient as the accountOverride after creating the batch', async () => {
      const { api, setTransactionConfigMock } = initApi();

      const result =
        await api.createMoneyAccountWithdrawTransaction(ACCOUNT_OVERRIDE);

      expect(result).toEqual({
        transactionId: 'tx-withdraw',
        batchId: '0x1234',
      });
      expect(createWithdrawTransactionMock).toHaveBeenCalledTimes(1);

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { accountOverride?: string } = {};
      updater(config as never);

      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        'tx-withdraw',
        expect.any(Function),
      );
      expect(config).toEqual({ accountOverride: ACCOUNT_OVERRIDE });
    });
  });

  describe('api.updateMoneyAccountDepositAmount', () => {
    it('re-asserts quote-required without forcing non-atomic then forwards the amount', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      updateDepositAmountMock.mockResolvedValue(true);
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );

      const result = await api.updateMoneyAccountDepositAmount('tx-1', '10');

      expect(result).toBe(true);
      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        'tx-1',
        expect.any(Function),
      );
      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: {
        atomic?: boolean;
        isQuoteRequired?: boolean;
        isMaxAmount?: boolean;
      } = {
        atomic: false,
        isMaxAmount: true,
      };
      updater(config as never);
      expect(config).toEqual({
        atomic: false,
        isMaxAmount: true,
        isQuoteRequired: true,
      });
      expect(updateDepositAmountMock).toHaveBeenCalledWith(
        expect.anything(),
        'tx-1',
        '10',
      );
    });

    it('does not force non-atomic mode for typed deposit amounts', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      updateDepositAmountMock.mockResolvedValue(true);
      const setTransactionConfigMock = jest.mocked(
        messengerClient.setTransactionConfig,
      );

      await api.updateMoneyAccountDepositAmount('tx-1', '10');

      const updater = setTransactionConfigMock.mock.calls[0][1];
      const config: { atomic?: boolean; isQuoteRequired?: boolean } = {};
      updater(config as never);
      expect(config).toEqual({ isQuoteRequired: true });
    });

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      {
        label: 'sets for a premium candidate',
        options: PREMIUM_CANDIDATE_OPTIONS,
        chainId: VAULT_CONFIG_MOCK.chainId,
        initial: undefined,
        atomic: false,
      },
      {
        label: 'clears when no longer a premium candidate',
        options: undefined,
        chainId: VAULT_CONFIG_MOCK.chainId,
        initial: false,
        atomic: undefined,
      },
      {
        label: 'clears when the transaction is on another chain',
        options: PREMIUM_CANDIDATE_OPTIONS,
        chainId: '0x1' as Hex,
        initial: false,
        atomic: undefined,
      },
    ])(
      '$label the non-atomic hint on a typed amount',
      async ({
        options,
        chainId,
        initial,
        atomic,
      }: {
        options?: PremiumCandidateMockOptions;
        chainId: Hex;
        initial?: boolean;
        atomic?: boolean;
      }) => {
        const { api, messengerClient } = TransactionPayControllerInit(
          getInitRequestMock(
            [
              {
                id: 'tx-1',
                chainId,
                type: TransactionType.moneyAccountDeposit,
              } as TransactionMeta,
            ],
            options,
          ),
        );
        if (!api) {
          throw new Error('Expected init result to expose an api');
        }
        updateDepositAmountMock.mockResolvedValue(true);
        const setTransactionConfigMock = jest.mocked(
          messengerClient.setTransactionConfig,
        );

        await api.updateMoneyAccountDepositAmount('tx-1', '10');

        const updater = setTransactionConfigMock.mock.calls[0][1];
        const config: { atomic?: boolean; isQuoteRequired?: boolean } = {
          atomic: initial,
        };
        updater(config as never);
        expect(config).toEqual({ atomic, isQuoteRequired: true });
      },
    );

    it('refreshes the payment token before forwarding the amount', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      (
        messengerClient as unknown as {
          state: {
            transactionData: Record<string, { paymentToken: unknown }>;
          };
        }
      ).state = {
        transactionData: {
          'tx-1': {
            paymentToken: { assetId: EVM_ASSET_ID_MOCK },
          },
        },
      };
      const callOrder: string[] = [];
      jest.mocked(messengerClient.updatePaymentToken).mockImplementation(() => {
        callOrder.push('refresh');
      });
      updateDepositAmountMock.mockClear();
      updateDepositAmountMock.mockImplementation(async () => {
        callOrder.push('updateAmount');
        return true;
      });

      await expect(
        api.updateMoneyAccountDepositAmount('tx-1', '10'),
      ).resolves.toBe(true);

      expect(messengerClient.updatePaymentToken).toHaveBeenCalledWith({
        transactionId: 'tx-1',
        assetId: EVM_ASSET_ID_MOCK,
      });
      expect(callOrder).toEqual(['refresh', 'updateAmount']);
    });

    it('forwards the amount when the payment token refresh throws', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      (
        messengerClient as unknown as {
          state: {
            transactionData: Record<string, { paymentToken: unknown }>;
          };
        }
      ).state = {
        transactionData: {
          'tx-1': {
            paymentToken: { assetId: EVM_ASSET_ID_MOCK },
          },
        },
      };
      jest.mocked(messengerClient.updatePaymentToken).mockImplementation(() => {
        throw new Error('Payment token not found');
      });
      updateDepositAmountMock.mockClear();
      updateDepositAmountMock.mockResolvedValue(true);

      await expect(
        api.updateMoneyAccountDepositAmount('tx-1', '10'),
      ).resolves.toBe(true);
      expect(updateDepositAmountMock).toHaveBeenCalledWith(
        expect.anything(),
        'tx-1',
        '10',
      );
    });
  });

  describe('api.updateMoneyAccountWithdrawAmount', () => {
    it('forwards the address of the Pay account override from controller state', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const accountOverride = ACCOUNT_OVERRIDE_MOCK;
      (
        messengerClient as {
          state: {
            transactionData: Record<string, { accountOverride?: string }>;
          };
        }
      ).state = {
        transactionData: { 'tx-1': { accountOverride } },
      };
      updateWithdrawAmountMock.mockResolvedValue({
        withdrawData: '0xaaa1',
        transferData: '0xbbb2',
      });

      const result = await api.updateMoneyAccountWithdrawAmount('tx-1', '10');

      expect(result).toStrictEqual({
        withdrawData: '0xaaa1',
        transferData: '0xbbb2',
      });
      expect(updateWithdrawAmountMock).toHaveBeenCalledWith(
        expect.anything(),
        'tx-1',
        '10',
        ACCOUNT_OVERRIDE_ADDRESS_MOCK,
        undefined,
      );
    });

    it('forwards the selected receive token', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      (
        messengerClient as {
          state: {
            transactionData: Record<string, { paymentToken: unknown }>;
          };
        }
      ).state = {
        transactionData: {
          'tx-1': { paymentToken: { assetId: EVM_ASSET_ID_MOCK } },
        },
      };
      updateWithdrawAmountMock.mockResolvedValue(false);

      await api.updateMoneyAccountWithdrawAmount('tx-1', '10');

      expect(updateWithdrawAmountMock).toHaveBeenCalledWith(
        expect.anything(),
        'tx-1',
        '10',
        undefined,
        {
          address: '0x1234567890abcdef1234567890abcdef12345678',
          chainId: '0x1',
        },
      );
    });

    it('prefers the recipient override over the Pay account override', async () => {
      const { api, messengerClient } =
        TransactionPayControllerInit(getInitRequestMock());
      if (!api) {
        throw new Error('Expected init result to expose an api');
      }
      const payOverride = ACCOUNT_OVERRIDE_MOCK;
      const recipientOverride =
        '0x1111111111111111111111111111111111111111' as const;
      (
        messengerClient as {
          state: {
            transactionData: Record<string, { accountOverride?: string }>;
          };
        }
      ).state = {
        transactionData: { 'tx-1': { accountOverride: payOverride } },
      };
      updateWithdrawAmountMock.mockResolvedValue({
        withdrawData: '0xaaa1',
        transferData: '0xbbb2',
      });

      await api.updateMoneyAccountWithdrawAmount(
        'tx-1',
        '10',
        recipientOverride,
      );

      expect(updateWithdrawAmountMock).toHaveBeenCalledWith(
        expect.anything(),
        'tx-1',
        '10',
        recipientOverride,
        undefined,
      );
    });
  });

  describe('payment token changes', () => {
    const PAYMENT_TOKEN = { assetId: EVM_ASSET_ID_MOCK };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    function init() {
      const request = getInitRequestMock();
      const { messengerClient } = TransactionPayControllerInit(request);
      const transactionData = {
        'tx-1': {
          accountOverride: ACCOUNT_OVERRIDE_MOCK,
          paymentToken: PAYMENT_TOKEN,
        },
      };
      (messengerClient as { state: unknown }).state = { transactionData };
      const publishState = (data: Record<string, unknown>) =>
        request.controllerMessenger.publish(
          'TransactionPayController:stateChange',
          { transactionData: data } as never,
          [],
        );
      return { publishState, transactionData };
    }

    it('syncs the withdraw transfer when the payment token changes', () => {
      const { publishState, transactionData } = init();

      publishState(transactionData);
      publishState(transactionData);
      publishState({
        'tx-1': {
          ...transactionData['tx-1'],
          paymentToken: {
            assetId:
              'eip155:1/erc20:0x4560000000000000000000000000000000000000',
          },
        },
      });

      expect(syncWithdrawTransferMock).toHaveBeenCalledTimes(2);
      expect(syncWithdrawTransferMock).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        'tx-1',
        ACCOUNT_OVERRIDE_ADDRESS_MOCK,
        {
          address: '0x1234567890abcdef1234567890abcdef12345678',
          chainId: '0x1',
        },
      );
    });

    it('does not throw when the withdraw transfer sync fails', async () => {
      const { publishState, transactionData } = init();
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      syncWithdrawTransferMock.mockRejectedValue(new Error('encode failed'));

      expect(() => publishState(transactionData)).not.toThrow();
      await new Promise(process.nextTick);

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Money Account withdraw: transfer sync failed',
        expect.any(Error),
      );
      consoleErrorSpy.mockRestore();
    });
  });

  it('forwards getAmountData and Pay transactionData to getMoneyAccountAmountData', async () => {
    const { messengerClient } =
      TransactionPayControllerInit(getInitRequestMock());
    const txPayData = { isMaxAmount: true };
    (
      messengerClient as unknown as {
        state: { transactionData: Record<string, unknown> };
      }
    ).state = {
      transactionData: { 'tx-1': txPayData },
    };

    const controllerMock = jest.mocked(TransactionPayController);
    const lastCall =
      controllerMock.mock.calls[controllerMock.mock.calls.length - 1][0];
    getMoneyAccountAmountDataMock.mockResolvedValue({ updates: [] });

    const request = {
      amount: '1000000',
      secondLeg: true,
      transaction: { id: 'tx-1' },
    };
    await lastCall.getAmountData?.(request as never);

    expect(getMoneyAccountAmountDataMock).toHaveBeenCalledWith(
      expect.anything(),
      request,
      txPayData,
    );
  });

  it('forwards getPaymentOverrideData to the money-account callback', async () => {
    TransactionPayControllerInit(getInitRequestMock());

    const controllerMock = jest.mocked(TransactionPayController);
    const lastCall =
      controllerMock.mock.calls[controllerMock.mock.calls.length - 1][0];
    getPaymentOverrideDataMock.mockResolvedValue({ calls: [] });

    const request = {
      amount: '10',
      transaction: { id: 'tx-1' },
      transactionData: {},
    };
    await lastCall.getPaymentOverrideData?.(request as never);

    expect(getPaymentOverrideDataMock).toHaveBeenCalledWith(
      request,
      expect.anything(),
    );
  });
});
