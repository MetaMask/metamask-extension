import { Hex, add0x } from '@metamask/byte-utils';
import { BigNumber } from 'bignumber.js';
import { Interface } from '@ethersproject/abi';
import { parseApprovalTransactionData } from '../transaction.utils';

const SIGNATURE_LEGACY = 'function approve(address,uint256)';
const SIGNATURE_PERMIT2 = 'function approve(address,address,uint160,uint48)';
const SIGNATURE_INCREASE_ALLOWANCE =
  'function increaseAllowance(address,uint256)';
const SIGNATURE_SET_APPROVAL_FOR_ALL =
  'function setApprovalForAll(address,bool)';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const approveInterface = new Interface([SIGNATURE_LEGACY]);
const permit2ApproveInterface = new Interface([SIGNATURE_PERMIT2]);
const setApprovalForAllInterface = new Interface([
  SIGNATURE_SET_APPROVAL_FOR_ALL,
]);

export function updateApprovalAmount(
  originalData: Hex,
  newAmount: string | number | BigNumber,
  decimals: number,
): Hex {
  const { name, tokenAddress } =
    parseApprovalTransactionData(originalData) ?? {};

  if (!name) {
    throw new Error('Invalid approval transaction data');
  }

  const multiplier = new BigNumber(10).pow(decimals);
  const value = add0x(
    new BigNumber(typeof newAmount === 'number' ? String(newAmount) : newAmount)
      .times(multiplier)
      .toString(16),
  );

  let signature = tokenAddress ? SIGNATURE_PERMIT2 : SIGNATURE_LEGACY;

  if (name === 'increaseAllowance') {
    signature = SIGNATURE_INCREASE_ALLOWANCE;
  }

  const iface = new Interface([signature]);
  const decoded = iface.decodeFunctionData(name, originalData);

  if (signature === SIGNATURE_PERMIT2) {
    return iface.encodeFunctionData(name, [
      tokenAddress,
      decoded[1],
      value,
      decoded[3],
    ]) as Hex;
  }

  return iface.encodeFunctionData(name, [decoded[0], value]) as Hex;
}

/**
 * Encodes an ERC-20 `approve(spender, 0)` call that resets an allowance.
 *
 * @param spender - The spender whose allowance is reset.
 * @returns The encoded calldata.
 */
export function buildErc20ApprovalResetData(spender: Hex): Hex {
  return approveInterface.encodeFunctionData('approve', [spender, 0]) as Hex;
}

/**
 * Encodes an ERC-721 `approve(address(0), tokenId)` call that clears the
 * approval of a single token.
 *
 * @param tokenId - The ID of the token whose approval is cleared.
 * @returns The encoded calldata.
 */
export function buildErc721ApprovalResetData(tokenId: Hex): Hex {
  return approveInterface.encodeFunctionData('approve', [
    ZERO_ADDRESS,
    tokenId,
  ]) as Hex;
}

/**
 * Encodes a Permit2 `approve(token, spender, 0, 0)` call that resets an
 * allowance and expires it immediately.
 *
 * @param tokenAddress - The token whose Permit2 allowance is reset.
 * @param spender - The spender whose allowance is reset.
 * @returns The encoded calldata.
 */
export function buildPermit2ApprovalResetData(
  tokenAddress: Hex,
  spender: Hex,
): Hex {
  return permit2ApproveInterface.encodeFunctionData('approve', [
    tokenAddress,
    spender,
    0,
    0,
  ]) as Hex;
}

/**
 * Encodes a `setApprovalForAll(operator, false)` call that revokes an
 * operator approval.
 *
 * @param operator - The operator whose approval is revoked.
 * @returns The encoded calldata.
 */
export function buildApprovalForAllResetData(operator: Hex): Hex {
  return setApprovalForAllInterface.encodeFunctionData('setApprovalForAll', [
    operator,
    false,
  ]) as Hex;
}
