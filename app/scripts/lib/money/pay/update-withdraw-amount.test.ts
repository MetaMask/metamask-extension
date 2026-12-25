import { Interface } from '@ethersproject/abi';
import { buildMoneyAccountMultiVaultWithdrawBatch } from '@metamask/money-account-utils';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import {
  syncMoneyAccountWithdrawTransfer,
  updateMoneyAccountWithdrawAmount,
} from './update-withdraw-amount';
import {
  createMoneyPayMessengerMock,
  MONEY_ACCOUNT_ADDRESS_MOCK,
  NETWORK_CLIENT_ID_MOCK,
  PREMIUM_VAULT_CONFIG_MOCK,
  VAULT_CONFIG_MOCK,
} from './test-mocks';

jest.mock('@metamask/money-account-utils', () => ({
  ...jest.requireActual('@metamask/money-account-utils'),
  buildMoneyAccountMultiVaultWithdrawBatch: jest.fn(),
}));

const buildMultiVaultWithdrawBatchMock = jest.mocked(
  buildMoneyAccountMultiVaultWithdrawBatch,
);

const TRANSACTION_ID = 'withdraw-amount-tx';
const ACCOUNT_OVERRIDE = '0xabcdef1234567890abcdef1234567890abcdef12' as Hex;
const SELECTED_ACCOUNT = '0x1111111111111111111111111111111111111111' as Hex;
const HARDWARE_RECIPIENT = '0x2222222222222222222222222222222222222222' as Hex;
const WITHDRAW_DATA = '0xaaa1' as Hex;
const TRANSFER_DATA = '0xbbb2' as Hex;
const WITHDRAW_DATA_2 = '0xccc3' as Hex;
const TRANSFER_DATA_2 = '0xddd4' as Hex;
const MUSD_RECEIVE_TOKEN = {
  address: VAULT_CONFIG_MOCK.underlyingToken,
  chainId: VAULT_CONFIG_MOCK.chainId,
};
const BRIDGED_RECEIVE_TOKEN = {
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as Hex,
  chainId: '0x1' as Hex,
};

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

function encodeTransfer(to: Hex, amount: bigint): Hex {
  return new Interface([
    'function transfer(address to, uint256 amount)',
  ]).encodeFunctionData('transfer', [to, amount]) as Hex;
}

function createWithdrawTransaction({
  transferData,
  type = TransactionType.moneyAccountWithdraw,
  extraWithdrawTellers = [],
}: {
  transferData?: Hex;
  type?: TransactionType;
  extraWithdrawTellers?: Hex[];
} = {}): TransactionMeta {
  return {
    id: TRANSACTION_ID,
    chainId: VAULT_CONFIG_MOCK.chainId,
    networkClientId: NETWORK_CLIENT_ID_MOCK,
    status: TransactionStatus.unapproved,
    txParams: {
      from: MONEY_ACCOUNT_ADDRESS_MOCK,
      data: '0x',
    },
    nestedTransactions: [
      {
        to: VAULT_CONFIG_MOCK.tellerAddress,
        value: '0x0',
        type,
      },
      ...extraWithdrawTellers.map((teller) => ({
        to: teller,
        value: '0x0',
        type,
      })),
      {
        to: VAULT_CONFIG_MOCK.underlyingToken,
        value: '0x0',
        type: TransactionType.tokenMethodTransfer,
        ...(transferData ? { data: transferData } : {}),
      },
    ],
  } as unknown as TransactionMeta;
}

function setup({
  transactions = [createWithdrawTransaction()],
  selectedAddress = SELECTED_ACCOUNT,
  remoteFeatureFlags,
  handlers = {},
}: {
  transactions?: TransactionMeta[];
  selectedAddress?: string;
  remoteFeatureFlags?: Record<string, unknown>;
  handlers?: Record<string, (...args: unknown[]) => unknown>;
} = {}) {
  const updateTransactionMetadata = jest.fn((options: unknown) => {
    const { transactionId, callback } =
      options as UpdateTransactionMetadataOptions;
    const transaction = transactions.find(({ id }) => id === transactionId);
    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }
    callback(transaction);
    return transaction;
  });
  const estimateGas = jest.fn().mockResolvedValue({
    gas: '0x7a120',
    simulationFails: undefined,
  });
  const mock = createMoneyPayMessengerMock({
    remoteFeatureFlags,
    handlers: {
      'TransactionController:getState': () => ({ transactions }),
      'TransactionController:estimateGasBuffered': estimateGas,
      'TransactionController:updateTransactionMetadata':
        updateTransactionMetadata,
      'AccountsController:getSelectedAccount': () => ({
        address: selectedAddress,
      }),
      ...handlers,
    },
  });
  return { ...mock, estimateGas, updateTransactionMetadata };
}

function buildMultiVaultResult({
  withdrawData = WITHDRAW_DATA,
  transferData = TRANSFER_DATA,
  teller = VAULT_CONFIG_MOCK.tellerAddress,
  extraWithdraws = [],
}: {
  withdrawData?: Hex;
  transferData?: Hex;
  teller?: Hex;
  extraWithdraws?: { to: Hex; data: Hex }[];
} = {}) {
  return {
    withdrawTxs: [
      {
        params: {
          to: teller,
          data: withdrawData,
          value: '0x0' as Hex,
        },
        type: TransactionType.moneyAccountWithdraw,
      },
      ...extraWithdraws.map(({ to, data }) => ({
        params: {
          to,
          data,
          value: '0x0' as Hex,
        },
        type: TransactionType.moneyAccountWithdraw,
      })),
    ],
    transferTx: {
      params: {
        to: VAULT_CONFIG_MOCK.underlyingToken,
        data: transferData,
        value: '0x0' as Hex,
      },
      type: TransactionType.tokenMethodTransfer,
    },
  };
}

const EXPECTED_DEFAULT_CALLS = [
  {
    to: VAULT_CONFIG_MOCK.tellerAddress,
    data: WITHDRAW_DATA,
    value: '0x0',
    type: TransactionType.moneyAccountWithdraw,
  },
  {
    to: VAULT_CONFIG_MOCK.underlyingToken,
    data: TRANSFER_DATA,
    value: '0x0',
    type: TransactionType.tokenMethodTransfer,
  },
];

describe('updateMoneyAccountWithdrawAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    buildMultiVaultWithdrawBatchMock.mockImplementation(async () =>
      buildMultiVaultResult(),
    );
  });

  it('encodes withdraw + transfer calls for the account override recipient', async () => {
    const { messenger, updateTransactionMetadata } = setup({
      remoteFeatureFlags: {
        moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
        moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
      },
    });

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );

    expect(result).toStrictEqual({
      calls: EXPECTED_DEFAULT_CALLS,
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x7a120',
    });
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1_000_000n,
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS_MOCK,
        recipient: ACCOUNT_OVERRIDE,
        baseVaultConfig: VAULT_CONFIG_MOCK,
        premiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
      }),
    );

    const nextTransaction = createWithdrawTransaction();
    getUpdateCallback(updateTransactionMetadata)(nextTransaction);
    expect(nextTransaction.nestedTransactions).toStrictEqual(
      EXPECTED_DEFAULT_CALLS,
    );
    expect(nextTransaction.requiredAssets).toBeUndefined();
  });

  it('replaces nested calls with a single premium withdraw call when Core selects premium', async () => {
    buildMultiVaultWithdrawBatchMock.mockResolvedValueOnce(
      buildMultiVaultResult({
        teller: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
        withdrawData: WITHDRAW_DATA_2,
      }),
    );
    const tx = createWithdrawTransaction();
    const { messenger, estimateGas } = setup({
      transactions: [tx],
      remoteFeatureFlags: {
        moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
        moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
      },
    });

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );

    expect(result).toStrictEqual({
      calls: [
        {
          to: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
          data: WITHDRAW_DATA_2,
          value: '0x0',
          type: TransactionType.moneyAccountWithdraw,
        },
        {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: TRANSFER_DATA,
          value: '0x0',
          type: TransactionType.tokenMethodTransfer,
        },
      ],
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x7a120',
    });
    expect(tx.nestedTransactions?.[0].to).toBe(
      PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
    );
    expect(estimateGas).toHaveBeenCalledTimes(1);
  });

  it('commits a 3-call split withdrawal across base and premium vaults and re-estimates gas', async () => {
    buildMultiVaultWithdrawBatchMock.mockResolvedValueOnce(
      buildMultiVaultResult({
        extraWithdraws: [
          {
            to: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
            data: WITHDRAW_DATA_2,
          },
        ],
      }),
    );
    const tx = createWithdrawTransaction();
    const { messenger, estimateGas } = setup({
      transactions: [tx],
      remoteFeatureFlags: {
        moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
        moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
      },
    });

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '10',
      ACCOUNT_OVERRIDE,
    );

    expect(result).toStrictEqual({
      calls: [
        {
          to: VAULT_CONFIG_MOCK.tellerAddress,
          data: WITHDRAW_DATA,
          value: '0x0',
          type: TransactionType.moneyAccountWithdraw,
        },
        {
          to: PREMIUM_VAULT_CONFIG_MOCK.tellerAddress,
          data: WITHDRAW_DATA_2,
          value: '0x0',
          type: TransactionType.moneyAccountWithdraw,
        },
        {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: TRANSFER_DATA,
          value: '0x0',
          type: TransactionType.tokenMethodTransfer,
        },
      ],
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x7a120',
    });
    expect(tx.nestedTransactions).toHaveLength(3);
    expect(estimateGas).toHaveBeenCalledTimes(1);
    expect(tx.txParams.gas).toBe('0x7a120');
    expect(tx.gasLimitNoBuffer).toBeUndefined();
  });

  it('returns the kept gasLimitNoBuffer when gas estimation fails', async () => {
    const tx = createWithdrawTransaction();
    tx.txParams.gas = '0x5208';
    tx.gasLimitNoBuffer = '0x5000';
    const { messenger } = setup({
      transactions: [tx],
      handlers: {
        'TransactionController:estimateGasBuffered': jest
          .fn()
          .mockRejectedValue(new Error('RPC error')),
      },
    });

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );

    expect(result).toStrictEqual({
      calls: EXPECTED_DEFAULT_CALLS,
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x5208',
      gasLimitNoBuffer: '0x5000',
    });
  });

  it('passes undefined premiumVaultConfig when absent', async () => {
    const { messenger } = setup({
      remoteFeatureFlags: {
        moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
      },
    });

    await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );

    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        baseVaultConfig: VAULT_CONFIG_MOCK,
        premiumVaultConfig: undefined,
      }),
    );
  });

  it('encodes for a locked hardware recipient without calling any keyring', async () => {
    const lockedKeyring = jest.fn(() => {
      throw new Error('Hardware device is locked or disconnected');
    });
    const { messenger, call } = setup({
      handlers: {
        'KeyringController:signTransaction': lockedKeyring,
        'KeyringController:signTypedMessage': lockedKeyring,
        'KeyringController:signEip7702Authorization': lockedKeyring,
        'KeyringController:withKeyring': lockedKeyring,
        'DelegationController:signDelegation': lockedKeyring,
      },
    });

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      HARDWARE_RECIPIENT,
    );

    expect(result).toStrictEqual({
      calls: EXPECTED_DEFAULT_CALLS,
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x7a120',
    });
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        moneyAccountAddress: MONEY_ACCOUNT_ADDRESS_MOCK,
        recipient: HARDWARE_RECIPIENT,
      }),
    );
    expect(lockedKeyring).not.toHaveBeenCalled();
    expect(
      call.mock.calls.filter(([action]) =>
        /^(KeyringController|DelegationController):/u.test(action),
      ),
    ).toStrictEqual([]);
  });

  it('falls back to the selected account when no override is set', async () => {
    const { messenger } = setup();

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
    );

    expect(result).toStrictEqual({
      calls: EXPECTED_DEFAULT_CALLS,
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x7a120',
    });
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: SELECTED_ACCOUNT }),
    );
  });

  it('keeps the mUSD on the money account when the receive token is quoted', async () => {
    const { messenger } = setup();

    await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: MONEY_ACCOUNT_ADDRESS_MOCK }),
    );
  });

  it('pays the recipient directly for mUSD on the vault chain', async () => {
    const { messenger } = setup();

    await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      HARDWARE_RECIPIENT,
      MUSD_RECEIVE_TOKEN,
    );

    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: HARDWARE_RECIPIENT }),
    );
  });

  it('keeps the mUSD on the money account for a software recipient when the token is quoted', async () => {
    const { messenger } = setup();

    await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: MONEY_ACCOUNT_ADDRESS_MOCK }),
    );
  });

  it('continues to round fractional mUSD up before encoding', async () => {
    const { messenger } = setup();

    await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1.0000005',
    );

    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1_000_001n }),
    );
  });

  it('throws rather than committing a call with no calldata', async () => {
    buildMultiVaultWithdrawBatchMock.mockResolvedValueOnce(
      buildMultiVaultResult({ withdrawData: '' as Hex }),
    );
    const { messenger, updateTransactionMetadata } = setup();

    await expect(
      updateMoneyAccountWithdrawAmount(messenger, TRANSACTION_ID, '1'),
    ).rejects.toThrow('Withdraw batch call is missing calldata');
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('returns false for a zero amount without encoding', async () => {
    const { messenger, updateTransactionMetadata } = setup();

    const result = await updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '0',
    );

    expect(result).toBe(false);
    expect(buildMultiVaultWithdrawBatchMock).not.toHaveBeenCalled();
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('throws when no valid recipient is available', async () => {
    const { messenger } = setup({ selectedAddress: 'not-hex' });

    await expect(
      updateMoneyAccountWithdrawAmount(messenger, TRANSACTION_ID, '1'),
    ).rejects.toThrow('Withdrawal recipient is not available');
  });

  it('lets a later typed amount supersede an in-flight encode', async () => {
    const { messenger, updateTransactionMetadata } = setup();
    let resolveFirst: (value: unknown) => void = () => undefined;

    buildMultiVaultWithdrawBatchMock
      .mockImplementationOnce(
        async () =>
          await new Promise((resolve) => {
            resolveFirst = resolve as typeof resolveFirst;
          }),
      )
      .mockResolvedValueOnce(
        buildMultiVaultResult({
          withdrawData: WITHDRAW_DATA_2,
          transferData: TRANSFER_DATA_2,
        }),
      );

    const first = updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );
    const second = updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '2',
      ACCOUNT_OVERRIDE,
    );

    await expect(second).resolves.toStrictEqual({
      calls: [
        {
          to: VAULT_CONFIG_MOCK.tellerAddress,
          data: WITHDRAW_DATA_2,
          value: '0x0',
          type: TransactionType.moneyAccountWithdraw,
        },
        {
          to: VAULT_CONFIG_MOCK.underlyingToken,
          data: TRANSFER_DATA_2,
          value: '0x0',
          type: TransactionType.tokenMethodTransfer,
        },
      ],
      transactionData: expect.stringMatching(/^0x/u),
      gas: '0x7a120',
    });
    resolveFirst(buildMultiVaultResult());
    await expect(first).resolves.toBe(false);
    expect(updateTransactionMetadata).toHaveBeenCalledTimes(1);
  });

  it('reports a failure when the newer intent re-encodes the same amount', async () => {
    const { messenger } = setup();
    let rejectFirst: (error: Error) => void = () => undefined;
    buildMultiVaultWithdrawBatchMock
      .mockImplementationOnce(
        async () =>
          await new Promise((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockResolvedValueOnce(buildMultiVaultResult());

    const first = updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );
    const second = updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '1',
      ACCOUNT_OVERRIDE,
    );
    rejectFirst(new Error('Insufficient Money Account vault balance'));

    await expect(first).rejects.toThrow('Insufficient');
    await second;
  });
});

describe('syncMoneyAccountWithdrawTransfer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    buildMultiVaultWithdrawBatchMock.mockResolvedValue(
      buildMultiVaultResult({
        withdrawData: WITHDRAW_DATA_2,
        transferData: TRANSFER_DATA_2,
      }),
    );
  });

  it('re-encodes the same amount to the money account when the token becomes quoted', async () => {
    const { messenger, updateTransactionMetadata } = setup({
      transactions: [
        createWithdrawTransaction({
          transferData: encodeTransfer(HARDWARE_RECIPIENT, 2_500_000n),
        }),
      ],
    });

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(result).toBe(true);
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 2_500_000n,
        recipient: MONEY_ACCOUNT_ADDRESS_MOCK,
      }),
    );
    expect(updateTransactionMetadata).toHaveBeenCalledTimes(1);
  });

  it('reads the transfer from the last call of a 3-call split withdrawal', async () => {
    const { messenger } = setup({
      transactions: [
        createWithdrawTransaction({
          extraWithdrawTellers: [PREMIUM_VAULT_CONFIG_MOCK.tellerAddress],
          transferData: encodeTransfer(HARDWARE_RECIPIENT, 5_000_000n),
        }),
      ],
    });

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(result).toBe(true);
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 5_000_000n,
        recipient: MONEY_ACCOUNT_ADDRESS_MOCK,
      }),
    );
  });

  it('re-encodes to the recipient when the token becomes direct', async () => {
    const { messenger } = setup({
      transactions: [
        createWithdrawTransaction({
          transferData: encodeTransfer(MONEY_ACCOUNT_ADDRESS_MOCK, 1_000_000n),
        }),
      ],
    });

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      MUSD_RECEIVE_TOKEN,
    );

    expect(result).toBe(true);
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: HARDWARE_RECIPIENT }),
    );
  });

  it('re-encodes to a new recipient for a direct token', async () => {
    const { messenger } = setup({
      transactions: [
        createWithdrawTransaction({
          transferData: encodeTransfer(HARDWARE_RECIPIENT, 1_000_000n),
        }),
      ],
    });

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      ACCOUNT_OVERRIDE,
      MUSD_RECEIVE_TOKEN,
    );

    expect(result).toBe(true);
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1_000_000n,
        recipient: ACCOUNT_OVERRIDE,
      }),
    );
  });

  it('re-encodes the in-flight typed amount when the token changes', async () => {
    const { messenger, updateTransactionMetadata } = setup({
      transactions: [
        createWithdrawTransaction({
          transferData: encodeTransfer(HARDWARE_RECIPIENT, 1_000_000n),
        }),
      ],
    });
    let resolveTyped: (value: unknown) => void = () => undefined;
    buildMultiVaultWithdrawBatchMock.mockImplementationOnce(
      async () =>
        await new Promise((resolve) => {
          resolveTyped = resolve as typeof resolveTyped;
        }),
    );

    const typed = updateMoneyAccountWithdrawAmount(
      messenger,
      TRANSACTION_ID,
      '2',
      HARDWARE_RECIPIENT,
      MUSD_RECEIVE_TOKEN,
    );
    const synced = syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    await expect(synced).resolves.toBe(true);
    resolveTyped(await buildMultiVaultWithdrawBatchMock.mock.results[1].value);
    await expect(typed).resolves.toBe(false);
    expect(buildMultiVaultWithdrawBatchMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        amount: 2_000_000n,
        recipient: MONEY_ACCOUNT_ADDRESS_MOCK,
      }),
    );
    expect(updateTransactionMetadata).toHaveBeenCalledTimes(1);
  });

  it('leaves the batch alone when the transfer target already matches', async () => {
    const { messenger, updateTransactionMetadata } = setup({
      transactions: [
        createWithdrawTransaction({
          transferData: encodeTransfer(MONEY_ACCOUNT_ADDRESS_MOCK, 1_000_000n),
        }),
      ],
    });

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(result).toBe(false);
    expect(buildMultiVaultWithdrawBatchMock).not.toHaveBeenCalled();
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('leaves an unfunded placeholder alone', async () => {
    const { messenger } = setup();

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(result).toBe(false);
    expect(buildMultiVaultWithdrawBatchMock).not.toHaveBeenCalled();
  });

  it('ignores transactions that are not Money Account withdrawals', async () => {
    const { messenger } = setup({
      transactions: [
        createWithdrawTransaction({
          transferData: encodeTransfer(HARDWARE_RECIPIENT, 1_000_000n),
          type: TransactionType.contractInteraction,
        }),
      ],
    });

    const result = await syncMoneyAccountWithdrawTransfer(
      messenger,
      TRANSACTION_ID,
      HARDWARE_RECIPIENT,
      BRIDGED_RECEIVE_TOKEN,
    );

    expect(result).toBe(false);
    expect(buildMultiVaultWithdrawBatchMock).not.toHaveBeenCalled();
  });
});
