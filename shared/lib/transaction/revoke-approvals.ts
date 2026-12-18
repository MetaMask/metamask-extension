import type { RemoteFeatureFlagControllerState } from '@metamask/remote-feature-flag-controller';
import type {
  NestedTransactionMetadata,
  SimulationData,
} from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import { Hex, add0x } from '@metamask/byte-utils';
import type { BigNumber } from 'bignumber.js';
import { parseApprovalTransactionData } from '../transaction.utils';
import {
  buildApprovalForAllResetData,
  buildErc20ApprovalResetData,
  buildErc721ApprovalResetData,
  buildPermit2ApprovalResetData,
} from '../transactions/approvals';

const REVOKE_APPROVALS_FEATURE_FLAG = 'confirmations_revoke_approvals';

const ERC20_STANDARD = 'erc20';
const ERC721_STANDARD = 'erc721';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const log = createProjectLogger('revoke-approvals');

/**
 * Remote feature flag that turns on the revoke of in-batch approvals.
 */
type RevokeApprovalsFeatureFlag = {
  enabled?: boolean;

  /**
   * Dapp hostnames whose transactions keep their approvals, for dapps that
   * need an approval to outlive the transaction. An entry also covers its
   * subdomains.
   */
  ignoredOrigins?: string[];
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
 * Reads the `enabled` field from the `confirmations_revoke_approvals` remote
 * feature flag. Defaults to `false` when the flag or field is absent.
 *
 * @param source - An object holding the remote feature flags.
 * @returns Whether revoking in-batch approvals is enabled.
 */
export function getIsRevokeApprovalsEnabled(
  source: FeatureFlagSource,
): boolean {
  return getRevokeApprovalsFlag(source)?.enabled ?? false;
}

/**
 * Whether approvals may be revoked for a transaction from the given origin.
 * Requires the `confirmations_revoke_approvals` remote flag to be enabled and
 * the origin's hostname, or a parent domain of it, not to be listed in
 * `ignoredOrigins`.
 *
 * @param source - An object holding the remote feature flags.
 * @param origin - The origin of the transaction.
 * @returns Whether approvals may be revoked.
 */
export function getIsRevokeApprovalsAllowedForOrigin(
  source: FeatureFlagSource,
  origin?: string,
): boolean {
  if (!getIsRevokeApprovalsEnabled(source)) {
    return false;
  }

  const hostname = getHostname(origin);

  if (!hostname) {
    return true;
  }

  const ignoredOrigins = getRevokeApprovalsFlag(source)?.ignoredOrigins ?? [];

  return !ignoredOrigins.some((entry) => {
    const ignored = getHostname(entry) ?? entry.toLowerCase();
    return hostname === ignored || hostname.endsWith(`.${ignored}`);
  });
}

/**
 * Builds the reset calls for every approval granted in a batch, so no
 * approval granted by the transaction is left behind.
 *
 * Resets are returned in reverse grant order, so the last grant is reset
 * first. ERC-20 and ERC-721 share the `approve` selector, so the token
 * standard decides which reset is built. An ERC-721 approval is only reset
 * when the approved token stays in the account, because the transfer of the
 * token already clears it and a reset would then revert the batch. Without a
 * simulation that can't be known, so no resets are built.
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

  if (!simulationData) {
    return resets;
  }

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
    if (!isPositive(amountOrTokenId)) {
      return undefined;
    }

    return {
      data: buildPermit2ApprovalResetData(tokenAddress, spender),
      kind: 'permit2',
      nestedTransactionIndex,
      spender,
      to,
      tokenAddress,
    };
  }

  if (name === 'approve') {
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
      data: buildErc20ApprovalResetData(spender),
      kind: 'erc20',
      nestedTransactionIndex,
      spender,
      to,
      tokenAddress: to,
    };
  }

  if (isApproveAll) {
    return {
      data: buildApprovalForAllResetData(spender),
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
    data: buildErc721ApprovalResetData(tokenIdHex),
    kind: 'erc721',
    nestedTransactionIndex,
    spender,
    to,
    tokenAddress: to,
    tokenId: tokenIdHex,
  };
}

function getRevokeApprovalsFlag({
  remoteFeatureFlags,
}: FeatureFlagSource): RevokeApprovalsFeatureFlag | undefined {
  return (remoteFeatureFlags as RemoteFlagsWithRevokeApprovals)?.[
    REVOKE_APPROVALS_FEATURE_FLAG
  ];
}

function getHostname(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value).hostname.toLowerCase() || undefined;
  } catch {
    return undefined;
  }
}

function isPositive(amount: BigNumber | undefined): boolean {
  return amount?.gt(0) ?? false;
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
