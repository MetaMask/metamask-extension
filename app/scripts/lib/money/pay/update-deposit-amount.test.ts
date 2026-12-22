import { Interface } from '@ethersproject/abi';
import {
  buildMoneyAccountDepositBatch,
  TELLER_ABI,
} from '@metamask/money-account-utils';
import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { TransactionData } from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/byte-utils';
import { getVaultWhitelistSignature } from '../../transaction/sentinel-api';
import {
  getMoneyAccountAmountData,
  updateMoneyAccountDepositAmount,
} from './update-deposit-amount';
import {
  createMoneyPayMessengerMock,
  createPlusSubscription,
  MONEY_ACCOUNT_ADDRESS_MOCK,
  PREMIUM_VAULT_CONFIG_MOCK,
  VAULT_CONFIG_MOCK,
  type PremiumCandidateMockOptions,
} from './test-mocks';

jest.mock('@metamask/money-account-utils', () => ({
  ...jest.requireActual('@metamask/money-account-utils'),
  buildMoneyAccountDepositBatch: jest.fn(),
}));
jest.mock('../../transaction/sentinel-api', () => ({
  getVaultWhitelistSignature: jest.fn(),
}));

const buildDepositBatchMock = jest.mocked(buildMoneyAccountDepositBatch);
const getVaultWhitelistSignatureMock = jest.mocked(getVaultWhitelistSignature);

const VALID_BASE_DEPOSIT_DATA = new Interface(TELLER_ABI).encodeFunctionData(
  'deposit',
  [
    VAULT_CONFIG_MOCK.underlyingToken,
    '1000000',
    '998000',
    '0x0000000000000000000000000000000000000000',
  ],
) as Hex;

const TRANSACTION_ID = 'deposit-amount-tx';
const APPROVE_DATA = '0xaaa1' as Hex;
const DEPOSIT_DATA = '0xbbb2' as Hex;
const APPROVE_DATA_2 = '0xccc3' as Hex;
const DEPOSIT_DATA_2 = '0xddd4' as Hex;

type UpdateTransactionMetadataOptions = {
  transactionId: string;
  callback: (transaction: TransactionMeta) => void;
};

function getUpdateCallback(
  updateTransactionMetadata: jest.Mock,
): UpdateTransactionMetadataOptions['callback'] {
  const [options] = updateTransactionMetadata.mock.calls[0] as [
    UpdateTransactionMetadataOptions,
  ];
  return options.callback;
}

function createDepositTransaction(
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta {
  return {
    id: TRANSACTION_ID,
    chainId: VAULT_CONFIG_MOCK.chainId,
    status: TransactionStatus.unapproved,
    txParams: {
      from: MONEY_ACCOUNT_ADDRESS_MOCK,
      data: '0x',
    },
    nestedTransactions: [
      {
        to: VAULT_CONFIG_MOCK.underlyingToken,
        value: '0x0',
        type: TransactionType.tokenMethodApprove,
      },
      {
        to: VAULT_CONFIG_MOCK.tellerAddress,
        value: '0x0',
        type: TransactionType.moneyAccountDeposit,
      },
    ],
    requiredAssets: [
      {
        address: VAULT_CONFIG_MOCK.underlyingToken,
        amount: '0x0',
        standard: 'erc20',
      },
    ],
    ...overrides,
  } as unknown as TransactionMeta;
}

function setup(
  transactions: TransactionMeta[] = [createDepositTransaction()],
  options: PremiumCandidateMockOptions = {},
) {
  const updateTransactionMetadata = jest.fn((updateOptions: unknown) => {
    const { transactionId, callback } =
      updateOptions as UpdateTransactionMetadataOptions;
    const transaction = transactions.find(({ id }) => id === transactionId);
    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }
    callback(transaction);
    return transaction;
  });
  const mock = createMoneyPayMessengerMock({
    remoteFeatureFlags: options.remoteFeatureFlags,
    subscriptions: options.subscriptions,
    handlers: {
      'TransactionController:getState': () => ({ transactions }),
      'TransactionController:updateTransactionMetadata':
        updateTransactionMetadata,
    },
  });
  return { ...mock, updateTransactionMetadata };
}

describe('updateMoneyAccountDepositAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    buildDepositBatchMock.mockResolvedValue({
      approveTx: {
        params: {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: APPROVE_DATA,
          value: '0x0',
        },
        type: TransactionType.tokenMethodApprove,
      },
      depositTx: {
        params: {
          to: VAULT_CONFIG_MOCK.tellerAddress,
          data: DEPOSIT_DATA,
          value: '0x0',
        },
        type: TransactionType.moneyAccountDeposit,
      },
    });
  });

  it('encodes approve + deposit calldata and writes requiredAssets so Pay can quote', async () => {
    const { messenger, updateTransactionMetadata } = setup();

    const didCommit = await updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '1',
    );

    expect(didCommit).toBe(true);
    expect(buildDepositBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1_000_000n,
        boringVault: VAULT_CONFIG_MOCK.boringVault,
        tellerAddress: VAULT_CONFIG_MOCK.tellerAddress,
        accountantAddress: VAULT_CONFIG_MOCK.accountantAddress,
        lensAddress: VAULT_CONFIG_MOCK.lensAddress,
        chainId: VAULT_CONFIG_MOCK.chainId,
      }),
    );

    expect(updateTransactionMetadata).toHaveBeenCalledTimes(1);
    expect(updateTransactionMetadata).toHaveBeenCalledWith({
      transactionId: TRANSACTION_ID,
      skipResimulate: true,
      callback: expect.any(Function),
    });
    const withCalldata = createDepositTransaction();
    getUpdateCallback(updateTransactionMetadata)(withCalldata);
    expect(withCalldata.nestedTransactions?.[0].data).toBe(APPROVE_DATA);
    expect(withCalldata.nestedTransactions?.[1].data).toBe(DEPOSIT_DATA);
    expect(withCalldata.txParams.data).not.toBe('0x');
    expect(withCalldata.requiredAssets?.[0].amount).toBe('0xf4240');
  });

  it('rounds fractional mUSD down before encoding', async () => {
    const { messenger, updateTransactionMetadata } = setup();

    await updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '1.0000005',
    );

    expect(buildDepositBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1_000_000n }),
    );
    const committed = createDepositTransaction();
    getUpdateCallback(updateTransactionMetadata)(committed);
    expect(committed.requiredAssets?.[0].amount).toBe('0xf4240');
  });

  it('waits for calldata encoding before publishing the new amount', async () => {
    const { messenger, updateTransactionMetadata } = setup();
    let resolveEncode: (value: unknown) => void = () => undefined;
    buildDepositBatchMock.mockImplementationOnce(
      async () =>
        await new Promise((resolve) => {
          resolveEncode = resolve as typeof resolveEncode;
        }),
    );

    const commit = updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '1',
    );

    expect(updateTransactionMetadata).not.toHaveBeenCalled();

    resolveEncode({
      approveTx: {
        params: {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: APPROVE_DATA,
          value: '0x0',
        },
        type: TransactionType.tokenMethodApprove,
      },
      depositTx: {
        params: {
          to: VAULT_CONFIG_MOCK.tellerAddress,
          data: DEPOSIT_DATA,
          value: '0x0',
        },
        type: TransactionType.moneyAccountDeposit,
      },
    });
    await expect(commit).resolves.toBe(true);

    expect(updateTransactionMetadata).toHaveBeenCalledTimes(1);
    const committed = createDepositTransaction();
    getUpdateCallback(updateTransactionMetadata)(committed);
    expect(committed.requiredAssets?.[0].amount).toBe('0xf4240');
    expect(committed.nestedTransactions?.[0].data).toBe(APPROVE_DATA);
    expect(committed.nestedTransactions?.[1].data).toBe(DEPOSIT_DATA);
  });

  it('returns false for a zero amount without encoding', async () => {
    const { messenger, updateTransactionMetadata } = setup();

    const didCommit = await updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '0',
    );

    expect(didCommit).toBe(false);
    expect(buildDepositBatchMock).not.toHaveBeenCalled();
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('returns false when the transaction is gone', async () => {
    const { messenger, updateTransactionMetadata } = setup([]);

    const didCommit = await updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '1',
    );

    expect(didCommit).toBe(false);
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('throws when the money account is unavailable', async () => {
    const updateTransactionMetadata = jest.fn();
    const { messenger } = createMoneyPayMessengerMock({
      moneyAccountAddress: undefined,
      handlers: {
        'TransactionController:getState': () => ({
          transactions: [createDepositTransaction()],
        }),
        'TransactionController:updateTransactionMetadata':
          updateTransactionMetadata,
      },
    });

    await expect(
      updateMoneyAccountDepositAmount(messenger, TRANSACTION_ID, '1'),
    ).rejects.toThrow('Money account deposit is not available');
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('lets a later typed amount supersede an in-flight encode', async () => {
    const { messenger, updateTransactionMetadata } = setup();
    let resolveFirst: (value: unknown) => void = () => undefined;

    buildDepositBatchMock
      .mockImplementationOnce(
        async () =>
          await new Promise((resolve) => {
            resolveFirst = resolve as typeof resolveFirst;
          }),
      )
      .mockResolvedValueOnce({
        approveTx: {
          params: {
            to: VAULT_CONFIG_MOCK.underlyingToken,
            data: APPROVE_DATA_2,
            value: '0x0',
          },
          type: TransactionType.tokenMethodApprove,
        },
        depositTx: {
          params: {
            to: VAULT_CONFIG_MOCK.tellerAddress,
            data: DEPOSIT_DATA_2,
            value: '0x0',
          },
          type: TransactionType.moneyAccountDeposit,
        },
      });

    const first = updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '1',
    );
    const second = updateMoneyAccountDepositAmount(
      messenger,
      TRANSACTION_ID,
      '2',
    );

    await expect(second).resolves.toBe(true);
    resolveFirst({
      approveTx: {
        params: {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: APPROVE_DATA,
          value: '0x0',
        },
        type: TransactionType.tokenMethodApprove,
      },
      depositTx: {
        params: {
          to: VAULT_CONFIG_MOCK.tellerAddress,
          data: DEPOSIT_DATA,
          value: '0x0',
        },
        type: TransactionType.moneyAccountDeposit,
      },
    });
    await expect(first).resolves.toBe(false);

    expect(updateTransactionMetadata).toHaveBeenCalledTimes(1);
    const committed = createDepositTransaction();
    getUpdateCallback(updateTransactionMetadata)(committed);
    expect(committed.requiredAssets?.[0].amount).toBe('0x1e8480');
    expect(committed.nestedTransactions?.[0].data).toBe(APPROVE_DATA_2);
  });
});

describe('getMoneyAccountAmountData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    buildDepositBatchMock.mockResolvedValue({
      approveTx: {
        params: {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: APPROVE_DATA,
          value: '0x0',
        },
        type: TransactionType.tokenMethodApprove,
      },
      depositTx: {
        params: {
          to: VAULT_CONFIG_MOCK.tellerAddress,
          data: DEPOSIT_DATA,
          value: '0x0',
        },
        type: TransactionType.moneyAccountDeposit,
      },
    });
  });

  it('returns nested calldata updates for a deposit', async () => {
    const { messenger } = setup();

    const result = await getMoneyAccountAmountData(messenger, {
      amount: '1000000',
      transaction: createDepositTransaction(),
    });

    expect(result).toStrictEqual({
      updates: [
        { nestedTransactionIndex: 0, data: APPROVE_DATA },
        { nestedTransactionIndex: 1, data: DEPOSIT_DATA },
      ],
    });
    expect(buildDepositBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1_000_000n }),
    );
  });

  it('returns no updates for a non-deposit transaction', async () => {
    const { messenger } = setup();

    const result = await getMoneyAccountAmountData(messenger, {
      amount: '1000000',
      transaction: { id: TRANSACTION_ID } as unknown as TransactionMeta,
    });

    expect(result).toStrictEqual({ updates: [] });
    expect(buildDepositBatchMock).not.toHaveBeenCalled();
  });

  describe('premium deposit routing', () => {
    function setupPremiumCandidate() {
      return setup([createDepositTransaction()], {
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
          moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
        },
        subscriptions: [createPlusSubscription(SUBSCRIPTION_STATUSES.active)],
      });
    }

    it('routes an eligible second-leg deposit to the premium teller with compliance calldata and target override', async () => {
      const { messenger } = setupPremiumCandidate();
      getVaultWhitelistSignatureMock.mockResolvedValueOnce({
        eligible: true,
        deadline: 1800000000,
        signature: '0x1234',
      });
      buildDepositBatchMock.mockResolvedValueOnce({
        approveTx: {
          params: {
            to: PREMIUM_VAULT_CONFIG_MOCK.underlyingToken,
            data: APPROVE_DATA,
            value: '0x0',
          },
          type: TransactionType.tokenMethodApprove,
        },
        depositTx: {
          params: {
            to: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
            data: VALID_BASE_DEPOSIT_DATA,
            value: '0x0',
          },
          type: TransactionType.moneyAccountDeposit,
        },
      });

      const result = await getMoneyAccountAmountData(messenger, {
        amount: '1000000',
        secondLeg: true,
        transaction: createDepositTransaction(),
      });

      expect(getVaultWhitelistSignatureMock).toHaveBeenCalledWith(
        VAULT_CONFIG_MOCK.chainId,
        MONEY_ACCOUNT_ADDRESS_MOCK,
        '1000000',
      );
      expect(buildDepositBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 1_000_000n,
          boringVault: PREMIUM_VAULT_CONFIG_MOCK.boringVault,
          tellerAddress: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
          accountantAddress: PREMIUM_VAULT_CONFIG_MOCK.accountantAddress,
          lensAddress: PREMIUM_VAULT_CONFIG_MOCK.lensAddress,
        }),
      );
      expect(result.updates[0]).toStrictEqual({
        nestedTransactionIndex: 0,
        data: APPROVE_DATA,
      });
      expect(result.updates[1]).toStrictEqual({
        nestedTransactionIndex: 1,
        data: expect.stringMatching(/^0x7bad3765/u),
        to: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
      });
    });

    it('falls back to the base teller when Sentinel returns ineligible', async () => {
      const { messenger } = setupPremiumCandidate();
      getVaultWhitelistSignatureMock.mockResolvedValueOnce({
        eligible: false,
      });

      const result = await getMoneyAccountAmountData(messenger, {
        amount: '1000000',
        secondLeg: true,
        transaction: createDepositTransaction(),
      });

      expect(buildDepositBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          boringVault: VAULT_CONFIG_MOCK.boringVault,
          tellerAddress: VAULT_CONFIG_MOCK.tellerAddress,
        }),
      );
      expect(result).toStrictEqual({
        updates: [
          { nestedTransactionIndex: 0, data: APPROVE_DATA },
          {
            nestedTransactionIndex: 1,
            data: DEPOSIT_DATA,
            to: VAULT_CONFIG_MOCK.tellerAddress,
          },
        ],
      });
    });

    it('stays on the base teller without calling Sentinel when secondLeg is not set', async () => {
      const { messenger } = setupPremiumCandidate();

      const result = await getMoneyAccountAmountData(messenger, {
        amount: '1000000',
        transaction: createDepositTransaction(),
      });

      expect(getVaultWhitelistSignatureMock).not.toHaveBeenCalled();
      expect(buildDepositBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          tellerAddress: VAULT_CONFIG_MOCK.tellerAddress,
        }),
      );
      expect(result).toStrictEqual({
        updates: [
          { nestedTransactionIndex: 0, data: APPROVE_DATA },
          { nestedTransactionIndex: 1, data: DEPOSIT_DATA },
        ],
      });
    });

    it('stays on the base teller without calling Sentinel for max-amount deposits', async () => {
      const { messenger } = setupPremiumCandidate();

      const result = await getMoneyAccountAmountData(
        messenger,
        {
          amount: '1000000',
          secondLeg: true,
          transaction: createDepositTransaction(),
        },
        { isMaxAmount: true } as TransactionData,
      );

      expect(getVaultWhitelistSignatureMock).not.toHaveBeenCalled();
      expect(buildDepositBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          tellerAddress: VAULT_CONFIG_MOCK.tellerAddress,
        }),
      );
      expect(result.updates[1]).toStrictEqual({
        nestedTransactionIndex: 1,
        data: DEPOSIT_DATA,
        to: VAULT_CONFIG_MOCK.tellerAddress,
      });
    });

    it('stays on the base teller without calling Sentinel when fiat orderId is on transaction metadata', async () => {
      const { messenger } = setupPremiumCandidate();

      const result = await getMoneyAccountAmountData(messenger, {
        amount: '1000000',
        secondLeg: true,
        transaction: createDepositTransaction({
          metamaskPay: { fiat: { orderId: 'fiat-order-1' } } as never,
        }),
      });

      expect(getVaultWhitelistSignatureMock).not.toHaveBeenCalled();
      expect(buildDepositBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          tellerAddress: VAULT_CONFIG_MOCK.tellerAddress,
        }),
      );
      expect(result.updates[1].to).toBe(VAULT_CONFIG_MOCK.tellerAddress);
    });

    it('stays on the base teller without calling Sentinel when fiat orderId is on Pay transactionData', async () => {
      const { messenger } = setupPremiumCandidate();

      const result = await getMoneyAccountAmountData(
        messenger,
        {
          amount: '1000000',
          secondLeg: true,
          transaction: createDepositTransaction(),
        },
        { fiatPayment: { orderId: 'fiat-order-2' } } as TransactionData,
      );

      expect(getVaultWhitelistSignatureMock).not.toHaveBeenCalled();
      expect(buildDepositBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          tellerAddress: VAULT_CONFIG_MOCK.tellerAddress,
        }),
      );
      expect(result.updates[1].to).toBe(VAULT_CONFIG_MOCK.tellerAddress);
    });

    it('throws without building a deposit when the Sentinel request times out', async () => {
      const { messenger } = setupPremiumCandidate();
      // What `AbortSignal.timeout` rejects with inside SentinelApiService.
      getVaultWhitelistSignatureMock.mockRejectedValueOnce(
        new DOMException('The operation timed out.', 'TimeoutError'),
      );

      await expect(
        getMoneyAccountAmountData(messenger, {
          amount: '1000000',
          secondLeg: true,
          transaction: createDepositTransaction(),
        }),
      ).rejects.toThrow('Premium Deposit: The operation timed out.');
      expect(buildDepositBatchMock).not.toHaveBeenCalled();
    });

    it('throws without building a deposit when Sentinel fails', async () => {
      const { messenger } = setupPremiumCandidate();
      getVaultWhitelistSignatureMock.mockRejectedValueOnce(
        new Error('Sentinel API: timeout'),
      );

      await expect(
        getMoneyAccountAmountData(messenger, {
          amount: '1000000',
          secondLeg: true,
          transaction: createDepositTransaction(),
        }),
      ).rejects.toThrow('Premium Deposit: Sentinel API: timeout');

      expect(buildDepositBatchMock).not.toHaveBeenCalled();
    });
  });
});
