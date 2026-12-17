import {
  AccountGroupId,
  AccountWalletType,
  AccountGroupType,
  AccountWalletId,
} from '@metamask/account-api';
import { AccountGroupObject } from '@metamask/account-tree-controller';

import { KeyringTypes } from '@metamask/keyring-controller';

import mockState from '../../../test/data/mock-state.json';
import { createMockInternalAccount } from '../../../test/jest/mocks';

import { MultichainNetworkConfigurationsByChainIdState } from '../../../shared/lib/selectors/networks';
import {
  getAccountListStats,
  getAccountTree,
  getAllAccountGroups,
  getAccountGroupWithInternalAccounts,
  getCaip25IdByAccountGroupAndScope,
  getInternalAccountByGroupAndCaip,
  getInternalAccountBySelectedAccountGroupAndCaip,
  getInternalAccountsFromGroupById,
  getMultichainAccountGroupById,
  getMultichainAccountGroups,
  getMultichainAccountsToScopesMap,
  getSingleAccountGroups,
  getMultichainAccountsByWalletId,
  getSelectedAccountGroup,
  getWalletIdAndNameByAccountAddress,
  getWalletsWithAccounts,
  getNetworkAddressCount,
  getWallet,
  getAccountGroupsByAddress,
  getInternalAccountListSpreadByScopesByGroupId,
  getIconSeedAddressByAccountGroupId,
  getDefaultScopeAndAddressByAccountGroupId,
  getIconSeedAddressesByAccountGroups,
  getNormalizedGroupsMetadata,
  selectAccountGroupNameByAddress,
} from './account-tree';
import { MultichainAccountsState } from './account-tree.types';
import {
  createMockMultichainAccountsState,
  createEmptyState,
} from './test-utils';

describe('Multichain Accounts Selectors', () => {
  // Get properly typed mockState (we know it conforms to the interface structure)
  const typedMockState = mockState as unknown as MultichainAccountsState &
    MultichainNetworkConfigurationsByChainIdState;

  // Test data constants
  const ENTROPY_WALLET_1_ID = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ';

  const ENTROPY_GROUP_1_ID = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0';
  const ENTROPY_GROUP_2_ID = 'entropy:01JKAF3PJ247KAM6C03G5Q0NP8/0';
  const LEDGER_GROUP_ID =
    'keyring:Ledger Hardware/0xc42edfcc21ed14dda456aa0756c153f7985d8813';

  const ACCOUNT_1_ID = 'cf8dace4-9439-4bd4-b3a8-88c821c8fcb3';
  const ACCOUNT_2_ID = '07c2cfec-36c9-46c4-8115-3836d3ac9047';

  const ACCOUNT_1_ADDRESS = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';
  const ACCOUNT_2_ADDRESS = '0xec1adf982415d2ef5ec55899b9bfb8bc0f29251b';
  const ACCOUNT_3_ADDRESS = '0xeb9e64b93097bc15f01f13eae97015c57ab64823';

  const EIP155_MAINNET_SCOPE = 'eip155:0';
  const SOLANA_MAINNET_SCOPE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

  const createStateWithMissingInternalAccount = (): MultichainAccountsState =>
    createMockMultichainAccountsState(
      {
        wallets: {
          'entropy:test': {
            id: 'entropy:test' as const,
            type: AccountWalletType.Entropy as const,
            status: 'ready',
            groups: {
              'entropy:test/0': {
                id: 'entropy:test/0' as const,
                type: AccountGroupType.MultichainAccount as const,
                status: 'uninitialized',
                accounts: ['missing-account-id'] as [string, ...string[]],
                metadata: {
                  name: 'Test',
                  entropy: { groupIndex: 0 },
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
            },
            metadata: {
              name: 'Test Wallet',
              entropy: { id: 'test' },
            },
          },
        },
      },
      {
        accounts: {},
        selectedAccount: '',
      },
      {
        networkConfigurationsByChainId:
          typedMockState.metamask.networkConfigurationsByChainId,
        multichainNetworkConfigurationsByChainId:
          typedMockState.metamask.multichainNetworkConfigurationsByChainId,
      },
      'entropy:test/0' as AccountGroupId,
    );

  const createStateWithoutMultichain = (): MultichainAccountsState =>
    createMockMultichainAccountsState(
      {
        wallets: {
          'keyring:Test': {
            id: 'keyring:Test' as const,
            type: AccountWalletType.Keyring as const,
            status: 'ready',
            groups: {
              'keyring:Test/address': {
                id: 'keyring:Test/address' as const,
                type: AccountGroupType.SingleAccount as const,
                accounts: ['account1'] as [string],
                metadata: {
                  name: 'Test',
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
            },
            metadata: {
              name: 'Test Keyring',
              keyring: { type: KeyringTypes.hd },
            },
          },
        },
      },
      {
        accounts: {},
        selectedAccount: '',
      },
      {
        networkConfigurationsByChainId:
          typedMockState.metamask.networkConfigurationsByChainId,
        multichainNetworkConfigurationsByChainId:
          typedMockState.metamask.multichainNetworkConfigurationsByChainId,
      },
      'keyring:Test/address' as AccountGroupId,
    );

  // Helper to create state with mixed existing and missing accounts
  const createStateWithMixedAccounts = (): MultichainAccountsState &
    MultichainNetworkConfigurationsByChainIdState =>
    createMockMultichainAccountsState(
      {
        wallets: {
          'entropy:test': {
            id: 'entropy:test' as const,
            type: AccountWalletType.Entropy as const,
            status: 'ready',
            groups: {
              'entropy:test/0': {
                id: 'entropy:test/0' as const,
                type: AccountGroupType.MultichainAccount as const,
                status: 'uninitialized',
                accounts: ['existing-account', 'missing-account'] as [
                  string,
                  ...string[],
                ],
                metadata: {
                  name: 'Test',
                  entropy: { groupIndex: 0 },
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
            },
            metadata: {
              name: 'Test Wallet',
              entropy: { id: 'test' },
            },
          },
        },
      },
      {
        ...typedMockState.metamask.internalAccounts,
        accounts: {
          ...typedMockState.metamask.internalAccounts.accounts,
          'existing-account': createMockInternalAccount({
            id: 'existing-account',
            name: 'Test Account',
            address: '0x123',
          }),
        },
      },
      {
        networkConfigurationsByChainId:
          typedMockState.metamask.networkConfigurationsByChainId,
        multichainNetworkConfigurationsByChainId:
          typedMockState.metamask.multichainNetworkConfigurationsByChainId,
      },
      'entropy:test/0' as AccountGroupId,
    );

  // Helper to create state with no matching accounts
  const createStateWithNoMatchingAccounts = (): MultichainAccountsState &
    MultichainNetworkConfigurationsByChainIdState =>
    createMockMultichainAccountsState(
      {
        wallets: {
          'entropy:test': {
            id: 'entropy:test' as const,
            type: AccountWalletType.Entropy as const,
            status: 'ready',
            groups: {
              'entropy:test/0': {
                id: 'entropy:test/0' as const,
                type: AccountGroupType.MultichainAccount as const,
                status: 'uninitialized',
                accounts: ['missing-account-1', 'missing-account-2'] as [
                  string,
                  ...string[],
                ],
                metadata: {
                  name: 'Test',
                  entropy: { groupIndex: 0 },
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
            },
            metadata: {
              name: 'Test Wallet',
              entropy: { id: 'test' },
            },
          },
        },
      },
      {
        accounts: {},
        selectedAccount: '',
      },
      {
        networkConfigurationsByChainId:
          typedMockState.metamask.networkConfigurationsByChainId,
        multichainNetworkConfigurationsByChainId:
          typedMockState.metamask.multichainNetworkConfigurationsByChainId,
      },
      'entropy:test/0' as AccountGroupId,
    );

  describe('getAccountTree', () => {
    it('returns the account tree', () => {
      const result = getAccountTree(typedMockState);

      expect(result).toStrictEqual(mockState.metamask.accountTree);
    });
  });

  describe('getWalletsWithAccounts', () => {
    it('filters out account IDs that have no matching entry in internalAccounts (state corruption)', () => {
      // Inject a stale/orphaned account ID into an existing group to simulate corruption
      const corruptedState = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            ...typedMockState.metamask.accountTree,
            wallets: {
              ...typedMockState.metamask.accountTree.wallets,
              [ENTROPY_WALLET_1_ID]: {
                ...typedMockState.metamask.accountTree.wallets[
                  ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                ],
                groups: {
                  [ENTROPY_GROUP_1_ID]: {
                    ...typedMockState.metamask.accountTree.wallets[
                      ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                    ].groups[ENTROPY_GROUP_1_ID],
                    accounts: [
                      ACCOUNT_1_ID,
                      'stale-orphaned-account-id-that-does-not-exist',
                    ],
                  },
                },
              },
            },
          },
        },
      } as unknown as typeof typedMockState;

      expect(() => getWalletsWithAccounts(corruptedState)).not.toThrow();
      const result = getWalletsWithAccounts(corruptedState);
      const accounts =
        result[ENTROPY_WALLET_1_ID]?.groups[ENTROPY_GROUP_1_ID]?.accounts;
      // Orphaned account ID must be filtered out; only the valid account remains
      expect(accounts).toHaveLength(1);
      expect(accounts?.[0].id).toBe(ACCOUNT_1_ID);
    });

    it('filters out null and undefined entries in group.accounts (persisted corrupt state)', () => {
      // Simulate AccountTreeController state where undefined was serialized to null
      // (JSON.stringify([undefined]) === '[null]') or where a transient undefined
      // account ID was persisted before cleanup.
      const stateWithNullAccountId = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            ...typedMockState.metamask.accountTree,
            wallets: {
              ...typedMockState.metamask.accountTree.wallets,
              [ENTROPY_WALLET_1_ID]: {
                ...typedMockState.metamask.accountTree.wallets[
                  ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                ],
                groups: {
                  [ENTROPY_GROUP_1_ID]: {
                    ...typedMockState.metamask.accountTree.wallets[
                      ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                    ].groups[ENTROPY_GROUP_1_ID],
                    accounts: [ACCOUNT_1_ID, null] as unknown as [
                      string,
                      ...string[],
                    ],
                  },
                },
              },
            },
          },
        },
      } as unknown as typeof typedMockState;

      expect(() =>
        getWalletsWithAccounts(stateWithNullAccountId),
      ).not.toThrow();
      const result = getWalletsWithAccounts(stateWithNullAccountId);
      const accounts =
        result[ENTROPY_WALLET_1_ID]?.groups[ENTROPY_GROUP_1_ID]?.accounts;
      expect(accounts).toHaveLength(1);
      expect(accounts?.[0].id).toBe(ACCOUNT_1_ID);
      expect(accounts?.every((a) => a.type !== undefined)).toBe(true);
    });

    it('returns wallets with accounts and their metadata', () => {
      const result = getWalletsWithAccounts(typedMockState);

      expect(result).toStrictEqual({
        'entropy:01JKAF3DSGM3AB87EM9N0K41AJ': {
          id: 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ',
          type: 'entropy',
          groups: {
            'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0': {
              id: 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0',
              type: 'multichain-account',
              accounts: [
                {
                  active: false,
                  address: '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
                  balance: '0x346ba7725f412cbfdb',
                  id: 'cf8dace4-9439-4bd4-b3a8-88c821c8fcb3',
                  pinned: false,
                  hidden: false,
                  metadata: {
                    importTime: 0,
                    keyring: {
                      type: 'HD Key Tree',
                    },
                    name: 'Test Account',
                  },
                  methods: [
                    'personal_sign',
                    'eth_signTransaction',
                    'eth_signTypedData_v1',
                    'eth_signTypedData_v3',
                    'eth_signTypedData_v4',
                  ],
                  options: {
                    entropySource: '01JKAF3DSGM3AB87EM9N0K41AJ',
                  },
                  scopes: ['eip155:0'],
                  type: 'eip155:eoa',
                },
                {
                  active: false,
                  address: '0xec1adf982415d2ef5ec55899b9bfb8bc0f29251b',
                  balance: '0x0',
                  id: '07c2cfec-36c9-46c4-8115-3836d3ac9047',
                  pinned: false,
                  hidden: false,
                  metadata: {
                    importTime: 0,
                    keyring: {
                      type: 'HD Key Tree',
                    },
                    name: 'Test Account 2',
                  },
                  methods: [
                    'personal_sign',
                    'eth_signTransaction',
                    'eth_signTypedData_v1',
                    'eth_signTypedData_v3',
                    'eth_signTypedData_v4',
                  ],
                  options: {
                    entropySource: '01JKAF3DSGM3AB87EM9N0K41AJ',
                  },
                  scopes: ['eip155:0'],
                  type: 'eip155:eoa',
                },
              ],
              metadata: {
                name: 'Account 1',
                entropy: {
                  groupIndex: 0,
                },
                pinned: false,
                hidden: false,
                lastSelected: 0,
              },
            },
          },
          metadata: {
            name: 'Wallet 1',
            entropy: {
              id: '01JKAF3DSGM3AB87EM9N0K41AJ',
            },
          },
        },
        'entropy:01JKAF3PJ247KAM6C03G5Q0NP8': {
          id: 'entropy:01JKAF3PJ247KAM6C03G5Q0NP8',
          type: 'entropy',
          groups: {
            'entropy:01JKAF3PJ247KAM6C03G5Q0NP8/0': {
              id: 'entropy:01JKAF3PJ247KAM6C03G5Q0NP8/0',
              type: 'multichain-account',
              accounts: [
                {
                  active: false,
                  address: '0xeb9e64b93097bc15f01f13eae97015c57ab64823',
                  balance: '0x0',
                  id: '784225f4-d30b-4e77-a900-c8bbce735b88',
                  pinned: false,
                  hidden: false,
                  metadata: {
                    importTime: 0,
                    keyring: {
                      type: 'HD Key Tree',
                    },
                    name: 'Test Account 3',
                  },
                  methods: [
                    'personal_sign',
                    'eth_signTransaction',
                    'eth_signTypedData_v1',
                    'eth_signTypedData_v3',
                    'eth_signTypedData_v4',
                  ],
                  options: {
                    entropySource: '01JKAF3PJ247KAM6C03G5Q0NP8',
                  },
                  scopes: ['eip155:0'],
                  type: 'eip155:eoa',
                },
              ],
              metadata: {
                name: 'Account 2',
                entropy: {
                  groupIndex: 0,
                },
                pinned: false,
                hidden: false,
                lastSelected: 0,
              },
            },
          },
          metadata: {
            name: 'Wallet 2',
            entropy: {
              id: '01JKAF3PJ247KAM6C03G5Q0NP8',
            },
          },
        },
        'snap:local:custody:test': {
          id: 'snap:local:custody:test',
          type: 'snap',
          groups: {
            'snap:local:custody:test/0xca8f1F0245530118D0cf14a06b01Daf8f76Cf281':
              {
                id: 'snap:local:custody:test/0xca8f1F0245530118D0cf14a06b01Daf8f76Cf281',
                type: 'single-account',
                accounts: [
                  {
                    active: false,
                    address: '0xca8f1F0245530118D0cf14a06b01Daf8f76Cf281',
                    balance: '0x0',
                    id: '694225f4-d30b-4e77-a900-c8bbce735b42',
                    pinned: false,
                    hidden: false,
                    metadata: {
                      importTime: 0,
                      keyring: {
                        type: 'Custody test',
                      },
                      name: 'Test Account 4',
                    },
                    methods: [
                      'personal_sign',
                      'eth_signTransaction',
                      'eth_signTypedData_v1',
                      'eth_signTypedData_v3',
                      'eth_signTypedData_v4',
                    ],
                    options: {},
                    scopes: ['eip155:0'],
                    type: 'eip155:eoa',
                  },
                ],
                metadata: {
                  name: 'Another Snap Account 1',
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
          },
          metadata: {
            name: 'Custody test',
            snap: {
              id: 'local:custody:test',
            },
          },
        },
        'keyring:Ledger Hardware': {
          id: 'keyring:Ledger Hardware',
          type: 'keyring',
          groups: {
            'keyring:Ledger Hardware/0xc42edfcc21ed14dda456aa0756c153f7985d8813':
              {
                id: 'keyring:Ledger Hardware/0xc42edfcc21ed14dda456aa0756c153f7985d8813',
                type: 'single-account',
                accounts: [
                  {
                    active: false,
                    address: '0xc42edfcc21ed14dda456aa0756c153f7985d8813',
                    balance: '0x0',
                    id: '15e69915-2a1a-4019-93b3-916e11fd432f',
                    pinned: false,
                    hidden: false,
                    metadata: {
                      importTime: 0,
                      keyring: {
                        type: 'Ledger Hardware',
                      },
                      name: 'Ledger Hardware 2',
                    },
                    methods: [
                      'personal_sign',
                      'eth_signTransaction',
                      'eth_signTypedData_v1',
                      'eth_signTypedData_v3',
                      'eth_signTypedData_v4',
                    ],
                    options: {},
                    scopes: ['eip155:0'],
                    type: 'eip155:eoa',
                  },
                ],
                metadata: {
                  name: 'Ledger Account 1',
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
          },
          metadata: {
            name: 'Ledger Hardware',
            keyring: {
              type: 'Ledger Hardware',
            },
          },
        },
        'snap:local:snap-id': {
          id: 'snap:local:snap-id',
          type: 'snap',
          groups: {
            'snap:local:snap-id/0xb552685e3d2790efd64a175b00d51f02cdafee5d': {
              id: 'snap:local:snap-id/0xb552685e3d2790efd64a175b00d51f02cdafee5d',
              type: 'single-account',
              accounts: [
                {
                  active: false,
                  address: '0xb552685e3d2790efd64a175b00d51f02cdafee5d',
                  balance: '0x0',
                  id: 'c3deeb99-ba0d-4a4e-a0aa-033fc1f79ae3',
                  pinned: false,
                  hidden: false,
                  metadata: {
                    importTime: 0,
                    keyring: {
                      type: 'Snap Keyring',
                    },
                    name: 'Snap Account 1',
                    snap: {
                      enabled: true,
                      id: 'local:snap-id',
                      name: 'snap-name',
                    },
                  },
                  methods: [
                    'personal_sign',
                    'eth_signTransaction',
                    'eth_signTypedData_v1',
                    'eth_signTypedData_v3',
                    'eth_signTypedData_v4',
                  ],
                  options: {},
                  scopes: ['eip155:0'],
                  type: 'eip155:eoa',
                },
              ],
              metadata: {
                name: 'Snap Account 1',
                pinned: false,
                hidden: false,
                lastSelected: 0,
              },
            },
          },
          metadata: {
            name: 'Snap: snap-name',
            snap: {
              id: 'local:snap-id',
            },
          },
        },
      });
    });
  });

  describe('getNormalizedGroupsMetadata', () => {
    it('returns the normalized groups metadata', () => {
      const result = getNormalizedGroupsMetadata(typedMockState);

      expect(result).toStrictEqual({
        'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0': {
          name: 'account 1',
          accounts: [
            '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
            '0xec1adf982415d2ef5ec55899b9bfb8bc0f29251b',
          ],
        },
        'entropy:01JKAF3PJ247KAM6C03G5Q0NP8/0': {
          name: 'account 2',
          accounts: ['0xeb9e64b93097bc15f01f13eae97015c57ab64823'],
        },
        'keyring:Ledger Hardware/0xc42edfcc21ed14dda456aa0756c153f7985d8813': {
          name: 'ledger account 1',
          accounts: ['0xc42edfcc21ed14dda456aa0756c153f7985d8813'],
        },
        'snap:local:custody:test/0xca8f1F0245530118D0cf14a06b01Daf8f76Cf281': {
          name: 'another snap account 1',
          accounts: ['0xca8f1f0245530118d0cf14a06b01daf8f76cf281'],
        },
        'snap:local:snap-id/0xb552685e3d2790efd64a175b00d51f02cdafee5d': {
          name: 'snap account 1',
          accounts: ['0xb552685e3d2790efd64a175b00d51f02cdafee5d'],
        },
      });
    });
  });

  describe('getWalletIdAndNameByAccountAddress', () => {
    it('returns the wallet ID and name for an account', () => {
      const result = getWalletIdAndNameByAccountAddress(
        typedMockState,
        ACCOUNT_1_ADDRESS,
      );

      expect(result).toStrictEqual({
        id: ENTROPY_WALLET_1_ID,
        name: 'Wallet 1',
      });
    });

    it('returns null if the account is not found', () => {
      const nonExistentAddress = '0x1234567890abcdef1234567890abcdef12345678';
      const result = getWalletIdAndNameByAccountAddress(
        typedMockState,
        nonExistentAddress,
      );

      expect(result).toBeNull();
    });

    it('does not throw when the account tree references orphaned account IDs (state corruption)', () => {
      const corruptedState = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            ...typedMockState.metamask.accountTree,
            wallets: {
              ...typedMockState.metamask.accountTree.wallets,
              [ENTROPY_WALLET_1_ID]: {
                ...typedMockState.metamask.accountTree.wallets[
                  ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                ],
                groups: {
                  [ENTROPY_GROUP_1_ID]: {
                    ...typedMockState.metamask.accountTree.wallets[
                      ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                    ].groups[ENTROPY_GROUP_1_ID],
                    accounts: ['stale-orphaned-account-id-that-does-not-exist'],
                  },
                },
              },
            },
          },
        },
      } as unknown as typeof typedMockState;

      expect(() =>
        getWalletIdAndNameByAccountAddress(corruptedState, ACCOUNT_1_ADDRESS),
      ).not.toThrow();
    });

    it('returns null when all accounts in the tree are orphaned (state corruption)', () => {
      const corruptedState = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            ...typedMockState.metamask.accountTree,
            wallets: {
              ...typedMockState.metamask.accountTree.wallets,
              [ENTROPY_WALLET_1_ID]: {
                ...typedMockState.metamask.accountTree.wallets[
                  ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                ],
                groups: {
                  [ENTROPY_GROUP_1_ID]: {
                    ...typedMockState.metamask.accountTree.wallets[
                      ENTROPY_WALLET_1_ID as unknown as keyof typeof typedMockState.metamask.accountTree.wallets
                    ].groups[ENTROPY_GROUP_1_ID],
                    accounts: ['stale-orphaned-account-id-that-does-not-exist'],
                  },
                },
              },
            },
          },
        },
      } as unknown as typeof typedMockState;

      const result = getWalletIdAndNameByAccountAddress(
        corruptedState,
        ACCOUNT_1_ADDRESS,
      );
      expect(result).toBeNull();
    });
  });

  describe('getInternalAccountByGroupAndCaip', () => {
    it('returns the internal account for a group and CAIP chain ID', () => {
      const result = getInternalAccountByGroupAndCaip(
        typedMockState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
        EIP155_MAINNET_SCOPE,
      );

      expect(result).toStrictEqual(
        typedMockState.metamask.internalAccounts.accounts[ACCOUNT_1_ID],
      );
    });

    it('sanitizes an EIP-155 chain ID and returns the internal account for a group', () => {
      const result = getInternalAccountByGroupAndCaip(
        typedMockState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
        'eip155:1',
      );

      expect(result).toStrictEqual(
        typedMockState.metamask.internalAccounts.accounts[ACCOUNT_1_ID],
      );
    });

    it('returns null if the group is not found', () => {
      const result = getInternalAccountByGroupAndCaip(
        typedMockState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
        SOLANA_MAINNET_SCOPE,
      );

      expect(result).toBeNull();
    });
  });

  describe('getInternalAccountBySelectedAccountGroupAndCaip', () => {
    it('returns the internal account for a selected account group and CAIP chain ID', () => {
      const result = getInternalAccountBySelectedAccountGroupAndCaip(
        typedMockState,
        EIP155_MAINNET_SCOPE,
      );

      expect(result).toStrictEqual(
        typedMockState.metamask.internalAccounts.accounts[ACCOUNT_1_ID],
      );
    });

    it('sanitizes an EIP-155 chain ID and returns the internal account for a selected account group', () => {
      const result = getInternalAccountBySelectedAccountGroupAndCaip(
        typedMockState,
        'eip155:1',
      );

      expect(result).toStrictEqual(
        typedMockState.metamask.internalAccounts.accounts[ACCOUNT_1_ID],
      );
    });

    it('returns null if the internal account is not found in the selected account group', () => {
      const result = getInternalAccountBySelectedAccountGroupAndCaip(
        typedMockState,
        SOLANA_MAINNET_SCOPE,
      );

      expect(result).toBeNull();
    });
  });

  describe('getSelectedAccountGroup', () => {
    it('returns the selected account group', () => {
      const result = getSelectedAccountGroup(typedMockState);

      expect(result).toStrictEqual(
        typedMockState.metamask.selectedAccountGroup,
      );
    });
  });

  describe('getMultichainAccountGroupById', () => {
    it('returns the account group for a valid group ID', () => {
      const result = getMultichainAccountGroupById(
        typedMockState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
      );

      expect(result).toStrictEqual({
        id: ENTROPY_GROUP_1_ID,
        type: 'multichain-account',
        accounts: [ACCOUNT_1_ID, ACCOUNT_2_ID],
        metadata: {
          name: 'Account 1',
          entropy: {
            groupIndex: 0,
          },
          pinned: false,
          hidden: false,
          lastSelected: 0,
        },
      });
    });

    it('returns undefined for non-existent group ID', () => {
      const nonExistentGroupId = 'entropy:nonexistent/0' as AccountGroupId;
      const result = getMultichainAccountGroupById(
        typedMockState,
        nonExistentGroupId,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined for invalid wallet ID in group ID', () => {
      const invalidGroupId = 'invalid-wallet/0' as AccountGroupId;
      const result = getMultichainAccountGroupById(
        typedMockState,
        invalidGroupId,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined when accountId is null', () => {
      const result = getMultichainAccountGroupById(
        typedMockState,
        null as unknown as AccountGroupId,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined when accountId is undefined', () => {
      const result = getMultichainAccountGroupById(
        typedMockState,
        undefined as unknown as AccountGroupId,
      );

      expect(result).toBeUndefined();
    });

    it('returns undefined when accountId is an empty string', () => {
      const result = getMultichainAccountGroupById(
        typedMockState,
        '' as unknown as AccountGroupId,
      );

      expect(result).toBeUndefined();
    });
  });

  describe('getAllAccountGroups', () => {
    it('returns all account groups from all wallets', () => {
      const result = getAllAccountGroups(typedMockState);

      expect(result).toHaveLength(5);
      expect(result.map((group) => group.id)).toEqual([
        ENTROPY_GROUP_1_ID,
        ENTROPY_GROUP_2_ID,
        LEDGER_GROUP_ID,
        'snap:local:custody:test/0xca8f1F0245530118D0cf14a06b01Daf8f76Cf281',
        'snap:local:snap-id/0xb552685e3d2790efd64a175b00d51f02cdafee5d',
      ]);
    });

    it('returns groups with correct types', () => {
      const result = getAllAccountGroups(typedMockState);

      const groupTypes = result.map((group) => group.type);
      expect(groupTypes).toContain('multichain-account');
      expect(groupTypes).toContain('single-account');
    });

    it('returns empty array when no wallets exist', () => {
      const emptyState = createEmptyState();
      const result = getAllAccountGroups(emptyState);

      expect(result).toEqual([]);
    });
  });

  describe('getMultichainAccountGroups', () => {
    it('returns only entropy account groups', () => {
      const result = getMultichainAccountGroups(typedMockState);

      expect(result).toHaveLength(2);
      expect(
        result.every((group) => group.id.startsWith(AccountWalletType.Entropy)),
      ).toBe(true);
      expect(result.map((group) => group.id)).toEqual([
        ENTROPY_GROUP_1_ID,
        ENTROPY_GROUP_2_ID,
      ]);
    });

    it('returns empty array when no entropy groups exist', () => {
      const stateWithoutEntropy = createMockMultichainAccountsState(
        {
          wallets: {
            'keyring:Test': {
              id: 'keyring:Test' as const,
              type: AccountWalletType.Keyring as const,
              status: 'ready',
              groups: {
                'keyring:Test/address': {
                  id: 'keyring:Test/address' as const,
                  type: AccountGroupType.SingleAccount as const,
                  accounts: ['account1'] as [string],
                  metadata: {
                    name: 'Test',
                    pinned: false,
                    hidden: false,
                    lastSelected: 0,
                  },
                },
              },
              metadata: {
                name: 'Test Keyring',
                keyring: { type: KeyringTypes.hd },
              },
            },
          },
        },
        {
          accounts: {},
          selectedAccount: '',
        },
        {
          networkConfigurationsByChainId:
            typedMockState.metamask.networkConfigurationsByChainId,
          multichainNetworkConfigurationsByChainId:
            typedMockState.metamask.multichainNetworkConfigurationsByChainId,
        },
        null as unknown as AccountGroupId,
      );
      const result = getMultichainAccountGroups(stateWithoutEntropy);

      expect(result).toEqual([]);
    });
  });

  describe('getSingleAccountGroups', () => {
    it('returns only non-entropy account groups', () => {
      const result = getSingleAccountGroups(typedMockState);

      expect(result).toHaveLength(3);
      expect(
        result.every(
          (group) => !group.id.startsWith(AccountWalletType.Entropy),
        ),
      ).toBe(true);
      expect(result.map((group) => group.id)).toEqual([
        LEDGER_GROUP_ID,
        'snap:local:custody:test/0xca8f1F0245530118D0cf14a06b01Daf8f76Cf281',
        'snap:local:snap-id/0xb552685e3d2790efd64a175b00d51f02cdafee5d',
      ]);
    });

    it('returns all groups when no entropy groups exist', () => {
      const stateWithoutEntropy = createMockMultichainAccountsState(
        {
          wallets: {
            'keyring:Test': {
              id: 'keyring:Test' as const,
              type: AccountWalletType.Keyring,
              status: 'ready',
              groups: {
                'keyring:Test/address': {
                  id: 'keyring:Test/address' as const,
                  type: AccountGroupType.SingleAccount,
                  accounts: ['account1'] as [string],
                  metadata: {
                    name: 'Test',
                    pinned: false,
                    hidden: false,
                    lastSelected: 0,
                  },
                },
              },
              metadata: {
                name: 'Test Keyring',
                keyring: { type: KeyringTypes.hd },
              },
            },
          },
        },
        {
          accounts: {},
          selectedAccount: '',
        },
        {
          networkConfigurationsByChainId:
            typedMockState.metamask.networkConfigurationsByChainId,
          multichainNetworkConfigurationsByChainId:
            typedMockState.metamask.multichainNetworkConfigurationsByChainId,
        },
        null as unknown as AccountGroupId,
      );
      const result = getSingleAccountGroups(stateWithoutEntropy);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('keyring:Test/address');
    });
  });

  describe('getAccountGroupWithInternalAccounts', () => {
    it('returns account groups with resolved internal accounts', () => {
      const result = getAccountGroupWithInternalAccounts(typedMockState);

      expect(result).toHaveLength(5);

      const entropyGroup = result.find(
        (group) => group.id === ENTROPY_GROUP_1_ID,
      );
      expect(entropyGroup?.accounts).toHaveLength(2);
      expect(entropyGroup?.accounts[0]).toHaveProperty(
        'address',
        ACCOUNT_1_ADDRESS,
      );
      expect(entropyGroup?.accounts[1]).toHaveProperty(
        'address',
        ACCOUNT_2_ADDRESS,
      );
    });

    it('filters out undefined accounts', () => {
      const stateWithMissingAccount = createStateWithMixedAccounts();

      const result = getAccountGroupWithInternalAccounts(
        stateWithMissingAccount,
      );
      const testGroup = result.find((group) => group.id === 'entropy:test/0');

      expect(testGroup?.accounts).toHaveLength(1);
      expect(testGroup?.accounts[0].id).toBe('existing-account');
    });

    it('returns empty accounts array when no internal accounts match', () => {
      const stateWithNoMatchingAccounts = createStateWithNoMatchingAccounts();

      const result = getAccountGroupWithInternalAccounts(
        stateWithNoMatchingAccounts,
      );
      expect(result[0].accounts).toEqual([]);
    });
  });

  describe('getMultichainAccountsToScopesMap', () => {
    it('maps multichain account IDs to their CAIP scopes', () => {
      const result = getMultichainAccountsToScopesMap(typedMockState);

      expect(result.size).toBe(2);

      const firstGroupScopes = result.get(ENTROPY_GROUP_1_ID);
      expect(firstGroupScopes?.get(EIP155_MAINNET_SCOPE)).toBe(
        `${EIP155_MAINNET_SCOPE}:${ACCOUNT_2_ADDRESS}`,
      );

      const secondGroupScopes = result.get(ENTROPY_GROUP_2_ID);
      expect(secondGroupScopes?.get(EIP155_MAINNET_SCOPE)).toBe(
        `${EIP155_MAINNET_SCOPE}:${ACCOUNT_3_ADDRESS}`,
      );
    });

    it('handles accounts without matching internal accounts', () => {
      const result = getMultichainAccountsToScopesMap(
        createStateWithMissingInternalAccount(),
      );
      const groupScopes = result.get('entropy:test/0');

      expect(groupScopes?.size).toBe(0);
    });

    it('returns empty map when no multichain accounts exist', () => {
      const result = getMultichainAccountsToScopesMap(
        createStateWithoutMultichain(),
      );
      expect(result.size).toBe(0);
    });
  });

  describe('getCaip25IdByAccountGroupAndScope', () => {
    it('returns CAIP-25 ID for valid account group and scope', () => {
      const accountGroup = {
        id: ENTROPY_GROUP_1_ID,
        type: 'multichain-account',
        accounts: [ACCOUNT_1_ID],
        metadata: { name: 'Default' },
      };

      const result = getCaip25IdByAccountGroupAndScope(
        typedMockState,
        accountGroup as unknown as AccountGroupObject,
        EIP155_MAINNET_SCOPE,
      );
      expect(result).toBe(`${EIP155_MAINNET_SCOPE}:${ACCOUNT_2_ADDRESS}`);
    });

    it('returns undefined for non-existent account group', () => {
      const nonExistentGroup = {
        id: 'entropy:nonexistent/0',
        type: 'multichain-account',
        accounts: [],
        metadata: { name: 'Non-existent' },
      };

      const result = getCaip25IdByAccountGroupAndScope(
        typedMockState,
        nonExistentGroup as unknown as AccountGroupObject,
        EIP155_MAINNET_SCOPE,
      );
      expect(result).toBeUndefined();
    });

    it('returns undefined for non-existent scope', () => {
      const accountGroup = {
        id: ENTROPY_GROUP_1_ID,
        type: 'multichain-account',
        accounts: [ACCOUNT_1_ID],
        metadata: { name: 'Default' },
      };

      const result = getCaip25IdByAccountGroupAndScope(
        typedMockState,
        accountGroup as unknown as AccountGroupObject,
        SOLANA_MAINNET_SCOPE,
      );
      expect(result).toBeUndefined();
    });
  });

  describe('getMultichainAccountsByWalletId', () => {
    it('returns all account groups for a specified wallet ID', () => {
      const walletId = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ' as AccountWalletId;

      const result = getMultichainAccountsByWalletId(
        mockState as unknown as MultichainAccountsState,
        walletId,
      );

      const firstGroupId =
        'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0' as AccountGroupId;

      expect(result).toBeDefined();

      if (result) {
        expect(result[firstGroupId]).toBeDefined();
      }
    });

    it('returns undefined for a non-existent wallet ID', () => {
      const nonExistentWalletId = 'entropy:non-existent-id' as AccountWalletId;

      const result = getMultichainAccountsByWalletId(
        mockState as unknown as MultichainAccountsState,
        nonExistentWalletId,
      );

      expect(result).toBeUndefined();
    });
  });

  describe('getWallet', () => {
    it('returns the wallet object when it exists in state', () => {
      const result = getWallet(
        typedMockState,
        ENTROPY_WALLET_1_ID as AccountWalletId,
      );

      expect(result).toBeDefined();
      expect(result?.id).toBe(ENTROPY_WALLET_1_ID);
      expect(result?.type).toBe('entropy');
      expect(result?.metadata.name).toBe('Wallet 1');
    });

    it('returns undefined when wallet does not exist', () => {
      const nonExistentWalletId = 'entropy:nonexistent' as AccountWalletId;
      const result = getWallet(typedMockState, nonExistentWalletId);

      expect(result).toBeUndefined();
    });
  });

  describe('getNetworkAddressCount', () => {
    it('returns the number of accounts in a group', () => {
      const result = getNetworkAddressCount(
        typedMockState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
      );

      expect(result).toBe(10);
    });

    it('returns 0 when the group does not exist', () => {
      const nonExistentGroupId = 'entropy:nonexistent/0' as AccountGroupId;
      const result = getNetworkAddressCount(typedMockState, nonExistentGroupId);

      expect(result).toBe(0);
    });

    it('returns 0 when the wallet does not exist', () => {
      const invalidWalletGroupId = 'invalid-wallet/0' as AccountGroupId;
      const result = getNetworkAddressCount(
        typedMockState,
        invalidWalletGroupId,
      );

      expect(result).toBe(0);
    });
  });

  describe('getInternalAccountsFromGroupById', () => {
    it('returns internal accounts for a valid group ID', () => {
      const result = getInternalAccountsFromGroupById(
        typedMockState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
      );

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe(ACCOUNT_1_ID);
      expect(result[0].address).toBe(ACCOUNT_1_ADDRESS);
      expect(result[1].id).toBe(ACCOUNT_2_ID);
      expect(result[1].address).toBe(ACCOUNT_2_ADDRESS);
    });

    it('returns empty array when group ID is null', () => {
      const result = getInternalAccountsFromGroupById(
        typedMockState,
        null as unknown as AccountGroupId,
      );

      expect(result).toEqual([]);
    });

    it('returns empty array when group does not exist', () => {
      const nonExistentGroupId = 'entropy:nonexistent/0' as AccountGroupId;
      const result = getInternalAccountsFromGroupById(
        typedMockState,
        nonExistentGroupId,
      );

      expect(result).toEqual([]);
    });

    it('returns empty array when wallet does not exist', () => {
      const invalidWalletGroupId = 'invalid-wallet/0' as AccountGroupId;
      const result = getInternalAccountsFromGroupById(
        typedMockState,
        invalidWalletGroupId,
      );

      expect(result).toEqual([]);
    });

    it('filters out accounts that do not exist in internalAccounts', () => {
      const stateWithMixedAccounts = createStateWithMixedAccounts();
      const result = getInternalAccountsFromGroupById(
        stateWithMixedAccounts,
        'entropy:test/0' as AccountGroupId,
      );

      // Should only return the existing account, not the missing one
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('existing-account');
    });

    it('returns empty array when no accounts in the group exist in internalAccounts', () => {
      const stateWithNoMatchingAccounts = createStateWithNoMatchingAccounts();
      const result = getInternalAccountsFromGroupById(
        stateWithNoMatchingAccounts,
        'entropy:test/0' as AccountGroupId,
      );

      expect(result).toEqual([]);
    });

    it('works with ledger hardware wallet groups', () => {
      const result = getInternalAccountsFromGroupById(
        typedMockState,
        LEDGER_GROUP_ID as AccountGroupId,
      );

      expect(result).toHaveLength(1);
      expect(result[0].address).toBe(
        '0xc42edfcc21ed14dda456aa0756c153f7985d8813',
      );
      expect(result[0].metadata.keyring.type).toBe('Ledger Hardware');
    });

    it('returns empty array for empty account tree state', () => {
      const emptyState = createEmptyState();
      const result = getInternalAccountsFromGroupById(
        emptyState,
        ENTROPY_GROUP_1_ID as AccountGroupId,
      );

      expect(result).toEqual([]);
    });

    it('maintains the order of accounts as specified in the group', () => {
      // Create a state with specific account order
      const orderedState = createMockMultichainAccountsState(
        {
          wallets: {
            'entropy:ordered': {
              id: 'entropy:ordered',
              type: AccountWalletType.Entropy,
              status: 'ready',
              groups: {
                'entropy:ordered/0': {
                  id: 'entropy:ordered/0',
                  type: AccountGroupType.MultichainAccount,
                  status: 'uninitialized',
                  accounts: ['account-3', 'account-1', 'account-2'],
                  metadata: {
                    name: 'Ordered Group',
                    entropy: { groupIndex: 0 },
                    pinned: false,
                    hidden: false,
                    lastSelected: 0,
                  },
                },
              },
              metadata: {
                name: 'Ordered Wallet',
                entropy: { id: 'ordered' },
              },
            },
          },
        },
        {
          accounts: {
            'account-1': createMockInternalAccount({
              id: 'account-1',
              name: 'Account 1',
              address: '0x111',
            }),
            'account-2': createMockInternalAccount({
              id: 'account-2',
              name: 'Account 2',
              address: '0x222',
            }),
            'account-3': createMockInternalAccount({
              id: 'account-3',
              name: 'Account 3',
              address: '0x333',
            }),
          },
          selectedAccount: 'account-1',
        },
        undefined,
        'entropy:ordered/0' as AccountGroupId,
      );

      const result = getInternalAccountsFromGroupById(
        orderedState,
        'entropy:ordered/0' as AccountGroupId,
      );

      expect(result).toHaveLength(3);
      expect(result[0].id).toBe('account-3');
      expect(result[1].id).toBe('account-1');
      expect(result[2].id).toBe('account-2');
    });
  });

  describe('getAccountGroupsByAddress', () => {
    it('returns the correct account groups without duplicated values', () => {
      const result = getAccountGroupsByAddress(typedMockState, [
        '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
        '0xc42edfcc21ed14dda456aa0756c153f7985d8813',
        '0xeb9e64b93097bc15f01f13eae97015c57ab64823',
        '0xec1adf982415d2ef5ec55899b9bfb8bc0f29251b',
      ]);

      expect(result.length).toBe(3);
      expect(result[0].id).toBe(ENTROPY_GROUP_1_ID);
      expect(result[1].id).toBe(ENTROPY_GROUP_2_ID);
      expect(result[2].id).toBe(LEDGER_GROUP_ID);
    });

    it('returns an empty array when no addresses match', () => {
      const result = getAccountGroupsByAddress(typedMockState, [
        'nonExistentAddress',
      ]);

      expect(result).toEqual([]);
    });

    it('returns an empty array when given an empty address list', () => {
      const result = getAccountGroupsByAddress(typedMockState, []);

      expect(result).toEqual([]);
    });

    it('handles duplicated addresses in the input list', () => {
      const result = getAccountGroupsByAddress(typedMockState, [
        '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
        '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc', // duplicate
        '0xc42edfcc21ed14dda456aa0756c153f7985d8813',
        '0xc42edfcc21ed14dda456aa0756c153f7985d8813', // duplicate
      ]);

      expect(result.length).toBe(2);
      expect(result[0].id).toBe(ENTROPY_GROUP_1_ID);
      expect(result[1].id).toBe(LEDGER_GROUP_ID);
    });
  });

  describe('getInternalAccountListSpreadByScopesByGroupId', () => {
    it('returns internal accounts spread by scopes for a specific multichain group ID', () => {
      const result = getInternalAccountListSpreadByScopesByGroupId(
        typedMockState,
        ENTROPY_GROUP_2_ID,
      );

      expect(result).toHaveLength(5);
      expect(result[0]).toHaveProperty('scope', 'eip155:1');
      expect(result[1]).toHaveProperty('scope', 'eip155:5');
      expect(result[2]).toHaveProperty('scope', 'eip155:56');
      expect(result[3]).toHaveProperty('scope', 'eip155:137');
      expect(result[4]).toHaveProperty('scope', 'eip155:42161');
    });

    it('returns internal accounts spread by scopes for a specific single group ID', () => {
      const result = getInternalAccountListSpreadByScopesByGroupId(
        typedMockState,
        LEDGER_GROUP_ID,
      );

      expect(result).toHaveLength(5);
      expect(result[0]).toHaveProperty('scope', 'eip155:1');
      expect(result[1]).toHaveProperty('scope', 'eip155:5');
      expect(result[2]).toHaveProperty('scope', 'eip155:56');
      expect(result[3]).toHaveProperty('scope', 'eip155:137');
      expect(result[4]).toHaveProperty('scope', 'eip155:42161');
    });

    it('returns empty array when group ID does not exist', () => {
      const result = getInternalAccountListSpreadByScopesByGroupId(
        typedMockState,
        'nonExistentGroupId' as AccountGroupId,
      );

      expect(result).toEqual([]);
    });
  });

  describe('getIconSeedAddressByAccountGroupId', () => {
    it('returns EVM address when group has any EVM account', () => {
      const result = getIconSeedAddressByAccountGroupId(
        typedMockState,
        ENTROPY_GROUP_1_ID,
      );

      expect(result).toBe(ACCOUNT_1_ADDRESS);
    });

    it('returns only address when group has one internal account', () => {
      const result = getIconSeedAddressByAccountGroupId(
        typedMockState,
        ENTROPY_GROUP_2_ID,
      );

      expect(result).toBe(ACCOUNT_3_ADDRESS);
    });

    it('returns empty when no group ID is found', () => {
      const result = getIconSeedAddressByAccountGroupId(
        typedMockState,
        'nonExistentGroupId' as AccountGroupId,
      );

      expect(result).toBe('');
    });
  });

  describe('getDefaultScopeAndAddressByAccountGroupId', () => {
    it('returns defaultAddress and defaultScopes for default scope (eip155) when group has eip155 scope', () => {
      const result = getDefaultScopeAndAddressByAccountGroupId(
        typedMockState,
        ENTROPY_GROUP_1_ID,
      );

      expect(result.defaultAddress).toBe(ACCOUNT_1_ADDRESS);
      expect(Array.isArray(result.defaultScopes)).toBe(true);
      expect(result.defaultScopes.length).toBeGreaterThan(0);
      expect(
        result.defaultScopes.every((s) => String(s).startsWith('eip155')),
      ).toBe(true);
    });

    it('returns null defaultAddress and empty defaultScopes when group ID does not exist', () => {
      const result = getDefaultScopeAndAddressByAccountGroupId(
        typedMockState,
        'nonExistentGroupId' as AccountGroupId,
      );

      expect(result.defaultAddress).toBeNull();
      expect(result.defaultScopes).toEqual([]);
    });

    it('returns null defaultAddress and empty defaultScopes when defaultAddressScope does not match groupId scopes', () => {
      const stateWithBip122 = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          preferences: {
            ...(
              typedMockState.metamask as {
                preferences?: Record<string, unknown>;
              }
            ).preferences,
            defaultAddressScope: 'bip122',
          },
        },
      } as MultichainAccountsState;

      const result = getDefaultScopeAndAddressByAccountGroupId(
        stateWithBip122,
        ENTROPY_GROUP_1_ID,
      );

      expect(result.defaultAddress).toBeNull();
      expect(result.defaultScopes).toEqual([]);
    });
  });

  describe('getIconSeedAddressesByAccountGroups', () => {
    it('returns seed addresses for multiple valid account groups', () => {
      const mockAccountGroups = [
        {
          id: ENTROPY_GROUP_1_ID as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Account 1',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Test Wallet',
          walletId: ENTROPY_WALLET_1_ID as AccountWalletId,
        },
        {
          id: ENTROPY_GROUP_2_ID as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Account 2',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Test Wallet 2',
          walletId: 'entropy:01JKAF3PJ247KAM6C03G5Q0NP8' as AccountWalletId,
        },
      ];

      const result = getIconSeedAddressesByAccountGroups(
        typedMockState,
        mockAccountGroups,
      );

      expect(result).toEqual({
        [ENTROPY_GROUP_1_ID]: ACCOUNT_1_ADDRESS,
        [ENTROPY_GROUP_2_ID]: ACCOUNT_3_ADDRESS,
      });
    });

    it('returns empty object when no account groups provided', () => {
      const result = getIconSeedAddressesByAccountGroups(typedMockState, []);

      expect(result).toEqual({});
    });

    it('handles groups with no valid accounts by returning empty strings', () => {
      const mockAccountGroups = [
        {
          id: ENTROPY_GROUP_1_ID as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Valid Account',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Test Wallet',
          walletId: ENTROPY_WALLET_1_ID as AccountWalletId,
        },
        {
          id: 'entropy:nonexistent/0' as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Invalid Account',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Invalid Wallet',
          walletId: 'entropy:nonexistent' as AccountWalletId,
        },
        {
          id: ENTROPY_GROUP_2_ID as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Another Valid Account',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Test Wallet 2',
          walletId: 'entropy:01JKAF3PJ247KAM6C03G5Q0NP8' as AccountWalletId,
        },
      ];

      const result = getIconSeedAddressesByAccountGroups(
        typedMockState,
        mockAccountGroups,
      );

      expect(result).toEqual({
        [ENTROPY_GROUP_1_ID]: ACCOUNT_1_ADDRESS,
        [ENTROPY_GROUP_2_ID]: ACCOUNT_3_ADDRESS,
        'entropy:nonexistent/0': '',
      });
      // entropy:nonexistent/0 should have empty string
      expect(result).toHaveProperty('entropy:nonexistent/0', '');
    });

    it('returns empty strings when all account groups are invalid', () => {
      const mockAccountGroups = [
        {
          id: 'entropy:invalid1/0' as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Invalid 1',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Invalid Wallet 1',
          walletId: 'entropy:invalid1' as AccountWalletId,
        },
        {
          id: 'entropy:invalid2/0' as AccountGroupId,
          type: AccountGroupType.MultichainAccount,
          metadata: {
            name: 'Invalid 2',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Invalid Wallet 2',
          walletId: 'entropy:invalid2' as AccountWalletId,
        },
      ];

      const result = getIconSeedAddressesByAccountGroups(
        typedMockState,
        mockAccountGroups,
      );

      expect(result).toEqual({
        'entropy:invalid1/0': '',
        'entropy:invalid2/0': '',
      });
    });

    it('handles single account group correctly', () => {
      const mockAccountGroups = [
        {
          id: LEDGER_GROUP_ID as AccountGroupId,
          type: AccountGroupType.SingleAccount,
          metadata: {
            name: 'Ledger Account',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Ledger Hardware',
          walletId: 'keyring:Ledger Hardware' as AccountWalletId,
        },
      ];

      const result = getIconSeedAddressesByAccountGroups(
        typedMockState,
        mockAccountGroups,
      );

      expect(result).toHaveProperty(LEDGER_GROUP_ID);
      expect(typeof result[LEDGER_GROUP_ID]).toBe('string');
      expect(result[LEDGER_GROUP_ID]).toMatch(/^0x[a-fA-F0-9]{40}$/u); // Valid Ethereum address
    });

    it('works with empty state gracefully', () => {
      const emptyState = createEmptyState();
      const mockAccountGroups = [
        {
          id: 'keyring:some/0x123' as AccountGroupId,
          type: AccountGroupType.SingleAccount,
          metadata: {
            name: 'Some Account',
            pinned: false,
            hidden: false,
            lastSelected: 0,
          },
          accounts: [],
          walletName: 'Some Wallet',
          walletId: 'keyring:some' as AccountWalletId,
        },
      ];

      const result = getIconSeedAddressesByAccountGroups(
        emptyState,
        mockAccountGroups,
      );

      expect(result).toEqual({
        'keyring:some/0x123': '',
      });
    });
  });

  describe('selectAccountGroupNameByAddress', () => {
    it('returns account group name for a valid address', () => {
      const result = selectAccountGroupNameByAddress(
        typedMockState,
        ACCOUNT_1_ADDRESS,
      );
      expect(result).toBe('Account 1');
    });

    it('returns undefined when address is not provided', () => {
      const result = selectAccountGroupNameByAddress(typedMockState, undefined);
      expect(result).toBeUndefined();
    });

    it('returns undefined when address does not match any account', () => {
      const result = selectAccountGroupNameByAddress(
        typedMockState,
        '0x0000000000000000000000000000000000000000',
      );
      expect(result).toBeUndefined();
    });
  });

  describe('getAccountListStats', () => {
    it('counts wallets alongside accounts and their pinned and hidden totals', () => {
      expect(getAccountListStats(typedMockState)).toStrictEqual({
        pinnedCount: 0,
        hiddenCount: 0,
        totalAccounts: 5,
        totalWallets: 5,
      });
    });

    it('counts account groups, not addresses', () => {
      // One account group can hold several addresses (the mock state's
      // "Account 1" holds two), so an address-level count reads higher than
      // the account count the UI shows. `total_accounts` must track groups,
      // which is what the account list renders one row per.
      const stats = getAccountListStats(typedMockState);

      expect(stats.totalAccounts).toBe(
        getAllAccountGroups(typedMockState).length,
      );
      expect(
        Object.keys(typedMockState.metamask.internalAccounts.accounts),
      ).toHaveLength(6);
      expect(stats.totalAccounts).toBe(5);
    });

    it('counts one account per cell across BIP-44, hardware and private-key wallets', () => {
      // Every account group is one row in the list and one hideable/removable
      // unit, whatever wallet it belongs to. A multichain BIP-44 group counts
      // once no matter how many addresses it spans, while each Ledger account
      // and each imported private key is its own account.
      const state = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            wallets: {
              'entropy:srp-1': {
                id: 'entropy:srp-1',
                type: AccountWalletType.Entropy,
                metadata: { name: 'Wallet 1', entropy: { id: 'srp-1' } },
                groups: {
                  // One BIP-44 account spanning EVM, Solana and Bitcoin.
                  'entropy:srp-1/0': {
                    accounts: ['evm-0', 'sol-0', 'btc-0'],
                    metadata: { name: 'Account 1' },
                  },
                  'entropy:srp-1/1': {
                    accounts: ['evm-1'],
                    metadata: { name: 'Account 2' },
                  },
                },
              },
              'keyring:Ledger Hardware': {
                id: 'keyring:Ledger Hardware',
                type: AccountWalletType.Keyring,
                metadata: {
                  name: 'Ledger',
                  keyring: { type: KeyringTypes.ledger },
                },
                groups: {
                  'keyring:Ledger Hardware/0xaaa': {
                    accounts: ['ledger-1'],
                    metadata: { name: 'Ledger 1' },
                  },
                  'keyring:Ledger Hardware/0xbbb': {
                    accounts: ['ledger-2'],
                    metadata: { name: 'Ledger 2' },
                  },
                },
              },
              'keyring:Simple Key Pair': {
                id: 'keyring:Simple Key Pair',
                type: AccountWalletType.Keyring,
                metadata: {
                  name: 'Imported',
                  keyring: { type: KeyringTypes.simple },
                },
                groups: {
                  'keyring:Simple Key Pair/0xccc': {
                    accounts: ['imported-1'],
                    metadata: { name: 'Imported Account 1' },
                  },
                },
              },
            },
          },
        },
      } as unknown as typeof typedMockState;

      const stats = getAccountListStats(state);

      // 2 BIP-44 + 2 Ledger + 1 imported private key, each its own cell.
      expect(stats.totalAccounts).toBe(5);
      expect(stats.totalWallets).toBe(3);
      // Seven addresses across those five accounts, which must not inflate it.
      expect(stats.totalAccounts).not.toBe(7);
    });

    it('counts hidden accounts and the wallets holding them', () => {
      const walletId = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ' as AccountWalletId;
      const state = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            ...typedMockState.metamask.accountTree,
            wallets: {
              [walletId]: {
                ...typedMockState.metamask.accountTree.wallets[walletId],
                groups: Object.fromEntries(
                  Object.entries(
                    typedMockState.metamask.accountTree.wallets[walletId]
                      .groups,
                  ).map(([groupId, group]) => [
                    groupId,
                    {
                      ...group,
                      metadata: {
                        ...group.metadata,
                        hidden: true,
                        pinned: true,
                      },
                    },
                  ]),
                ),
              },
            },
          },
        },
      } as unknown as typeof typedMockState;

      const stats = getAccountListStats(state);

      expect(stats.totalWallets).toBe(1);
      expect(stats.hiddenCount).toBe(1);
      expect(stats.pinnedCount).toBe(1);
    });

    it('reports zeroes rather than undefined when there are no wallets', () => {
      const state = {
        ...typedMockState,
        metamask: {
          ...typedMockState.metamask,
          accountTree: {
            ...typedMockState.metamask.accountTree,
            wallets: {},
          },
        },
      } as unknown as typeof typedMockState;

      expect(getAccountListStats(state)).toStrictEqual({
        pinnedCount: 0,
        hiddenCount: 0,
        totalAccounts: 0,
        totalWallets: 0,
      });
    });
  });
});
