import { isStellarAddress } from '../../../../../../shared/lib/multichain/accounts';
import { Numeric } from '../../../../../../shared/lib/Numeric';
import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { toTokenMinimalUnit } from '../../../utils/send';
import type { GetMaxSendableAmount } from './types';

/**
 * Returns the maximum sendable amount for a Stellar asset in display units.
 *
 * The Stellar Snap subtracts the network base fee and the account's minimum
 * reserve requirement from the balance (and returns the asset balance when the
 * reserve is covered). When the Snap cannot quote a non-zero amount, fall back
 * to the full asset balance because the client has no chain-accurate source
 * for the current base fee or reserve requirement; the Snap remains the source
 * of truth for those values.
 *
 * @param request - The max sendable amount request.
 * @param request.fromAccount - The account sending the asset.
 * @param request.assetId - The CAIP asset id to quote.
 * @param request.toAddress - Optional recipient used for a tighter quote.
 * @param request.balance - The asset balance in display and minimal units.
 * @returns The max sendable amount in display units.
 */
export const getStellarMaxSendableAmount: GetMaxSendableAmount = async ({
  fromAccount,
  assetId,
  toAddress,
  balance,
}) => {
  try {
    const result = await getMaxSendableAmountMultichain(fromAccount, {
      accountId: fromAccount.id,
      assetId,
      // Passing the recipient when it is already known gives a tighter quote.
      ...(toAddress && isStellarAddress(toAddress) ? { toAddress } : {}),
    });

    if (result?.amount && !new Numeric(result.amount, 10).isZero()) {
      return result.amount;
    }
  } catch {
    // Snap unavailable or not installed: fall back to the full balance below.
  }

  if (
    balance.rawBalanceNumeric.isNegative() ||
    balance.rawBalanceNumeric.isZero()
  ) {
    return '0';
  }

  return (
    toTokenMinimalUnit(
      balance.rawBalanceNumeric.toString(),
      balance.decimals,
      10,
    ) ?? '0'
  );
};
