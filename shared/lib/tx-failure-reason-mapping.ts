/**
 * Transaction Failure Reason Mapping
 *
 * Maps common transaction failure errors to user-friendly categories and messages.
 * Error categories: gas, nonce, revert, slippage, rpc
 *
 * TODO: Implement full error parsing logic and integrate with transaction flow
 */

export type FailureCategory = 'gas' | 'nonce' | 'revert' | 'slippage' | 'rpc' | 'unknown';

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
  'user-rejected': {
    category: 'revert',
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
 * Maps a raw error to a structured FailureReason.
 * TODO: Implement proper error parsing logic.
 */
export function mapFailureReason(error: unknown): FailureReason | null {
  if (!error) {
    return null;
  }

  const message =
    (error as { message?: string })?.message?.toLowerCase() ??
    String(error).toLowerCase();

  if (message.includes('insufficient funds')) {
    return FAILURE_REASONS['insufficient-funds'];
  }
  if (message.includes('gas limit') || message.includes('out of gas')) {
    return FAILURE_REASONS['out-of-gas'];
  }
  if (message.includes('nonce too low')) {
    return FAILURE_REASONS['nonce-too-low'];
  }
  if (message.includes('nonce too high')) {
    return FAILURE_REASONS['nonce-too-high'];
  }
  if (message.includes('revert') || message.includes('execution reverted')) {
    return FAILURE_REASONS['execution-reverted'];
  }
  if (message.includes('slippage')) {
    return FAILURE_REASONS['slippage-too-high'];
  }
  if (message.includes('timeout') || message.includes('rpc')) {
    return FAILURE_REASONS['rpc-error'];
  }

  return null;
}
