import { StatusTypes } from '@metamask/bridge-controller';
import type { BridgeHistoryItem } from '@metamask/bridge-status-controller';
import type { Transaction } from '@metamask/keyring-api';
import { TransactionStatus, TransactionType } from '@metamask/keyring-api';
import type { MultichainTransactionsControllerState } from '@metamask/multichain-transactions-controller';
import {
  TransactionStatus as EvmTransactionStatus,
  TransactionType as EvmTransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { MultichainNetworks } from '../../shared/constants/multichain/networks';
import type { MetaMaskReduxState } from '../store/store';
import { generateTokenCacheKey } from '../helpers/utils/token-scan';
import mockState from '../../test/data/mock-state.json';
import { MOCK_ACCOUNT_SOLANA_MAINNET } from '../../test/data/mock-accounts';
import type { MultichainAccountsState } from './multichain-accounts/account-tree.types';
import {
  selectLocalTransactions,
  selectLocalActivityItems,
  selectNonEvmActivityItems,
  selectNonEvmTransactionsForActivity,
  selectEvmAddress,
} from './activity';

const typedMockState = mockState as unknown as MultichainAccountsState;

type NonEvmTransactionsMap =
  MultichainTransactionsControllerState['nonEvmTransactions'];

function buildState(
  nonEvmTransactions: NonEvmTransactionsMap,
  tokenScanCache?: Record<
    string,
    {
      data?: {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        result_type?: string;
      };
    }
  >,
): MetaMaskReduxState {
  const baseState = structuredClone(mockState);

  return {
    ...baseState,
    metamask: {
      ...baseState.metamask,
      nonEvmTransactions,
      enabledNetworkMap: {
        solana: { [MultichainNetworks.SOLANA]: true },
      },
      tokenScanCache: tokenScanCache ?? {},
    },
  } as unknown as MetaMaskReduxState;
}

describe('selectNonEvmTransactionsForActivity', () => {
  it('filters malicious non-EVM token transactions', () => {
    const maliciousTx = {
      id: 'bad-tx',
      chain: MultichainNetworks.SOLANA,
      from: [
        {
          asset: {
            fungible: true,
            type: `${MultichainNetworks.SOLANA}/token:BadMint111`,
          },
        },
      ],
      to: [],
    } as unknown as Transaction;
    const benignTx = {
      id: 'good-tx',
      chain: MultichainNetworks.SOLANA,
      from: [
        {
          asset: {
            fungible: true,
            type: `${MultichainNetworks.SOLANA}/token:GoodMint222`,
          },
        },
      ],
      to: [],
    } as unknown as Transaction;

    const state = buildState(
      {
        [mockState.metamask.internalAccounts.selectedAccount]: {
          [MultichainNetworks.SOLANA]: {
            transactions: [maliciousTx, benignTx],
            next: null,
            lastUpdated: 0,
          },
        },
      },
      {
        [generateTokenCacheKey(MultichainNetworks.SOLANA, 'BadMint111')]: {
          data: {
            // eslint-disable-next-line @typescript-eslint/naming-convention
            result_type: 'Malicious',
          },
        },
      },
    ) as unknown as MetaMaskReduxState & MultichainAccountsState;

    expect(selectNonEvmTransactionsForActivity(state)).toEqual([benignTx]);
  });
});

describe('selectNonEvmActivityItems', () => {
  const solanaAddress = '8FnX3xo2yYw3EUE6w3nQA4GfXGS9wpK6oj3veJpbFzLo';
  const solanaTxId =
    '3r2jec1giywQcMg1rLx48QPF2JDkr7i916j2eTcBEGoHmf7jhYugBRRkWTe5gBKJ4yMHHqZSLA6DSMv7uDGv7ra9';

  const solanaSendTransaction = {
    id: solanaTxId,
    chain: MultichainNetworks.SOLANA,
    account: MOCK_ACCOUNT_SOLANA_MAINNET.id,
    status: TransactionStatus.Confirmed,
    timestamp: 1784777693,
    type: TransactionType.Send,
    from: [
      {
        address: solanaAddress,
        asset: {
          fungible: true,
          type: `${MultichainNetworks.SOLANA}/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
          unit: 'USDC',
          amount: '0.038467',
        },
      },
    ],
    to: [{ address: 'to-address', asset: null }],
    fees: [],
    events: [],
  } as unknown as Transaction;

  it('reclassifies cross-chain non-EVM sends matched in bridge history as bridges', () => {
    const state = structuredClone(
      typedMockState,
    ) as unknown as MetaMaskReduxState & MultichainAccountsState;

    state.metamask.internalAccounts.selectedAccount =
      MOCK_ACCOUNT_SOLANA_MAINNET.id;
    state.metamask.internalAccounts.accounts = {
      ...state.metamask.internalAccounts.accounts,
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
        ...MOCK_ACCOUNT_SOLANA_MAINNET,
        address: solanaAddress,
      },
    };
    state.metamask.accountTree.wallets[
      'entropy:01JKAF3DSGM3AB87EM9N0K41AJ'
    ].groups['entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0'].accounts.push(
      MOCK_ACCOUNT_SOLANA_MAINNET.id,
    );
    state.metamask.nonEvmTransactions = {
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
        [MultichainNetworks.SOLANA]: {
          transactions: [solanaSendTransaction],
          next: null,
          lastUpdated: 0,
        },
      },
    };
    state.metamask.enabledNetworkMap = {
      solana: { [MultichainNetworks.SOLANA]: true },
    };
    (
      state.metamask as MetaMaskReduxState['metamask'] & {
        txHistory: Record<string, BridgeHistoryItem>;
      }
    ).txHistory = {
      [solanaTxId]: {
        account: solanaAddress,
        quote: {
          srcChainId: MultichainNetworks.SOLANA,
          destChainId: 8453,
          srcTokenAmount: '4912640',
          destTokenAmount: '38467',
          srcAsset: {
            assetId: `${MultichainNetworks.SOLANA}/slip44:501`,
            decimals: 9,
            symbol: 'SOL',
          },
          destAsset: {
            assetId:
              'eip155:8453/token:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
            decimals: 6,
            symbol: 'USDC',
          },
        },
        status: {
          status: StatusTypes.COMPLETE,
          srcChain: { txHash: solanaTxId },
          destChain: { amount: '38467' },
        },
      } as unknown as BridgeHistoryItem,
    };

    const [activity] = selectNonEvmActivityItems(state);

    expect(activity.type).toBe('bridge');
    expect(activity.data).toMatchObject({
      sourceToken: {
        symbol: 'SOL',
        direction: 'out',
        assetId: `${MultichainNetworks.SOLANA}/slip44:501`,
      },
      destinationToken: {
        symbol: 'USDC',
        direction: 'in',
        assetId: 'eip155:8453/token:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
      },
    });
  });

  it('hides a Solana source transaction represented by its MetaMask Pay transaction', () => {
    const state = structuredClone(
      typedMockState,
    ) as unknown as MetaMaskReduxState & MultichainAccountsState;
    state.metamask.internalAccounts.selectedAccount =
      MOCK_ACCOUNT_SOLANA_MAINNET.id;
    state.metamask.internalAccounts.accounts = {
      ...state.metamask.internalAccounts.accounts,
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
        ...MOCK_ACCOUNT_SOLANA_MAINNET,
        address: solanaAddress,
      },
    };
    state.metamask.accountTree.wallets[
      'entropy:01JKAF3DSGM3AB87EM9N0K41AJ'
    ].groups['entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0'].accounts.push(
      MOCK_ACCOUNT_SOLANA_MAINNET.id,
    );
    state.metamask.nonEvmTransactions = {
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
        [MultichainNetworks.SOLANA]: {
          transactions: [solanaSendTransaction],
          next: null,
          lastUpdated: 0,
        },
      },
    };
    state.metamask.enabledNetworkMap = {
      solana: { [MultichainNetworks.SOLANA]: true },
    };
    state.metamask.transactions = [
      {
        chainId: '0x1',
        id: 'parent-transaction-id',
        metamaskPay: {
          sourceHash: solanaTxId,
        },
        networkClientId: 'mainnet',
        status: EvmTransactionStatus.submitted,
        txParams: { from: selectEvmAddress(state) },
        type: EvmTransactionType.perpsDeposit,
      } as unknown as TransactionMeta,
    ];

    expect(selectNonEvmActivityItems(state)).toEqual([]);
  });

  it('keeps unmatched non-EVM sends classified as sends', () => {
    const state = structuredClone(
      typedMockState,
    ) as unknown as MetaMaskReduxState & MultichainAccountsState;

    state.metamask.internalAccounts.selectedAccount =
      MOCK_ACCOUNT_SOLANA_MAINNET.id;
    state.metamask.internalAccounts.accounts = {
      ...state.metamask.internalAccounts.accounts,
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
        ...MOCK_ACCOUNT_SOLANA_MAINNET,
        address: solanaAddress,
      },
    };
    state.metamask.accountTree.wallets[
      'entropy:01JKAF3DSGM3AB87EM9N0K41AJ'
    ].groups['entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0'].accounts.push(
      MOCK_ACCOUNT_SOLANA_MAINNET.id,
    );
    state.metamask.nonEvmTransactions = {
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
        [MultichainNetworks.SOLANA]: {
          transactions: [solanaSendTransaction],
          next: null,
          lastUpdated: 0,
        },
      },
    };
    state.metamask.enabledNetworkMap = {
      solana: { [MultichainNetworks.SOLANA]: true },
    };

    const [activity] = selectNonEvmActivityItems(state);

    expect(activity.type).toBe('send');
    expect(activity.data).toMatchObject({
      token: {
        symbol: 'USDC',
        direction: 'out',
      },
    });
  });
});

describe('selectEvmAddress', () => {
  const { internalAccounts } = typedMockState.metamask;
  const evmAddressInGroup =
    internalAccounts.accounts[internalAccounts.selectedAccount].address;

  it('returns the EVM address from the selected account group when an EVM account is globally selected', () => {
    expect(selectEvmAddress(typedMockState)).toBe(evmAddressInGroup);
  });

  it('returns the EVM address from the selected account group when a non-EVM account is globally selected', () => {
    const state = structuredClone(typedMockState);

    state.metamask.internalAccounts.selectedAccount =
      MOCK_ACCOUNT_SOLANA_MAINNET.id;
    state.metamask.internalAccounts.accounts = {
      ...state.metamask.internalAccounts.accounts,
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: MOCK_ACCOUNT_SOLANA_MAINNET,
    };
    state.metamask.accountTree.wallets[
      'entropy:01JKAF3DSGM3AB87EM9N0K41AJ'
    ].groups['entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0'].accounts.push(
      MOCK_ACCOUNT_SOLANA_MAINNET.id,
    );

    expect(selectEvmAddress(state)).toBe(evmAddressInGroup);
  });

  it('returns undefined when the selected account group has no EVM account', () => {
    const state = structuredClone(typedMockState);

    state.metamask.selectedAccountGroup =
      'entropy:01JKAF3PJ247KAM6C03G5Q0NP8/0';
    state.metamask.internalAccounts.selectedAccount =
      MOCK_ACCOUNT_SOLANA_MAINNET.id;
    state.metamask.internalAccounts.accounts = {
      [MOCK_ACCOUNT_SOLANA_MAINNET.id]: MOCK_ACCOUNT_SOLANA_MAINNET,
    } as typeof state.metamask.internalAccounts.accounts;
    state.metamask.accountTree.wallets[
      'entropy:01JKAF3PJ247KAM6C03G5Q0NP8'
    ].groups['entropy:01JKAF3PJ247KAM6C03G5Q0NP8/0'].accounts = [
      MOCK_ACCOUNT_SOLANA_MAINNET.id,
    ];

    expect(selectEvmAddress(state)).toBeUndefined();
  });
});

describe('selectLocalTransactions', () => {
  const MONEY_ACCOUNT_ADDRESS = '0x9f8f72aa9304c8b593d555f12ef6589cc3a579a2';
  const PRIMARY_HD_KEYRING_ID = '01JKAF3DSGM3AB87EM9N0K41AJ';

  function buildMoneyAccountTransaction(
    overrides: Partial<TransactionMeta> = {},
  ): TransactionMeta {
    return {
      id: 'money-account-tx',
      chainId: '0x1',
      networkClientId: 'mainnet',
      status: EvmTransactionStatus.confirmed,
      time: 1,
      type: EvmTransactionType.batch,
      txParams: {
        from: MONEY_ACCOUNT_ADDRESS,
        to: MONEY_ACCOUNT_ADDRESS,
        nonce: '0x77',
        value: '0x0',
      },
      nestedTransactions: [
        { type: EvmTransactionType.tokenMethodApprove },
        { type: EvmTransactionType.moneyAccountDeposit },
      ],
      ...overrides,
    } as TransactionMeta;
  }

  function buildStateWithMoneyAccount(transaction: TransactionMeta) {
    const state = structuredClone(typedMockState) as MultichainAccountsState & {
      metamask: {
        transactions?: TransactionMeta[];
        moneyAccounts?: Record<
          string,
          {
            address: string;
            options: { entropy: { type: 'mnemonic'; id: string } };
          }
        >;
      };
    };

    state.metamask.transactions = [transaction];
    state.metamask.moneyAccounts = {
      'money-account-1': {
        address: MONEY_ACCOUNT_ADDRESS,
        options: {
          entropy: { type: 'mnemonic', id: PRIMARY_HD_KEYRING_ID },
        },
      },
    };

    return state as Parameters<typeof selectLocalTransactions>[0];
  }

  it('includes money-account transactions sent from the money account', () => {
    const state = buildStateWithMoneyAccount(buildMoneyAccountTransaction());

    const groups = selectLocalTransactions(state);

    expect(
      groups.some(
        (group) => group.initialTransaction.id === 'money-account-tx',
      ),
    ).toBe(true);
  });

  it('includes a money-account deposit that shares the hash of its second-leg required transaction', () => {
    const hash =
      '0x8c79f16f9cf2941fc9bf8b5c51d5a75b294d55091c223104a4d400d34cf5171c';
    const secondLeg = buildMoneyAccountTransaction({
      id: 'second-leg-tx',
      hash,
      time: 2,
    });
    const state = buildStateWithMoneyAccount(
      buildMoneyAccountTransaction({
        hash,
        requiredTransactionIds: [secondLeg.id],
      }),
    );
    state.metamask.transactions = [
      ...(state.metamask.transactions ?? []),
      secondLeg,
    ];

    const groupIds = selectLocalTransactions(state).map(
      (group) => group.initialTransaction.id,
    );

    expect(groupIds).toStrictEqual(['money-account-tx']);
  });

  it('excludes non-money transactions sent from the money account', () => {
    const state = buildStateWithMoneyAccount(
      buildMoneyAccountTransaction({
        type: EvmTransactionType.simpleSend,
        nestedTransactions: undefined,
      }),
    );

    const groups = selectLocalTransactions(state);

    expect(
      groups.some(
        (group) => group.initialTransaction.id === 'money-account-tx',
      ),
    ).toBe(false);
  });

  it('does not group money-account transactions with selected-account transactions that share a nonce', () => {
    const selectedAddress =
      typedMockState.metamask.internalAccounts.accounts[
        typedMockState.metamask.internalAccounts.selectedAccount
      ].address;

    const moneyAccountTx = buildMoneyAccountTransaction({
      id: 'money-account-tx',
      time: 2,
      txParams: {
        from: MONEY_ACCOUNT_ADDRESS,
        to: MONEY_ACCOUNT_ADDRESS,
        nonce: '0x77',
        value: '0x0',
      },
    });

    const selectedAccountTx = {
      id: 'selected-account-tx',
      chainId: '0x1',
      networkClientId: 'mainnet',
      status: EvmTransactionStatus.confirmed,
      time: 1,
      type: EvmTransactionType.simpleSend,
      txParams: {
        from: selectedAddress,
        to: selectedAddress,
        nonce: '0x77',
        value: '0x1',
      },
    } as TransactionMeta;

    const state = buildStateWithMoneyAccount(moneyAccountTx);
    state.metamask.transactions = [moneyAccountTx, selectedAccountTx];

    const groups = selectLocalTransactions(state);

    expect(groups).toHaveLength(2);
    expect(
      groups.map((group) => group.initialTransaction.id).sort(),
    ).toStrictEqual(['money-account-tx', 'selected-account-tx']);
    expect(groups.every((group) => group.transactions.length === 1)).toBe(true);
  });

  it('excludes money-account transactions when another SRP account group is selected', () => {
    const state = buildStateWithMoneyAccount(buildMoneyAccountTransaction());
    const otherEntropyWalletId = 'entropy:01JKAF3PJ247KAM6C03G5Q0NP8';
    const otherEntropyGroupId = `${otherEntropyWalletId}/0`;
    const otherAccountId = MOCK_ACCOUNT_SOLANA_MAINNET.id;

    // Point selection at a different entropy wallet's group with an EVM account
    // so selectEvmAddress still resolves, but money-account ownership does not.
    const otherEvmAccount = {
      ...typedMockState.metamask.internalAccounts.accounts[
        typedMockState.metamask.internalAccounts.selectedAccount
      ],
      id: 'other-srp-evm-account',
      address: '0x1111111111111111111111111111111111111111',
      options: {
        ...typedMockState.metamask.internalAccounts.accounts[
          typedMockState.metamask.internalAccounts.selectedAccount
        ].options,
        entropySource: '01JKAF3PJ247KAM6C03G5Q0NP8',
      },
    };

    state.metamask.selectedAccountGroup = otherEntropyGroupId as never;
    state.metamask.internalAccounts.selectedAccount = otherEvmAccount.id;
    state.metamask.internalAccounts.accounts = {
      ...state.metamask.internalAccounts.accounts,
      [otherEvmAccount.id]: otherEvmAccount,
      [otherAccountId]: MOCK_ACCOUNT_SOLANA_MAINNET,
    } as typeof state.metamask.internalAccounts.accounts;

    state.metamask.accountTree.wallets[otherEntropyWalletId as never] = {
      id: otherEntropyWalletId,
      type: 'entropy',
      groups: {
        [otherEntropyGroupId]: {
          id: otherEntropyGroupId,
          type: 'multichain-account',
          accounts: [otherEvmAccount.id],
          metadata: {
            name: 'Other SRP Account',
            entropy: { groupIndex: 0 },
            pinned: false,
            hidden: false,
          },
        },
      },
      metadata: {
        name: 'Other Wallet',
        entropy: { id: '01JKAF3PJ247KAM6C03G5Q0NP8' },
      },
    } as never;

    const groups = selectLocalTransactions(state);

    expect(
      groups.some(
        (group) => group.initialTransaction.id === 'money-account-tx',
      ),
    ).toBe(false);
  });

  describe('when a funding account is known', () => {
    const LEDGER_ACCOUNT_ID = '15e69915-2a1a-4019-93b3-916e11fd432f';
    const LEDGER_ADDRESS = '0xc42edfcc21ed14dda456aa0756c153f7985d8813';
    const LEDGER_GROUP_ID = `keyring:Ledger Hardware/${LEDGER_ADDRESS}`;

    function buildFundedDepositState(
      payer = '0xC42EDFCC21ED14DDA456AA0756C153F7985D8813',
      overrides: Partial<TransactionMeta> = {},
    ) {
      const fundingTx = {
        id: 'funding-tx',
        chainId: '0x1',
        networkClientId: 'mainnet',
        status: EvmTransactionStatus.confirmed,
        time: 1,
        type: EvmTransactionType.simpleSend,
        txParams: { from: payer, nonce: '0x5', value: '0x0' },
      } as TransactionMeta;
      const depositTx = buildMoneyAccountTransaction({
        time: 2,
        requiredTransactionIds: [fundingTx.id],
        ...overrides,
      });
      const state = buildStateWithMoneyAccount(depositTx);
      state.metamask.transactions = [fundingTx, depositTx];
      return state;
    }

    function selectLedger(state: ReturnType<typeof buildFundedDepositState>) {
      state.metamask.selectedAccountGroup = LEDGER_GROUP_ID as never;
      state.metamask.internalAccounts.selectedAccount = LEDGER_ACCOUNT_ID;
    }

    function getGroupIds(state: ReturnType<typeof buildFundedDepositState>) {
      return selectLocalTransactions(state).map(
        (group) => group.initialTransaction.id,
      );
    }

    it('shows the deposit in the hardware account activity', () => {
      const state = buildFundedDepositState();
      selectLedger(state);

      expect(getGroupIds(state)).toStrictEqual(['money-account-tx']);
    });

    it('hides the deposit from the money account SRP account activity', () => {
      const state = buildFundedDepositState();

      expect(getGroupIds(state)).toStrictEqual([]);
    });

    it('uses the Pay account override before funding transactions exist', () => {
      const state = buildStateWithMoneyAccount(
        buildMoneyAccountTransaction({
          status: EvmTransactionStatus.approved,
        }),
      );
      (
        state.metamask as unknown as {
          transactionData: Record<string, { accountOverride: string }>;
        }
      ).transactionData = {
        'money-account-tx': { accountOverride: LEDGER_ACCOUNT_ID },
      };

      const ledgerState = structuredClone(state);
      selectLedger(ledgerState);

      expect(getGroupIds(state)).toStrictEqual([]);
      expect(getGroupIds(ledgerState)).toStrictEqual(['money-account-tx']);
    });

    it('keeps the SRP rule when the payer is in the money account SRP', () => {
      const secondSrpAccountAddress =
        '0xec1adf982415d2ef5ec55899b9bfb8bc0f29251b';
      const state = buildFundedDepositState(secondSrpAccountAddress);
      const ledgerState = structuredClone(state);
      selectLedger(ledgerState);

      expect(getGroupIds(state)).toStrictEqual(['money-account-tx']);
      expect(getGroupIds(ledgerState)).toStrictEqual([]);
    });

    it('keeps the SRP rule when the payer is no longer in the wallet', () => {
      const state = buildFundedDepositState(
        '0x2222222222222222222222222222222222222222',
      );

      expect(getGroupIds(state)).toStrictEqual(['money-account-tx']);
    });

    it('does not route deposits by the persisted Pay account override', () => {
      const state = buildStateWithMoneyAccount(
        buildMoneyAccountTransaction({
          metamaskPay: { accountOverride: LEDGER_ACCOUNT_ID },
        }),
      );
      const ledgerState = structuredClone(state);
      selectLedger(ledgerState);

      expect(getGroupIds(state)).toStrictEqual(['money-account-tx']);
      expect(getGroupIds(ledgerState)).toStrictEqual([]);
    });

    describe('withdrawals', () => {
      // transfer(to, 5 mUSD)
      const encodeTransfer = (to: string) =>
        `0xa9059cbb${to.slice(2).padStart(64, '0')}${'4c4b40'.padStart(64, '0')}`;

      function buildWithdrawState(
        transferTo: string,
        overrides: Partial<TransactionMeta> = {},
      ) {
        return buildStateWithMoneyAccount(
          buildMoneyAccountTransaction({
            nestedTransactions: [
              { type: EvmTransactionType.moneyAccountWithdraw },
              {
                type: EvmTransactionType.tokenMethodTransfer,
                data: encodeTransfer(transferTo),
              },
            ] as TransactionMeta['nestedTransactions'],
            ...overrides,
          }),
        );
      }

      function expectOnlyInLedgerActivity(
        state: ReturnType<typeof buildWithdrawState>,
      ) {
        const ledgerState = structuredClone(state);
        selectLedger(ledgerState);

        expect(getGroupIds(state)).toStrictEqual([]);
        expect(getGroupIds(ledgerState)).toStrictEqual(['money-account-tx']);
      }

      it('shows a pending withdrawal only in the recipient hardware account activity', () => {
        const state = buildWithdrawState(MONEY_ACCOUNT_ADDRESS, {
          status: EvmTransactionStatus.approved,
        });
        (
          state.metamask as unknown as {
            transactionData: Record<string, { accountOverride: string }>;
          }
        ).transactionData = {
          'money-account-tx': { accountOverride: LEDGER_ACCOUNT_ID },
        };

        expectOnlyInLedgerActivity(state);
      });

      it('shows a finalized withdrawal only in the recipient hardware account activity', () => {
        const state = buildWithdrawState(MONEY_ACCOUNT_ADDRESS, {
          metamaskPay: { accountOverride: LEDGER_ACCOUNT_ID },
        });

        expectOnlyInLedgerActivity(state);
      });

      it('falls back to the nested transfer recipient without an account override', () => {
        expectOnlyInLedgerActivity(buildWithdrawState(LEDGER_ADDRESS));
      });

      it('keeps the SRP rule when the recipient is unknown', () => {
        const state = buildWithdrawState(MONEY_ACCOUNT_ADDRESS);
        const ledgerState = structuredClone(state);
        selectLedger(ledgerState);

        expect(getGroupIds(state)).toStrictEqual(['money-account-tx']);
        expect(getGroupIds(ledgerState)).toStrictEqual([]);
      });
    });
  });

  it('filters out legacy transactions with no top-level chainId', () => {
    const selectedAddress =
      typedMockState.metamask.internalAccounts.accounts[
        typedMockState.metamask.internalAccounts.selectedAccount
      ].address.toLowerCase();

    function buildLegacyTransaction(): TransactionMeta {
      const { chainId: _omitted, ...txWithoutChainId } = {
        id: 'legacy-tx',
        chainId: '0x1',
        networkClientId: 'mainnet',
        status: EvmTransactionStatus.failed,
        time: 1,
        type: EvmTransactionType.simpleSend,
        txParams: {
          from: selectedAddress,
          to: selectedAddress,
          nonce: '0x1',
          value: '0x1',
          chainId: '0x1',
          gas: '0x5208',
          gasPrice: '0x3b9aca00',
        },
        metamaskNetworkId: '1',
      };
      // @ts-expect-error Legacy transaction missing required chainId field
      return txWithoutChainId;
    }

    const normalTx: TransactionMeta = {
      id: 'normal-tx',
      chainId: '0x1',
      networkClientId: 'mainnet',
      status: EvmTransactionStatus.confirmed,
      time: 2,
      type: EvmTransactionType.simpleSend,
      txParams: {
        from: selectedAddress,
        to: selectedAddress,
        nonce: '0x2',
        value: '0x2',
        chainId: '0x1',
      },
    };

    function buildStateWithTransactions(
      transactions: TransactionMeta[],
    ): Parameters<typeof selectLocalActivityItems>[0] {
      const state = structuredClone(typedMockState);
      // @ts-expect-error Adding transactions property to mock state for test
      state.metamask.transactions = transactions;
      // @ts-expect-error Mock state structure differs from full selector state
      return state;
    }

    const state = buildStateWithTransactions([
      buildLegacyTransaction(),
      normalTx,
    ]);

    expect(() => selectLocalActivityItems(state)).not.toThrow();

    const groups = selectLocalTransactions(state);
    expect(groups).toHaveLength(1);
    expect(groups[0].initialTransaction.id).toBe('normal-tx');
  });
});
