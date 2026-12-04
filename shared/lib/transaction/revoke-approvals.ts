import type { RemoteFeatureFlagControllerState } from '@metamask/remote-feature-flag-controller';
import type {
  NestedTransactionMetadata,
  SimulationData,
} from '@metamask/transaction-controller';
import { Hex, createProjectLogger } from '@metamask/utils';
import { Interface } from '@ethersproject/abi';
import type { BigNumber } from 'bignumber.js';
import { parseApprovalTransactionData } from '../transaction.utils';

const REVOKE_APPROVALS_FEATURE_FLAG = 'confirmations_revoke_approvals';

const ERC20_STANDARD = 'erc20';

const SIGNATURE_ERC20_APPROVE = 'function approve(address,uint256)';
const SIGNATURE_PERMIT2_APPROVE =
  'function approve(address,address,uint160,uint48)';
const SIGNATURE_SET_APPROVAL_FOR_ALL =
  'function setApprovalForAll(address,bool)';

const log = createProjectLogger('revoke-approvals');

const erc20Interface = new Interface([SIGNATURE_ERC20_APPROVE]);
const permit2Interface = new Interface([SIGNATURE_PERMIT2_APPROVE]);
const setApprovalForAllInterface = new Interface([
  SIGNATURE_SET_APPROVAL_FOR_ALL,
]);

/**
 * Remote feature flag that turns on the revoke of in-batch approvals.
 */
type RevokeApprovalsFeatureFlag = {
  enabled?: boolean;
};

type RemoteFlagsWithRevokeApprovals = {
  /* eslint-disable-next-line @typescript-eslint/naming-convention */
  confirmations_revoke_approvals?: RevokeApprovalsFeatureFlag;
};

type FeatureFlagSource = Pick<
  RemoteFeatureFlagControllerState,
  'remoteFeatureFlags'
>;

/**
 * A reset call that clears an approval granted by a nested call in the same
 * batch.
 */
export type ApprovalReset = {
  /** Index of the nested transaction that grants the approval. */
  nestedTransactionIndex: number;

  /** Kind of approval being reset. */
  kind: 'erc20' | 'permit2' | 'approvalForAll';

  /** Contract to call for the reset, the same contract as the grant. */
  to: Hex;

  /** Encoded calldata of the reset. */
  data: Hex;

  /** Spender or operator whose approval is reset. */
  spender: Hex;

  /** Token whose approval is reset. */
  tokenAddress: Hex;
};

/**
 * Whether revoking in-batch approvals is enabled via the `REVOKE_APPROVALS`
 * build flag. Intended for development until the user-facing option is
 * designed.
 *
 * @returns Whether the build enables revoking in-batch approvals.
 */
export function isRevokeApprovalsBuildEnabled(): boolean {
  return process.env.REVOKE_APPROVALS?.toString() === 'true';
}

/**
 * Whether revoking in-batch approvals is enabled. Requires both the
 * `REVOKE_APPROVALS` build flag and the `enabled` field of the
 * `confirmations_revoke_approvals` remote feature flag, which defaults to
 * `false` when the flag or field is absent.
 *
 * @param source - An object holding the remote feature flags.
 * @returns Whether revoking in-batch approvals is enabled.
 */
export function getIsRevokeApprovalsEnabled(
  source: FeatureFlagSource,
): boolean {
  return (
    isRevokeApprovalsBuildEnabled() &&
    (getRevokeApprovalsFlag(source)?.enabled ?? false)
  );
}

/**
 * Builds the reset calls for the approvals granted in a batch whose token is
 * spent by the same transaction.
 *
 * Resets are returned in reverse grant order, so the last grant is reset
 * first. ERC-721 single-token approvals are skipped, because `approve` shares
 * its selector with ERC-20 and a zero amount would approve token #0 instead.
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
    if (!isPositive(amountOrTokenId) || !isSpent(to, simulationData)) {
      return undefined;
    }

    const standard = await lookupTokenStandard(getTokenStandard, to);

    if (standard !== ERC20_STANDARD) {
      log('Skipping approve reset - token is not ERC-20', {
        standard,
        to,
      });
      return undefined;
    }

    return {
      data: erc20Interface.encodeFunctionData('approve', [spender, 0]) as Hex,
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

function getRevokeApprovalsFlag({
  remoteFeatureFlags,
}: FeatureFlagSource): RevokeApprovalsFeatureFlag | undefined {
  return (remoteFeatureFlags as RemoteFlagsWithRevokeApprovals)?.[
    REVOKE_APPROVALS_FEATURE_FLAG
  ];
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
