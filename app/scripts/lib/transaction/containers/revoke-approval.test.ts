/* eslint-disable @typescript-eslint/naming-convention */
import { AssetsContractControllerGetTokenStandardAndDetailsAction } from '@metamask/assets-controllers';
import { Interface } from '@ethersproject/abi';
import {
  NestedTransactionMetadata,
  TransactionMeta,
} from '@metamask/transaction-controller';
import {
  MOCK_ANY_NAMESPACE,
  Messenger,
  MockAnyNamespace,
} from '@metamask/messenger';
import { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';
import { Hex } from '@metamask/byte-utils';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import { revokeApprovals } from './revoke-approval';

const TOKEN_MOCK = '0x1111111111111111111111111111111111111111' as Hex;
const SPENDER_MOCK = '0x3333333333333333333333333333333333333333' as Hex;
const NETWORK_CLIENT_ID_MOCK = 'mainnet';

const erc20Interface = new Interface(['function approve(address,uint256)']);

const NESTED_APPROVE_MOCK: NestedTransactionMetadata = {
  data: erc20Interface.encodeFunctionData('approve', [
    SPENDER_MOCK,
    100,
  ]) as Hex,
  to: TOKEN_MOCK,
};

const TRANSACTION_META_MOCK = {
  id: '123-456',
  origin: 'https://app.uniswap.org',
  networkClientId: NETWORK_CLIENT_ID_MOCK,
  nestedTransactions: [NESTED_APPROVE_MOCK],
  simulationData: {
    tokenBalanceChanges: [
      {
        address: TOKEN_MOCK,
        difference: '0x1',
        isDecrease: true,
        newBalance: '0x0',
        previousBalance: '0x1',
        standard: 'erc20',
      },
    ],
  },
  txParams: {},
} as unknown as TransactionMeta;

describe('revokeApprovals', () => {
  let getRemoteFeatureFlagStateMock: jest.Mock;
  let getTokenStandardAndDetailsMock: jest.Mock;
  let messenger: TransactionControllerInitMessenger;

  beforeEach(() => {
    jest.resetAllMocks();

    getRemoteFeatureFlagStateMock = jest.fn().mockReturnValue({
      remoteFeatureFlags: { confirmations_revoke_approvals: { enabled: true } },
    });
    getTokenStandardAndDetailsMock = jest
      .fn()
      .mockResolvedValue({ standard: 'ERC20' });

    const baseMessenger = new Messenger<
      MockAnyNamespace,
      | AssetsContractControllerGetTokenStandardAndDetailsAction
      | RemoteFeatureFlagControllerGetStateAction,
      never
    >({
      namespace: MOCK_ANY_NAMESPACE,
    });

    baseMessenger.registerActionHandler(
      'RemoteFeatureFlagController:getState',
      getRemoteFeatureFlagStateMock,
    );
    baseMessenger.registerActionHandler(
      'AssetsContractController:getTokenStandardAndDetails',
      getTokenStandardAndDetailsMock,
    );

    messenger = new Messenger<
      'TransactionControllerInitMessenger',
      | AssetsContractControllerGetTokenStandardAndDetailsAction
      | RemoteFeatureFlagControllerGetStateAction,
      never,
      typeof baseMessenger
    >({
      namespace: 'TransactionControllerInitMessenger',
      parent: baseMessenger,
    }) as unknown as TransactionControllerInitMessenger;
    baseMessenger.delegate({
      messenger,
      actions: [
        'AssetsContractController:getTokenStandardAndDetails',
        'RemoteFeatureFlagController:getState',
      ],
    });
  });

  it('returns the resets for the granted and spent approvals', async () => {
    const { resets } = await revokeApprovals({
      messenger,
      transactionMeta: TRANSACTION_META_MOCK,
    });

    expect(resets).toStrictEqual([
      expect.objectContaining({
        kind: 'erc20',
        nestedTransactionIndex: 0,
        spender: SPENDER_MOCK,
        to: TOKEN_MOCK,
      }),
    ]);
  });

  it('looks up the token standard on the transaction network', async () => {
    await revokeApprovals({
      messenger,
      transactionMeta: TRANSACTION_META_MOCK,
    });

    expect(getTokenStandardAndDetailsMock).toHaveBeenCalledWith(
      TOKEN_MOCK,
      undefined,
      undefined,
      NETWORK_CLIENT_ID_MOCK,
    );
  });

  it('appends the resets to the nested transactions when updating', async () => {
    const { updateTransaction } = await revokeApprovals({
      messenger,
      transactionMeta: TRANSACTION_META_MOCK,
    });

    const transactionToUpdate = {
      ...TRANSACTION_META_MOCK,
      nestedTransactions: [...(TRANSACTION_META_MOCK.nestedTransactions ?? [])],
    } as TransactionMeta;
    updateTransaction(transactionToUpdate);

    expect(transactionToUpdate.nestedTransactions).toStrictEqual([
      NESTED_APPROVE_MOCK,
      {
        data: erc20Interface.encodeFunctionData('approve', [SPENDER_MOCK, 0]),
        to: TOKEN_MOCK,
        value: '0x0',
      },
    ]);
  });

  it('returns no resets and a no-op update when the flag is disabled', async () => {
    getRemoteFeatureFlagStateMock.mockReturnValue({
      remoteFeatureFlags: {
        confirmations_revoke_approvals: { enabled: false },
      },
    });

    const { resets, updateTransaction } = await revokeApprovals({
      messenger,
      transactionMeta: TRANSACTION_META_MOCK,
    });

    const transactionToUpdate = {
      ...TRANSACTION_META_MOCK,
      nestedTransactions: [NESTED_APPROVE_MOCK],
    } as TransactionMeta;
    updateTransaction(transactionToUpdate);

    expect(resets).toStrictEqual([]);
    expect(transactionToUpdate.nestedTransactions).toStrictEqual([
      NESTED_APPROVE_MOCK,
    ]);
    expect(getTokenStandardAndDetailsMock).not.toHaveBeenCalled();
  });

  it('returns no resets and does not look up tokens for an ignored origin', async () => {
    getRemoteFeatureFlagStateMock.mockReturnValue({
      remoteFeatureFlags: {
        confirmations_revoke_approvals: {
          enabled: true,
          ignoredOrigins: ['uniswap.org'],
        },
      },
    });

    const { resets, updateTransaction } = await revokeApprovals({
      messenger,
      transactionMeta: TRANSACTION_META_MOCK,
    });

    const transactionToUpdate = {
      ...TRANSACTION_META_MOCK,
      nestedTransactions: [NESTED_APPROVE_MOCK],
    } as TransactionMeta;
    updateTransaction(transactionToUpdate);

    expect(resets).toStrictEqual([]);
    expect(transactionToUpdate.nestedTransactions).toStrictEqual([
      NESTED_APPROVE_MOCK,
    ]);
    expect(getTokenStandardAndDetailsMock).not.toHaveBeenCalled();
  });

  it('returns the resets when other origins are ignored', async () => {
    getRemoteFeatureFlagStateMock.mockReturnValue({
      remoteFeatureFlags: {
        confirmations_revoke_approvals: {
          enabled: true,
          ignoredOrigins: ['opensea.io'],
        },
      },
    });

    const { resets } = await revokeApprovals({
      messenger,
      transactionMeta: TRANSACTION_META_MOCK,
    });

    expect(resets).toHaveLength(1);
  });

  it('returns no resets when the transaction has no nested transactions', async () => {
    const { resets } = await revokeApprovals({
      messenger,
      transactionMeta: {
        ...TRANSACTION_META_MOCK,
        nestedTransactions: undefined,
      } as TransactionMeta,
    });

    expect(resets).toStrictEqual([]);
  });
});
