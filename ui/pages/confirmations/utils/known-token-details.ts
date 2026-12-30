import { BigNumber } from 'bignumber.js';
import type { Hex } from '@metamask/byte-utils';
import { toAssetId } from '../../../../shared/lib/asset-utils';
import { getInternalAccountByAddress } from '../../../selectors/accounts';
import { getAssetsBalance, getAssetsInfo } from '../../../selectors/assets';

export type KnownErc20Details = {
  decimals: string;
  symbol: string;
  /** Raw balance in the token's base units. */
  balance: string;
};

type KnownTokenState = Parameters<typeof getInternalAccountByAddress>[0] &
  Parameters<typeof getAssetsInfo>[0];

/**
 * Reads an ERC-20 the wallet already knows about from AssetsController state.
 *
 * @param state - Redux state.
 * @param tokenAddress - The token contract address.
 * @param userAddress - The account holding the token.
 * @param chainId - The token's chain.
 * @returns The token's details, or `undefined` unless both its metadata and
 * the account's balance are in state.
 */
export function selectKnownErc20Details(
  state: KnownTokenState,
  tokenAddress?: string,
  userAddress?: string,
  chainId?: string,
): KnownErc20Details | undefined {
  if (!tokenAddress || !userAddress || !chainId) {
    return undefined;
  }

  const assetId = toAssetId(tokenAddress, chainId as Hex);
  if (!assetId) {
    return undefined;
  }
  const info = getAssetsInfo(state)[assetId];
  const account = getInternalAccountByAddress(state, userAddress);
  const balance = account
    ? getAssetsBalance(state)[account.id]?.[assetId]
    : undefined;

  if (
    info?.type !== 'erc20' ||
    info.decimals === undefined ||
    !info.symbol ||
    !balance
  ) {
    return undefined;
  }

  return {
    decimals: String(info.decimals),
    symbol: info.symbol,
    // State holds the amount in display units; callers expect base units.
    balance: new BigNumber(balance.amount)
      .times(new BigNumber(10).pow(info.decimals))
      .toFixed(0),
  };
}
