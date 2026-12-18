import { Token, TokenListToken } from '@metamask/assets-controllers';
import type { CaipChainId } from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';
import { type KeyringAccountType } from '@metamask/keyring-api';
import type {
  AssetType,
  TokenStandard,
} from '../../../../../shared/constants/transaction';
import {
  CHAIN_ID_TO_CURRENCY_SYMBOL_MAP,
  CHAIN_ID_TOKEN_IMAGE_MAP,
} from '../../../../../shared/constants/network';
import { TokenWithFiatAmount } from '../../../app/assets/types';

export type NFT = {
  address: string;
  description: string | null;
  favorite: boolean;
  image?: string | string[];
  isCurrentlyOwned: boolean;
  name: string | null;
  standard: TokenStandard;
  tokenId: number;
  tokenURI?: string;
  type?: AssetType.NFT;
  symbol?: string;
  imageOriginal?: string;
  ipfsImageUpdated?: string;
  collection?: Record<string, string | number | boolean>;
  chainId: string;
};

/**
 * Passed in to AssetPicker, AssetPickerModal and AssetList as a prop
 * Since token interfaces can vary between experiences (i.e. send vs bridge,
 * these fields need to be set before passing an asset to the AssetPicker
 */
export type ERC20Asset = {
  type: AssetType.token;
  image: string;
  chainId: Hex | CaipChainId;
} & Pick<TokenListToken, 'address' | 'symbol'>;

export type NativeAsset = {
  type: AssetType.native;
  address?: null | string;
  image: typeof CHAIN_ID_TOKEN_IMAGE_MAP extends Record<string, infer V>
    ? V
    : never; // only allow wallet's hardcoded images
  symbol: typeof CHAIN_ID_TO_CURRENCY_SYMBOL_MAP extends Record<string, infer V>
    ? V
    : never; // only allow wallet's hardcoded symbols
  chainId: Hex | CaipChainId;
  /** Optional human-readable name for native assets (e.g., Ether) */
  name?: string;
};

/**
 * ERC20Asset or NativeAsset, plus additional fields for display purposes in the Asset component
 */
// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
export type AssetWithDisplayData<T extends ERC20Asset | NativeAsset> = T & {
  balance: string; // raw balance
  string: string | undefined; // normalized balance as a stringified number
  accountType?: KeyringAccountType; // Bitcoin account type (e.g., P2wpkh for Native SegWit)
  rwaData?: TokenWithFiatAmount['rwaData'];
} & Pick<TokenListToken, 'decimals'> & {
    tokenFiatAmount?: TokenWithFiatAmount['tokenFiatAmount'];
  };

export type Collection = {
  collectionName: string;
  collectionImage: string | undefined;
  nfts: NFT[];
};

/**
 * Type of useTokenTracker's tokensWithBalances result
 */
export type TokenWithBalance = Token & { balance?: string; string?: string };

/**
 * Asset type representing native or ERC20 tokens.
 * Previously imported from ducks/send, now defined locally.
 */
export type Asset = {
  type: AssetType;
  address?: string;
  symbol?: string;
  decimals?: number;
  image?: string;
  balance?: string;
  details?: {
    address?: string;
    symbol?: string;
    decimals?: number;
    image?: string;
    standard?: TokenStandard;
    tokenId?: string;
  };
  error?: string | null;
};
