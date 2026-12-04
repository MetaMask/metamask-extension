import {
  getAddressEncoder,
  getProgramDerivedAddress,
  type Address,
} from '@solana/addresses';
import type { SolanaGenesisAccount } from '../../../seeder/solana/node';

const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const ASSOCIATED_TOKEN_PROGRAM_ID =
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

/** Rent-exempt minimum for an 82-byte SPL mint account. */
const MINT_ACCOUNT_LAMPORTS = 1_461_600;
/** Rent-exempt minimum for a 165-byte SPL token account. */
export const TOKEN_ACCOUNT_LAMPORTS = 2_039_280;

const MINT_ACCOUNT_SIZE = 82;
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

/**
 * Converts a whole-token amount to raw base units without floating point
 * rounding.
 *
 * @param amount - Decimal string, e.g. `'25.5'`.
 * @param decimals - Token decimals.
 * @returns The raw amount.
 */
export function toRawTokenAmount(amount: string, decimals: number): bigint {
  const [whole, fraction = ''] = amount.split('.');
  if (fraction.length > decimals) {
    throw new Error(`Amount ${amount} has more than ${decimals} decimals`);
  }
  return BigInt(`${whole}${fraction.padEnd(decimals, '0')}`);
}

/**
 * Derives the associated token account address of a wallet for a mint.
 *
 * @param owner - Wallet address.
 * @param mint - Token mint address.
 * @returns The associated token account address.
 */
export async function getAssociatedTokenAddress(
  owner: string,
  mint: string,
): Promise<string> {
  const encoder = getAddressEncoder();
  const [address] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM_ID as Address,
    seeds: [
      encoder.encode(owner as Address),
      encoder.encode(TOKEN_PROGRAM_ID as Address),
      encoder.encode(mint as Address),
    ],
  });
  return address;
}

/**
 * Builds the genesis account for an SPL token mint with no authorities.
 *
 * @param token - The token to create.
 * @param supply - Total supply in raw base units.
 * @returns The mint genesis account.
 */
function buildMintAccount(
  token: SolanaFixtureToken,
  supply: bigint,
): SolanaGenesisAccount {
  const data = Buffer.alloc(MINT_ACCOUNT_SIZE);
  // mint_authority: COption<Pubkey> = None (4 zero bytes + 32 zero bytes)
  data.writeBigUInt64LE(supply, 36);
  data.writeUInt8(token.decimals, 44);
  data.writeUInt8(1, 45); // is_initialized
  // freeze_authority: COption<Pubkey> = None

  return {
    address: token.mint,
    dataBase64: data.toString('base64'),
    lamports: MINT_ACCOUNT_LAMPORTS,
    owner: TOKEN_PROGRAM_ID,
  };
}

/**
 * Builds the genesis account for an initialized SPL token account.
 *
 * @param address - Token account address.
 * @param mint - Token mint address.
 * @param owner - Wallet that owns the token account.
 * @param amount - Balance in raw base units.
 * @returns The token account genesis account.
 */
function buildTokenAccount(
  address: string,
  mint: string,
  owner: string,
  amount: bigint,
): SolanaGenesisAccount {
  const encoder = getAddressEncoder();
  const data = Buffer.alloc(TOKEN_ACCOUNT_SIZE);
  Buffer.from(encoder.encode(mint as Address)).copy(data, 0);
  Buffer.from(encoder.encode(owner as Address)).copy(data, 32);
  data.writeBigUInt64LE(amount, 64);
  // delegate: COption<Pubkey> = None
  data.writeUInt8(1, 108); // state = Initialized
  // is_native, delegated_amount and close_authority are left empty.

  return {
    address,
    dataBase64: data.toString('base64'),
    lamports: TOKEN_ACCOUNT_LAMPORTS,
    owner: TOKEN_PROGRAM_ID,
  };
}

/**
 * Builds the genesis accounts (mints and associated token accounts) needed to
 * give wallets SPL token balances on the local node.
 *
 * @param holders - Wallets and the token balances they hold.
 * @returns Genesis accounts to pass to the Solana local node.
 */
export async function buildSplTokenGenesisAccounts(
  holders: { address: string; tokens: SolanaFixtureTokenBalance[] }[],
): Promise<SolanaGenesisAccount[]> {
  const supplyByMint = new Map<string, bigint>();
  const tokenByMint = new Map<string, SolanaFixtureToken>();
  const tokenAccounts: SolanaGenesisAccount[] = [];

  for (const { address, tokens } of holders) {
    for (const { amount, token } of tokens) {
      const rawAmount = toRawTokenAmount(amount, token.decimals);
      tokenByMint.set(token.mint, token);
      supplyByMint.set(
        token.mint,
        (supplyByMint.get(token.mint) ?? 0n) + rawAmount,
      );
      tokenAccounts.push(
        buildTokenAccount(
          await getAssociatedTokenAddress(address, token.mint),
          token.mint,
          address,
          rawAmount,
        ),
      );
    }
  }

  const mintAccounts = [...tokenByMint.entries()].map(([mint, token]) =>
    buildMintAccount(token, supplyByMint.get(mint) ?? 0n),
  );

  return [...mintAccounts, ...tokenAccounts];
}
