/** SPL Token program. */
export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
/** Associated Token Account program. */
export const ASSOCIATED_TOKEN_PROGRAM_ID =
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

/** Rent-exempt minimum for an 82-byte SPL mint account. */
export const MINT_ACCOUNT_LAMPORTS = 1_461_600;
/** Rent-exempt minimum for a 165-byte SPL token account. */
export const TOKEN_ACCOUNT_LAMPORTS = 2_039_280;

export const MINT_ACCOUNT_SIZE = 82;
export const TOKEN_ACCOUNT_SIZE = 165;

/** SPL token seeded on the local Solana node. */
export type SolanaFixtureToken = {
  /** CAIP-19 asset ID of the token. */
  caipAssetId: string;
  decimals: number;
  mint: string;
  name: string;
  /** Spot price in USD served by the mocked price API. */
  priceUsd: number;
  symbol: string;
};

/** USD Coin, deployed on the local node at its mainnet mint address. */
export const SOLANA_USDC: SolanaFixtureToken = {
  caipAssetId:
    'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  decimals: 6,
  mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  name: 'USD Coin',
  priceUsd: 0.999761,
  symbol: 'USDC',
};

/** An SPL token balance held by a fixture account. */
export type SolanaFixtureTokenBalance = {
  /** Balance in whole tokens, e.g. `'25.5'`. Converted using the decimals. */
  amount: string;
  token: SolanaFixtureToken;
};
