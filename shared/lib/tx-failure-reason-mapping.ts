/**
 * Transaction Failure Reason Mapping
 *
 * Maps common transaction failure errors to user-friendly categories and messages.
 * Error categories: gas, nonce, revert, slippage, rpc, user, unknown
 *
 * TODO: Integrate with the transaction flow; the mapper itself is intentionally
 * standalone so it can be unit tested without importing the wallet runtime.
 */

export type FailureCategory =
  | 'gas'
  | 'nonce'
  | 'revert'
  | 'slippage'
  | 'rpc'
  | 'user'
  | 'unknown';

export interface FailureReason {
  category: FailureCategory;
  userMessage: string;
  suggestion: string;
}

export const FAILURE_REASONS: Record<string, FailureReason> = {
  // Gas related
  'insufficient-funds': {
    category: 'gas',
    userMessage: 'Insufficient funds for gas',
    suggestion: 'Top up your wallet or try a lower gas price',
  },
  'gas-limit-too-low': {
    category: 'gas',
    userMessage: 'Gas limit too low',
    suggestion: 'Increase the gas limit and try again',
  },
  'block-gas-limit-exceeded': {
    category: 'gas',
    userMessage: 'Transaction exceeds the block gas limit',
    suggestion: 'Lower the gas limit or retry in a later block',
  },
  'out-of-gas': {
    category: 'gas',
    userMessage: 'Transaction ran out of gas',
    suggestion: 'Increase the gas limit and try again',
  },

  // Nonce related
  'nonce-too-low': {
    category: 'nonce',
    userMessage: 'Nonce too low',
    suggestion: 'Reset your account nonce or wait for pending transactions',
  },
  'nonce-too-high': {
    category: 'nonce',
    userMessage: 'Nonce too high',
    suggestion: 'Wait for earlier transactions to confirm',
  },

  // Revert related
  'execution-reverted': {
    category: 'revert',
    userMessage: 'Transaction reverted by contract',
    suggestion: 'Contract execution failed. Check contract state or try again',
  },

  // User rejection: the transaction never reaches the contract, so this is
  // explicitly NOT a revert.
  'user-rejected': {
    category: 'user',
    userMessage: 'User rejected transaction',
    suggestion: '',
  },

  // Slippage related
  'slippage-too-high': {
    category: 'slippage',
    userMessage: 'Slippage tolerance exceeded',
    suggestion: 'Increase slippage tolerance or try a smaller amount',
  },

  // RPC related
  'rpc-error': {
    category: 'rpc',
    userMessage: 'RPC endpoint error',
    suggestion: 'Check your network connection or switch RPC endpoint',
  },
  'rpc-timeout': {
    category: 'rpc',
    userMessage: 'RPC request timed out',
    suggestion: 'Try again or switch to a faster RPC endpoint',
  },
};

/**
 * Maps a raw error (Error, string, or EIP-1193 provider error) to a structured
 * FailureReason, or null when the message is not recognised.
 *
 * Order matters: more specific patterns must be checked before generic ones,
 * otherwise a slippage revert or a timeout is swallowed by the generic
 * 'revert' / 'rpc' branch.
 */
export function mapFailureReason(error: unknown): FailureReason | null {
  if (!error) {
    return null;
  }

  const err = error as { message?: string; code?: number | string };
  const message = err?.message?.toLowerCase() ?? String(error).toLowerCase();
  const code = err?.code;

  // EIP-1193 4001 and its common message spellings.
  if (
    code === 4001 ||
    code === '4001' ||
    message.includes('user rejected') ||
    message.includes('user denied')
  ) {
    return FAILURE_REASONS['user-rejected'];
  }
  if (message.includes('insufficient funds')) {
    return FAILURE_REASONS['insufficient-funds'];
  }
  if (message.includes('intrinsic gas too low') || message.includes('gas limit too low')) {
    return FAILURE_REASONS['gas-limit-too-low'];
  }
  if (message.includes('exceeds block gas limit')) {
    return FAILURE_REASONS['block-gas-limit-exceeded'];
  }
  if (message.includes('out of gas')) {
    return FAILURE_REASONS['out-of-gas'];
  }
  if (message.includes('nonce too low')) {
    return FAILURE_REASONS['nonce-too-low'];
  }
  if (message.includes('nonce too high')) {
    return FAILURE_REASONS['nonce-too-high'];
  }

  // On-chain slippage failures arrive as revert strings, so they must be
  // matched before the generic revert branch.
  if (
    message.includes('slippage') ||
    message.includes('insufficient_output_amount') ||
    message.includes('too little received')
  ) {
    return FAILURE_REASONS['slippage-too-high'];
  }
  if (message.includes('revert')) {
    return FAILURE_REASONS['execution-reverted'];
  }
  if (message.includes('timeout') || message.includes('timed out')) {
    return FAILURE_REASONS['rpc-timeout'];
  }
  if (message.includes('rpc')) {
    return FAILURE_REASONS['rpc-error'];
  }

  return null;
}
