import { TOKEN_VALUE_UNLIMITED_THRESHOLD } from '../../ui/pages/confirmations/components/confirm/info/shared/constants';
import { getSignedTypedData } from './signed-typed-data-values';

// Revoke exactly at amount zero, Unlimited exactly at the threshold; never both.

export type ApprovalLabels = { revoke: boolean; unlimited: boolean };

/** The threshold in raw units of a token with `decimals` decimals. */
export const unlimitedThresholdRaw = (decimals: number): bigint =>
  BigInt(TOKEN_VALUE_UNLIMITED_THRESHOLD) * 10n ** BigInt(decimals);

/** The labels for an amount in raw units, exact for any uint256. */
export const expectedLabels = (
  rawAmount: bigint,
  decimals: number,
): ApprovalLabels => ({
  revoke: rawAmount === 0n,
  unlimited: rawAmount >= unlimitedThresholdRaw(decimals),
});

/** A DAI-style permit's `allowed` flag stands for zero (false) or unlimited (true). */
export const expectedDaiLabels = (allowed: boolean): ApprovalLabels => ({
  revoke: !allowed,
  unlimited: allowed,
});

/** The EIP-2612 `value` the signer encodes, or `undefined` when none is declared. */
export const signedPermitAmount = (
  typedDataText: string,
): bigint | undefined => {
  const { value } = getSignedTypedData(typedDataText).message;
  return typeof value === 'bigint' ? value : undefined;
};

/** The DAI `allowed` flag the signer encodes, or `undefined` when none is declared. */
export const signedPermitAllowed = (
  typedDataText: string,
): boolean | undefined => {
  const { allowed } = getSignedTypedData(typedDataText).message;
  return typeof allowed === 'boolean' ? allowed : undefined;
};
