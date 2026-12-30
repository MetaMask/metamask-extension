import type { GasFeeToken } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { NATIVE_TOKEN_ADDRESS } from '../../../../shared/constants/transaction';

/**
 * Returns the gas fee token the confirmation selects automatically when the
 * native balance cannot cover gas: the first offered token, skipping the
 * native token unless it can be paid through a smart transaction.
 *
 * @param options - Options.
 * @param options.gasFeeTokens - Gas fee tokens offered for the transaction.
 * @param options.isSmartTransaction - Whether smart transactions are enabled.
 * @param options.excludeNativeTokenForFee - Whether the native token is excluded.
 * @returns The token address, or undefined if none would be selected.
 */
export function getAutomaticGasFeeTokenAddress({
  gasFeeTokens,
  isSmartTransaction,
  excludeNativeTokenForFee,
}: {
  gasFeeTokens?: GasFeeToken[];
  isSmartTransaction: boolean;
  excludeNativeTokenForFee?: boolean;
}): Hex | undefined {
  const firstAddress = gasFeeTokens?.[0]?.tokenAddress;

  if (
    (!isSmartTransaction || excludeNativeTokenForFee) &&
    firstAddress === NATIVE_TOKEN_ADDRESS
  ) {
    return gasFeeTokens?.[1]?.tokenAddress;
  }

  return firstAddress;
}
