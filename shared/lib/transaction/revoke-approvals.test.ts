/* eslint-disable @typescript-eslint/naming-convention */
import { Interface } from '@ethersproject/abi';
import type {
  NestedTransactionMetadata,
  SimulationData,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import {
  getApprovalResets,
  getIsRevokeApprovalsAllowedForOrigin,
  getIsRevokeApprovalsEnabled,
} from './revoke-approvals';

const TOKEN_MOCK = '0x1111111111111111111111111111111111111111' as Hex;
const OTHER_TOKEN_MOCK = '0x2222222222222222222222222222222222222222' as Hex;
const SPENDER_MOCK = '0x3333333333333333333333333333333333333333' as Hex;
const OTHER_SPENDER_MOCK = '0x4444444444444444444444444444444444444444' as Hex;
const PERMIT2_MOCK = '0x5555555555555555555555555555555555555555' as Hex;
const COLLECTION_MOCK = '0x6666666666666666666666666666666666666666' as Hex;
const OPERATOR_MOCK = '0x7777777777777777777777777777777777777777' as Hex;

const erc20Interface = new Interface([
  'function approve(address,uint256)',
  'function increaseAllowance(address,uint256)',
]);
const permit2Interface = new Interface([
  'function approve(address,address,uint160,uint48)',
]);
const approvalForAllInterface = new Interface([
  'function setApprovalForAll(address,bool)',
]);

const ERC20_APPROVE_MOCK = (
  spender: Hex,
  amount: number,
  to: Hex = TOKEN_MOCK,
): NestedTransactionMetadata => ({
  data: erc20Interface.encodeFunctionData('approve', [spender, amount]) as Hex,
  to,
});

const PERMIT2_APPROVE_MOCK = (
  token: Hex,
  spender: Hex,
  amount: number,
): NestedTransactionMetadata => ({
  data: permit2Interface.encodeFunctionData('approve', [
    token,
    spender,
    amount,
    1700000000,
  ]) as Hex,
  to: PERMIT2_MOCK,
});

const SET_APPROVAL_FOR_ALL_MOCK = (
  operator: Hex,
  approved: boolean,
  to: Hex = COLLECTION_MOCK,
): NestedTransactionMetadata => ({
  data: approvalForAllInterface.encodeFunctionData('setApprovalForAll', [
    operator,
    approved,
  ]) as Hex,
  to,
});

const decreaseSimulation = (address: Hex): SimulationData => ({
  tokenBalanceChanges: [
    {
      address,
      difference: '0x1',
      isDecrease: true,
      newBalance: '0x0',
      previousBalance: '0x1',
      standard:
        'erc20' as SimulationData['tokenBalanceChanges'][number]['standard'],
    },
  ],
});

const ZERO_ADDRESS_MOCK = '0x0000000000000000000000000000000000000000' as Hex;

const ERC721_APPROVE_MOCK = (
  approved: Hex,
  tokenId: number,
): NestedTransactionMetadata => ({
  data: erc20Interface.encodeFunctionData('approve', [
    approved,
    tokenId,
  ]) as Hex,
  to: COLLECTION_MOCK,
});

const nftDecreaseSimulation = (tokenId: Hex): SimulationData => ({
  tokenBalanceChanges: [
    {
      address: COLLECTION_MOCK,
      id: tokenId,
      difference: '0x1',
      isDecrease: true,
      newBalance: '0x0',
      previousBalance: '0x1',
      standard:
        'erc721' as SimulationData['tokenBalanceChanges'][number]['standard'],
    },
  ],
});

const getTokenStandardMock = (standard: string | undefined) =>
  jest.fn().mockResolvedValue(standard);

describe('getIsRevokeApprovalsEnabled', () => {
  it('returns true when enabled is true', () => {
    expect(
      getIsRevokeApprovalsEnabled({
        remoteFeatureFlags: {
          confirmations_revoke_approvals: { enabled: true },
        },
      } as never),
    ).toBe(true);
  });

  it('returns false when enabled is false', () => {
    expect(
      getIsRevokeApprovalsEnabled({
        remoteFeatureFlags: {
          confirmations_revoke_approvals: { enabled: false },
        },
      } as never),
    ).toBe(false);
  });

  it('defaults to false when the flag is not set', () => {
    expect(
      getIsRevokeApprovalsEnabled({ remoteFeatureFlags: {} } as never),
    ).toBe(false);
  });

  it('defaults to false when the flag is an empty object', () => {
    expect(
      getIsRevokeApprovalsEnabled({
        remoteFeatureFlags: { confirmations_revoke_approvals: {} },
      } as never),
    ).toBe(false);
  });
});

describe('getIsRevokeApprovalsAllowedForOrigin', () => {
  const flags = (flag: Record<string, unknown> | undefined) =>
    ({
      remoteFeatureFlags: { confirmations_revoke_approvals: flag },
    }) as never;

  const IGNORED = flags({ enabled: true, ignoredOrigins: ['opensea.io'] });

  it('returns false when the flag is disabled', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(
        flags({ enabled: false }),
        'https://app.uniswap.org',
      ),
    ).toBe(false);
  });

  it('returns true when no origins are ignored', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(
        flags({ enabled: true }),
        'https://opensea.io',
      ),
    ).toBe(true);
  });

  it('returns false for an ignored origin', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(IGNORED, 'https://opensea.io'),
    ).toBe(false);
  });

  it('returns false for a subdomain of an ignored origin', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(IGNORED, 'https://pro.opensea.io'),
    ).toBe(false);
  });

  it('matches the origin case-insensitively and ignores the port', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(
        flags({ enabled: true, ignoredOrigins: ['OpenSea.io'] }),
        'https://OPENSEA.io:8443',
      ),
    ).toBe(false);
  });

  it('accepts ignored entries written as full origins', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(
        flags({ enabled: true, ignoredOrigins: ['https://opensea.io'] }),
        'https://opensea.io',
      ),
    ).toBe(false);
  });

  it('returns true for a domain that only ends with the same text', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(IGNORED, 'https://notopensea.io'),
    ).toBe(true);
  });

  it('returns true for an origin that is not ignored', () => {
    expect(
      getIsRevokeApprovalsAllowedForOrigin(IGNORED, 'https://app.uniswap.org'),
    ).toBe(true);
  });

  it('returns true when the origin is missing or not a URL', () => {
    expect(getIsRevokeApprovalsAllowedForOrigin(IGNORED, undefined)).toBe(true);
    expect(getIsRevokeApprovalsAllowedForOrigin(IGNORED, 'metamask')).toBe(
      true,
    );
  });
});

describe('getApprovalResets', () => {
  describe('ERC-20 approve', () => {
    it('resets a non-zero approve of a token the batch spends', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([
        {
          nestedTransactionIndex: 0,
          kind: 'erc20',
          to: TOKEN_MOCK,
          data: erc20Interface.encodeFunctionData('approve', [SPENDER_MOCK, 0]),
          spender: SPENDER_MOCK,
          tokenAddress: TOKEN_MOCK,
        },
      ]);
    });

    it('matches the token standard case-insensitively', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('erc20'),
      });

      expect(resets).toHaveLength(1);
    });

    it('does not reset an approve with amount 0', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 0)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('does not reset an ERC-1155 approve', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC1155'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('does not reset when the token standard is unknown', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock(undefined),
      });

      expect(resets).toStrictEqual([]);
    });

    it('does not reset when the token standard lookup throws', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: jest.fn().mockRejectedValue(new Error('RPC down')),
      });

      expect(resets).toStrictEqual([]);
    });

    it('resets an approve whose token is not spent', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: decreaseSimulation(OTHER_TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([
        expect.objectContaining({ kind: 'erc20', tokenAddress: TOKEN_MOCK }),
      ]);
    });

    it('resets an approve when the simulation has no balance changes', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        simulationData: { tokenBalanceChanges: [] },
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toHaveLength(1);
    });

    it('does not reset when there is no simulation', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC20_APPROVE_MOCK(SPENDER_MOCK, 100)],
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([]);
    });
  });

  describe('ERC-721 approve', () => {
    it('resets the approval of a token that stays when another token from the collection is spent', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(SPENDER_MOCK, 5)],
        simulationData: nftDecreaseSimulation('0x7'),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([
        {
          nestedTransactionIndex: 0,
          kind: 'erc721',
          to: COLLECTION_MOCK,
          data: erc20Interface.encodeFunctionData('approve', [
            ZERO_ADDRESS_MOCK,
            5,
          ]),
          spender: SPENDER_MOCK,
          tokenAddress: COLLECTION_MOCK,
          tokenId: '0x5',
        },
      ]);
    });

    it('does not reset the approval of a token the batch transfers', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(SPENDER_MOCK, 5)],
        simulationData: nftDecreaseSimulation('0x5'),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('matches the transferred token ID regardless of hex padding', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(SPENDER_MOCK, 5)],
        simulationData: nftDecreaseSimulation('0x05'),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('resets the approval of token ID 0', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(SPENDER_MOCK, 0)],
        simulationData: nftDecreaseSimulation('0x7'),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([
        expect.objectContaining({
          kind: 'erc721',
          tokenId: '0x0',
          data: erc20Interface.encodeFunctionData('approve', [
            ZERO_ADDRESS_MOCK,
            0,
          ]),
        }),
      ]);
    });

    it('does not reset an approval to the zero address', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(ZERO_ADDRESS_MOCK, 5)],
        simulationData: nftDecreaseSimulation('0x7'),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('resets when the collection is not spent', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(SPENDER_MOCK, 5)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([
        expect.objectContaining({ kind: 'erc721', tokenId: '0x5' }),
      ]);
    });

    it('does not reset when there is no simulation', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [ERC721_APPROVE_MOCK(SPENDER_MOCK, 5)],
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([]);
    });
  });

  describe('Permit2 approve', () => {
    it('resets a non-zero Permit2 approve', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          PERMIT2_APPROVE_MOCK(TOKEN_MOCK, SPENDER_MOCK, 100),
        ],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([
        {
          nestedTransactionIndex: 0,
          kind: 'permit2',
          to: PERMIT2_MOCK,
          data: permit2Interface.encodeFunctionData('approve', [
            TOKEN_MOCK,
            SPENDER_MOCK,
            0,
            0,
          ]),
          spender: SPENDER_MOCK,
          tokenAddress: TOKEN_MOCK,
        },
      ]);
    });

    it('does not reset a Permit2 approve with amount 0', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [PERMIT2_APPROVE_MOCK(TOKEN_MOCK, SPENDER_MOCK, 0)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('resets a Permit2 approve whose token is not spent', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          PERMIT2_APPROVE_MOCK(TOKEN_MOCK, SPENDER_MOCK, 100),
        ],
        simulationData: decreaseSimulation(OTHER_TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([
        expect.objectContaining({ kind: 'permit2', tokenAddress: TOKEN_MOCK }),
      ]);
    });

    it('does not check the token standard for Permit2 approves', async () => {
      const getTokenStandard = getTokenStandardMock('ERC721');

      const resets = await getApprovalResets({
        nestedTransactions: [
          PERMIT2_APPROVE_MOCK(TOKEN_MOCK, SPENDER_MOCK, 100),
        ],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard,
      });

      expect(getTokenStandard).not.toHaveBeenCalled();
      expect(resets).toHaveLength(1);
    });
  });

  describe('setApprovalForAll', () => {
    it('resets setApprovalForAll(operator, true)', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [SET_APPROVAL_FOR_ALL_MOCK(OPERATOR_MOCK, true)],
        simulationData: decreaseSimulation(COLLECTION_MOCK),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([
        {
          nestedTransactionIndex: 0,
          kind: 'approvalForAll',
          to: COLLECTION_MOCK,
          data: approvalForAllInterface.encodeFunctionData(
            'setApprovalForAll',
            [OPERATOR_MOCK, false],
          ),
          spender: OPERATOR_MOCK,
          tokenAddress: COLLECTION_MOCK,
        },
      ]);
    });

    it('does not reset setApprovalForAll(operator, false)', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [SET_APPROVAL_FOR_ALL_MOCK(OPERATOR_MOCK, false)],
        simulationData: decreaseSimulation(COLLECTION_MOCK),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('resets setApprovalForAll on a collection that is not spent', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [SET_APPROVAL_FOR_ALL_MOCK(OPERATOR_MOCK, true)],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC721'),
      });

      expect(resets).toStrictEqual([
        expect.objectContaining({ kind: 'approvalForAll' }),
      ]);
    });
  });

  describe('out of scope', () => {
    it('does not reset increaseAllowance', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          {
            data: erc20Interface.encodeFunctionData('increaseAllowance', [
              SPENDER_MOCK,
              100,
            ]) as Hex,
            to: TOKEN_MOCK,
          },
        ],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([]);
    });

    it('does not reset nested calls that are not approvals', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          {
            data: erc20Interface.encodeFunctionData('approve', [
              SPENDER_MOCK,
              0,
            ]) as Hex,
            to: TOKEN_MOCK,
          },
          { data: '0x', to: OTHER_SPENDER_MOCK, value: '0x1' },
        ],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets).toStrictEqual([]);
    });
  });

  describe('approve-only batch', () => {
    it('resets every approval', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          ERC20_APPROVE_MOCK(SPENDER_MOCK, 100),
          PERMIT2_APPROVE_MOCK(OTHER_TOKEN_MOCK, OTHER_SPENDER_MOCK, 100),
        ],
        simulationData: { tokenBalanceChanges: [] },
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(resets.map(({ kind }) => kind)).toStrictEqual([
        'permit2',
        'erc20',
      ]);
    });
  });

  describe('multiple grants', () => {
    it('gives each grant its own reset and returns them in reverse grant order', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          ERC20_APPROVE_MOCK(SPENDER_MOCK, 100),
          PERMIT2_APPROVE_MOCK(OTHER_TOKEN_MOCK, OTHER_SPENDER_MOCK, 50),
          SET_APPROVAL_FOR_ALL_MOCK(OPERATOR_MOCK, true),
        ],
        simulationData: {
          tokenBalanceChanges: [
            ...decreaseSimulation(TOKEN_MOCK).tokenBalanceChanges,
            ...decreaseSimulation(OTHER_TOKEN_MOCK).tokenBalanceChanges,
            ...decreaseSimulation(COLLECTION_MOCK).tokenBalanceChanges,
          ],
        },
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(
        resets.map(({ nestedTransactionIndex }) => nestedTransactionIndex),
      ).toStrictEqual([2, 1, 0]);
      expect(resets.map(({ kind }) => kind)).toStrictEqual([
        'approvalForAll',
        'permit2',
        'erc20',
      ]);
    });

    it('keeps duplicate grants of the same spender as separate resets', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          ERC20_APPROVE_MOCK(SPENDER_MOCK, 100),
          ERC20_APPROVE_MOCK(SPENDER_MOCK, 200),
        ],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(
        resets.map(({ nestedTransactionIndex }) => nestedTransactionIndex),
      ).toStrictEqual([1, 0]);
    });

    it('skips only the grants that do not qualify', async () => {
      const resets = await getApprovalResets({
        nestedTransactions: [
          ERC20_APPROVE_MOCK(SPENDER_MOCK, 100, OTHER_TOKEN_MOCK),
          ERC20_APPROVE_MOCK(SPENDER_MOCK, 100),
          ERC20_APPROVE_MOCK(OTHER_SPENDER_MOCK, 0),
        ],
        simulationData: decreaseSimulation(TOKEN_MOCK),
        getTokenStandard: getTokenStandardMock('ERC20'),
      });

      expect(
        resets.map(({ nestedTransactionIndex }) => nestedTransactionIndex),
      ).toStrictEqual([1, 0]);
    });
  });
});
