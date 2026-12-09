import type {
  NestedTransactionMetadata,
  SimulationData,
} from '@metamask/transaction-controller';
import { Hex, add0x, createProjectLogger } from '@metamask/utils';
import { Interface } from '@ethersproject/abi';
import type { BigNumber } from 'bignumber.js';
import { parseApprovalTransactionData } from '../transaction.utils';

const ERC20_STANDARD = 'erc20';
const ERC721_STANDARD = 'erc721';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

// Shared by ERC-20 `approve(spender, amount)` and ERC-721 `approve(to, tokenId)`.
const SIGNATURE_APPROVE = 'function approve(address,uint256)';
const SIGNATURE_PERMIT2_APPROVE =
  'function approve(address,address,uint160,uint48)';
const SIGNATURE_SET_APPROVAL_FOR_ALL =
  'function setApprovalForAll(address,bool)';

const log = createProjectLogger('revoke-approvals');

const approveInterface = new Interface([SIGNATURE_APPROVE]);
const permit2Interface = new Interface([SIGNATURE_PERMIT2_APPROVE]);
const setApprovalForAllInterface = new Interface([
  SIGNATURE_SET_APPROVAL_FOR_ALL,
]);

/**
 * A reset call that clears an approval granted by a nested call in the same
 * batch.
 */
export type ApprovalReset = {
  /** Index of the nested transaction that grants the approval. */
  nestedTransactionIndex: number;

  /** Kind of approval being reset. */
  kind: 'erc20' | 'erc721' | 'permit2' | 'approvalForAll';

  /** Contract to call for the reset, the same contract as the grant. */
  to: Hex;

  /** Encoded calldata of the reset. */
  data: Hex;

  /** Spender or operator whose approval is reset. */
  spender: Hex;

  /** Token whose approval is reset. */
  tokenAddress: Hex;

  /** ID of the ERC-721 token whose approval is reset. */
  tokenId?: Hex;
};

/**
 * Whether revoking in-batch approvals is enabled, via the `REVOKE_APPROVALS`
 * build flag. Intended for development until the user-facing option is
 * designed.
 *
 * @returns Whether revoking in-batch approvals is enabled.
 */
export function isRevokeApprovalsEnabled(): boolean {
  return process.env.REVOKE_APPROVALS?.toString() === 'true';
}

/**
 * Builds the reset calls for the approvals granted in a batch whose token is
 * spent by the same transaction.
 *
 * Resets are returned in reverse grant order, so the last grant is reset
 * first. ERC-20 and ERC-721 share the `approve` selector, so the token
 * standard decides which reset is built. An ERC-721 approval is only reset
 * when the approved token stays in the account, because the transfer of the
 * token already clears it and a reset would then revert the batch.
 *
 * @param args - The arguments object.
 * @param args.nestedTransactions - The nested calls of the batch.
 * @param args.simulationData - The simulation of the batch.
 * @param args.getTokenStandard - Resolves the token standard of a contract.
 * @returns The reset calls to append after the original calls.
 */
export async function getApprovalResets({
  nestedTransactions,
  simulationData,
  getTokenStandard,
}: {
  nestedTransactions: NestedTransactionMetadata[];
  simulationData?: SimulationData;
  getTokenStandard: (address: Hex) => Promise<string | undefined>;
}): Promise<ApprovalReset[]> {
  const resets: ApprovalReset[] = [];

  for (const [nestedTransactionIndex, nested] of nestedTransactions.entries()) {
    const reset = await getApprovalReset({
      getTokenStandard,
      nested,
      nestedTransactionIndex,
      simulationData,
    });

    if (reset) {
      resets.push(reset);
    }
  }

  return resets.reverse();
}

async function getApprovalReset({
  getTokenStandard,
  nested,
  nestedTransactionIndex,
  simulationData,
}: {
  getTokenStandard: (address: Hex) => Promise<string | undefined>;
  nested: NestedTransactionMetadata;
  nestedTransactionIndex: number;
  simulationData?: SimulationData;
}): Promise<ApprovalReset | undefined> {
  const { data, to } = nested;

  if (!data || !to) {
    return undefined;
  }

  const parsed = parseApprovalTransactionData(data);

  if (!parsed?.spender) {
    return undefined;
  }

  const { amountOrTokenId, isApproveAll, name, spender, tokenAddress } = parsed;

  if (name === 'approve' && tokenAddress) {
    if (
      !isPositive(amountOrTokenId) ||
      !isSpent(tokenAddress, simulationData)
    ) {
      return undefined;
    }

    return {
      data: permit2Interface.encodeFunctionData('approve', [
        tokenAddress,
        spender,
        0,
        0,
      ]) as Hex,
      kind: 'permit2',
      nestedTransactionIndex,
      spender,
      to,
      tokenAddress,
    };
  }

  if (name === 'approve') {
    if (!isSpent(to, simulationData)) {
      return undefined;
    }

    const standard = await lookupTokenStandard(getTokenStandard, to);

    if (standard === ERC721_STANDARD) {
      return getErc721ApprovalReset({
        nestedTransactionIndex,
        simulationData,
        spender,
        to,
        tokenId: amountOrTokenId,
      });
    }

    if (standard !== ERC20_STANDARD) {
      log('Skipping approve reset - unsupported token standard', {
        standard,
        to,
      });
      return undefined;
    }

    if (!isPositive(amountOrTokenId)) {
      return undefined;
    }

    return {
      data: approveInterface.encodeFunctionData('approve', [spender, 0]) as Hex,
      kind: 'erc20',
      nestedTransactionIndex,
      spender,
      to,
      tokenAddress: to,
    };
  }

  if (isApproveAll && isSpent(to, simulationData)) {
    return {
      data: setApprovalForAllInterface.encodeFunctionData('setApprovalForAll', [
        spender,
        false,
      ]) as Hex,
      kind: 'approvalForAll',
      nestedTransactionIndex,
      spender,
      to,
      tokenAddress: to,
    };
  }

  return undefined;
}

function getErc721ApprovalReset({
  nestedTransactionIndex,
  simulationData,
  spender,
  to,
  tokenId,
}: {
  nestedTransactionIndex: number;
  simulationData?: SimulationData;
  spender: Hex;
  to: Hex;
  tokenId?: BigNumber;
}): ApprovalReset | undefined {
  if (!tokenId || spender.toLowerCase() === ZERO_ADDRESS) {
    return undefined;
  }

  const tokenIdHex = add0x(tokenId.toString(16));

  // Transferring the token clears its approval, and a reset would revert
  // because the account no longer owns it.
  if (isTokenIdSpent(to, tokenIdHex, simulationData)) {
    return undefined;
  }

  return {
    data: approveInterface.encodeFunctionData('approve', [
      ZERO_ADDRESS,
      tokenIdHex,
    ]) as Hex,
    kind: 'erc721',
    nestedTransactionIndex,
    spender,
    to,
    tokenAddress: to,
    tokenId: tokenIdHex,
  };
}

function isPositive(amount: BigNumber | undefined): boolean {
  return amount?.gt(0) ?? false;
}

function isSpent(token: string, simulationData?: SimulationData): boolean {
  const normalized = token.toLowerCase();

  return (simulationData?.tokenBalanceChanges ?? []).some(
    ({ address, isDecrease }) =>
      isDecrease && address.toLowerCase() === normalized,
  );
}

function isTokenIdSpent(
  token: string,
  tokenId: Hex,
  simulationData?: SimulationData,
): boolean {
  const normalizedToken = token.toLowerCase();
  const normalizedId = BigInt(tokenId);

  return (simulationData?.tokenBalanceChanges ?? []).some(
    ({ address, id, isDecrease }) =>
      isDecrease &&
      address.toLowerCase() === normalizedToken &&
      id !== undefined &&
      BigInt(id) === normalizedId,
  );
}

async function lookupTokenStandard(
  getTokenStandard: (address: Hex) => Promise<string | undefined>,
  address: Hex,
): Promise<string | undefined> {
  try {
    return (await getTokenStandard(address))?.toLowerCase();
  } catch (error) {
    log('Token standard lookup failed', { address, error });
    return undefined;
  }
}
