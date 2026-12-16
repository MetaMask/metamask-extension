import { KeyringAccountType } from '@metamask/keyring-api';
import { CaipAssetType, CaipChainId } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import type { Asset, TokenListToken } from '@metamask/assets-controllers';

// Common mixin for primary and secondary display values
export type TokenDisplayValues = {
  secondary: number | null;
  string?: string;
  isFiatLoading?: boolean;
};

export type TokenBalanceValues = {
  tokenFiatAmount?: number | null;
  balance?: string;
};

// Base token type with common fields
export type BaseToken = {
  address: Hex;
  symbol: string;
  image: string;
  decimals: number;
  chainId: Hex;
  isNative?: boolean;
  /**
   * `selectAssetsBySelectedAccountGroup` in `@metamask/assets-controllers` stores a hex address here for EVM tokens
   * That selector should emit CAIP-19 for EVM the same way it already does for non-EVM.
   */
  assetId?: CaipAssetType | Hex;
};

// type created for non-evm tokens
export type NonEvmBaseToken = {
  address: CaipAssetType;
  symbol: string;
  image: string;
  decimals: number;
  chainId: CaipChainId;
  isNative?: boolean;
  assetId?: CaipAssetType;
};

// Token type with optional aggregators
export type Token = (BaseToken | NonEvmBaseToken) & {
  aggregators?: string[];
  name?: string;
};

// Token display information (UI-related properties)
export type TokenDisplayInfo = TokenDisplayValues & {
  title: string;
  tokenImage: string;
  isStakeable?: boolean;
  tokenChainImage: string;
  /** True when a Stellar classic asset still needs trustline activation. */
  tokenRequireActivate?: boolean;
};

// Token type that includes fiat amount, balance, and display values
export type TokenWithFiatAmount = Token &
  TokenDisplayValues &
  TokenBalanceValues & {
    caipAssetId?: CaipAssetType;
    /** Unit price from `MarketStatsService:pricesUpdated`. Absent until a tick. */
    livePrice?: number;
    /** 24h change from `MarketStatsService:pricesUpdated`. Absent until a tick. */
    pricePercentChange1d?: number;
    isStakeable?: boolean;
    title: string;
    rwaData?: TokenListToken['rwaData'];
    safetyResult?: string;
    // TODO BIP44: This will not need to be optional once BIP44 is enabled
    accountType?: KeyringAccountType;
  };

export type TokenFiatDisplayInfo = TokenWithFiatAmount & TokenDisplayInfo;

export type AddressBalanceMapping = Record<Hex, Record<Hex, Hex>>;
export type ChainAddressMarketData = Record<
  Hex,
  Record<Hex, Record<string, string | number>>
>;

export type SymbolCurrencyRateMapping = Record<string, Record<string, number>>;

export type DeFiProtocolPosition = {
  chainId: Hex;
  tokenImage: string;
  underlyingSymbols: string[];
  marketValue: string;
  title: string;
  protocolId: string;
  iconGroup: { avatarValue: string; symbol: string }[];
};
