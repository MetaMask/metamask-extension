import { LAMPORTS_PER_SOL } from '../common-solana';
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
