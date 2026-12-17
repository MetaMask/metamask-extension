import type {
  AssetsControllerState,
  FungibleAssetPrice,
} from '@metamask/assets-controller';
import {
  USDC_ARBITRUM_MAINNET_ADDRESS,
  USDC_ARBITRUM_TESTNET_ADDRESS,
} from '@metamask/perps-controller';
import { hexToBigInt } from '@metamask/utils';
import type { CaipAssetType, Hex } from '@metamask/utils';
import { CHAIN_IDS } from '../../../../shared/constants/network';
import { encodeEvmAssetId } from '../../../../shared/lib/transaction/pay-token';

/** Arbitrum Sepolia USDC2, the token a Hyperliquid testnet deposit transfers. */
const TESTNET_USDC_ASSET_ID = encodeEvmAssetId({
  address: USDC_ARBITRUM_TESTNET_ADDRESS as Hex,
  chainId: CHAIN_IDS.ARBITRUM_SEPOLIA,
});

/** Arbitrum USDC, which a Hyperliquid mainnet deposit transfers. */
const MAINNET_USDC_ASSET_ID = encodeEvmAssetId({
  address: USDC_ARBITRUM_MAINNET_ADDRESS as Hex,
  chainId: CHAIN_IDS.ARBITRUM,
});

type AssetsPrice = AssetsControllerState['assetsPrice'];

function getFungiblePrice(
  assetsPrice: AssetsPrice,
  assetId: CaipAssetType,
): FungibleAssetPrice | undefined {
  const price = assetsPrice[assetId];
  return price?.assetPriceType === 'fungible' ? price : undefined;
}

/**
 * The keys an ERC-20 asset can have in state, found the way MetaMask Pay
 * resolves them: the checksummed ID first, then any key that matches it
 * case-insensitively, such as a lowercase entry indexed before the checksummed
 * one.
 *
 * @param state - `AssetsController` state.
 * @param assetId - Checksummed CAIP-19 asset ID.
 * @returns The matching asset IDs, the checksummed one first.
 */
function getErc20AssetIds(
  state: AssetsControllerState,
  assetId: CaipAssetType,
): CaipAssetType[] {
  const target = assetId.toLowerCase();
  const variants = (Object.keys(state.assetsInfo) as CaipAssetType[]).filter(
    (key) => key !== assetId && key.toLowerCase() === target,
  );

  return [assetId, ...variants];
}

function getErc20Price(
  state: AssetsControllerState,
  assetId: CaipAssetType,
): FungibleAssetPrice | undefined {
  return getErc20AssetIds(state, assetId)
    .map((key) => getFungiblePrice(state.assetsPrice, key))
    .find(Boolean);
}

/**
 * The chain's native asset keys, found the way MetaMask Pay resolves them: by
 * their `native` type, since native keys differ between chains.
 *
 * @param state - `AssetsController` state.
 * @param chainId - Hex chain ID.
 * @returns The chain's native asset IDs.
 */
function getNativeAssetIds(
  state: AssetsControllerState,
  chainId: Hex,
): CaipAssetType[] {
  const chainPrefix = `eip155:${hexToBigInt(chainId)}/`;

  return (Object.keys(state.assetsInfo) as CaipAssetType[]).filter(
    (assetId) =>
      assetId.startsWith(chainPrefix) &&
      state.assetsInfo[assetId]?.type === 'native',
  );
}

function getNativePrice(
  state: AssetsControllerState,
  chainId: Hex,
): FungibleAssetPrice | undefined {
  return getNativeAssetIds(state, chainId)
    .map((assetId) => getFungiblePrice(state.assetsPrice, assetId))
    .find(Boolean);
}

/**
 * Price the Arbitrum Sepolia assets of a Hyperliquid testnet deposit from the
 * Arbitrum mainnet assets they stand in for, in the `AssetsController` state
 * that MetaMask Pay reads.
 *
 * Pay drops a required or payment token that has no fungible price, and cannot
 * total a confirmation whose native gas token has none. No price service
 * quotes a testnet asset, so a Hyperliquid testnet Perps deposit can neither
 * load nor submit. USDC2 takes the Arbitrum USDC price and Arbitrum Sepolia ETH
 * the Arbitrum ETH price, each only when it has no price of its own and the
 * mainnet price is known. Every key Pay may resolve for USDC2 is priced,
 * including a lowercase-only entry. Otherwise the price stays missing: it is never set
 * to 0. Mainnet entries are never changed.
 *
 * @param state - `AssetsController` state.
 * @returns The state, with the testnet prices that can be derived.
 */
export function withHyperliquidTestnetPrices(
  state: AssetsControllerState,
): AssetsControllerState {
  const { assetsPrice } = state;
  const standIns: AssetsPrice = {};

  // Pay reads the price under whichever USDC2 key it resolves, which can be a
  // lowercase entry until the checksummed one is indexed. A USDC2 price of its
  // own wins over the Arbitrum USDC stand-in.
  const usdc2Price =
    getErc20Price(state, TESTNET_USDC_ASSET_ID) ??
    getErc20Price(state, MAINNET_USDC_ASSET_ID);

  if (usdc2Price) {
    for (const assetId of getErc20AssetIds(state, TESTNET_USDC_ASSET_ID)) {
      if (!getFungiblePrice(assetsPrice, assetId)) {
        standIns[assetId] = usdc2Price;
      }
    }
  }

  const mainnetNativePrice = getNativePrice(state, CHAIN_IDS.ARBITRUM);

  if (mainnetNativePrice) {
    for (const assetId of getNativeAssetIds(
      state,
      CHAIN_IDS.ARBITRUM_SEPOLIA,
    )) {
      if (!getFungiblePrice(assetsPrice, assetId)) {
        standIns[assetId] = mainnetNativePrice;
      }
    }
  }

  if (!Object.keys(standIns).length) {
    return state;
  }

  return {
    ...state,
    assetsPrice: { ...assetsPrice, ...standIns },
  };
}
