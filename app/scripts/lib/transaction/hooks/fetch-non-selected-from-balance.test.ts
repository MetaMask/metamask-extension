import type { TransactionMeta } from '@metamask/transaction-controller';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import { fetchBalanceForNonSelectedFrom } from './fetch-non-selected-from-balance';

const FROM_ADDRESS = '0x494eda7e884673bb1eb1d3f9532a4d7f5a7ec919';
const SELECTED_ADDRESS = '0x6d404afe1a6a07aa3cbcbf9fd027671df628ebfc';

const buildAccount = (id: string, address: string): InternalAccount =>
  ({
    id,
    address,
    type: 'eip155:eoa',
  }) as InternalAccount;

const FROM_ACCOUNT = buildAccount('from-id', FROM_ADDRESS);
const SELECTED_ACCOUNT = buildAccount('selected-id', SELECTED_ADDRESS);

const buildTransactionMeta = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta =>
  ({
    id: 'tx-1',
    chainId: '0x1',
    txParams: { from: FROM_ADDRESS },
    ...overrides,
  }) as TransactionMeta;

function buildMockMessenger({
  selectedGroupAccounts = [SELECTED_ACCOUNT],
  internalAccounts = [FROM_ACCOUNT, SELECTED_ACCOUNT],
  getAssetsResult = Promise.resolve({}),
}: {
  selectedGroupAccounts?: InternalAccount[];
  internalAccounts?: InternalAccount[];
  getAssetsResult?: Promise<unknown>;
} = {}) {
  const accountsById = Object.fromEntries(
    internalAccounts.map((account) => [account.id, account]),
  );

  const call = jest.fn((action: string) => {
    switch (action) {
      case 'AccountTreeController:getAccountsFromSelectedAccountGroup':
        return selectedGroupAccounts;
      case 'AccountsController:getState':
        return { internalAccounts: { accounts: accountsById } };
      case 'AssetsController:getAssets':
        return getAssetsResult;
      default:
        throw new Error(`Unexpected action ${action}`);
    }
  });

  return {
    messenger: {
      call,
    } as unknown as TransactionControllerInitMessenger,
    call,
  };
}

describe('fetchBalanceForNonSelectedFrom', () => {
  it('fetches balances for a from account outside the selected group', () => {
    const { messenger, call } = buildMockMessenger();

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta(),
    });

    expect(call).toHaveBeenCalledWith(
      'AssetsController:getAssets',
      [FROM_ACCOUNT],
      {
        chainIds: ['eip155:1'],
        forceUpdate: true,
        dataTypes: ['balance'],
      },
    );
  });

  it('converts the hex chain ID of the transaction to CAIP-2', () => {
    const { messenger, call } = buildMockMessenger();

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta({ chainId: '0xa4b1' }),
    });

    expect(call).toHaveBeenCalledWith(
      'AssetsController:getAssets',
      [FROM_ACCOUNT],
      expect.objectContaining({ chainIds: ['eip155:42161'] }),
    );
  });

  it('matches the from address case-insensitively', () => {
    const { messenger, call } = buildMockMessenger();

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta({
        txParams: { from: FROM_ADDRESS.toUpperCase().replace('0X', '0x') },
      }),
    });

    expect(call).toHaveBeenCalledWith(
      'AssetsController:getAssets',
      [FROM_ACCOUNT],
      expect.any(Object),
    );
  });

  it('does not fetch when the from account is in the selected group', () => {
    const { messenger, call } = buildMockMessenger({
      selectedGroupAccounts: [FROM_ACCOUNT],
    });

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta(),
    });

    expect(call).not.toHaveBeenCalledWith(
      'AssetsController:getAssets',
      expect.anything(),
      expect.anything(),
    );
  });

  it('does not fetch for MetaMask-initiated transactions', () => {
    const { messenger, call } = buildMockMessenger();

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta({ origin: 'metamask' }),
    });

    expect(call).not.toHaveBeenCalledWith(
      'AssetsController:getAssets',
      expect.anything(),
      expect.anything(),
    );
  });

  it('does not fetch when the transaction has no from address', () => {
    const { messenger, call } = buildMockMessenger();

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta({
        txParams: {} as TransactionMeta['txParams'],
      }),
    });

    expect(call).not.toHaveBeenCalledWith(
      'AssetsController:getAssets',
      expect.anything(),
      expect.anything(),
    );
  });

  it('does not fetch when the from address is not a known account', () => {
    const { messenger, call } = buildMockMessenger({
      internalAccounts: [SELECTED_ACCOUNT],
    });

    fetchBalanceForNonSelectedFrom({
      messenger,
      transactionMeta: buildTransactionMeta(),
    });

    expect(call).not.toHaveBeenCalledWith(
      'AssetsController:getAssets',
      expect.anything(),
      expect.anything(),
    );
  });

  it('does not throw when the balance fetch rejects', async () => {
    const { messenger } = buildMockMessenger({
      getAssetsResult: Promise.reject(new Error('network down')),
    });

    expect(() =>
      fetchBalanceForNonSelectedFrom({
        messenger,
        transactionMeta: buildTransactionMeta(),
      }),
    ).not.toThrow();

    await new Promise((resolve) => setImmediate(resolve));
  });
});
