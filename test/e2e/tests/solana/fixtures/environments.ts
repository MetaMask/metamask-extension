import { LAMPORTS_PER_SOL } from '../common-solana';
import { SOLANA_USDC } from './spl-tokens';
import type { SolanaFixtureAccount } from './with-solana-fixtures';

/** Address of the default Solana account (Account 1) in the E2E wallet. */
export const SOLANA_ACCOUNT_ADDRESS =
  '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer';

/** Matches `SOL_BALANCE_HUMAN` seeded by `buildSolanaPositiveBalanceFixture`. */
export const SOLANA_PORTFOLIO_SOL_BALANCE = 50;

export const SOLANA_PORTFOLIO_ACCOUNT: SolanaFixtureAccount = {
  address: SOLANA_ACCOUNT_ADDRESS,
  balance: SOLANA_PORTFOLIO_SOL_BALANCE * LAMPORTS_PER_SOL,
};

/** USDC held by the accounts below, in whole tokens. */
export const SOLANA_USDC_BALANCE = '25';

/** 50 SOL (airdropped) and 25 USDC. */
export const SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT: SolanaFixtureAccount = {
  ...SOLANA_PORTFOLIO_ACCOUNT,
  tokens: [{ token: SOLANA_USDC, amount: SOLANA_USDC_BALANCE }],
};

/**
 * 0.0005 SOL: more than zero, but below the transaction fee plus the wallet's
 * rent exemption (about 0.0009 SOL) that every SPL send requires.
 */
export const SOLANA_LOW_SOL_BALANCE = '0.0005';

/** How the wallet renders {@link SOLANA_LOW_SOL_BALANCE} (six decimals). */
export const SOLANA_LOW_SOL_BALANCE_DISPLAYED = '0.000500';

/** 0.0005 SOL and 25 USDC, ready at genesis because the specs only validate. */
export const SOLANA_LOW_SOL_WITH_USDC_ACCOUNT: SolanaFixtureAccount = {
  address: SOLANA_ACCOUNT_ADDRESS,
  balance: Number(SOLANA_LOW_SOL_BALANCE) * LAMPORTS_PER_SOL,
  funding: 'genesis',
  tokens: [{ token: SOLANA_USDC, amount: SOLANA_USDC_BALANCE }],
};
