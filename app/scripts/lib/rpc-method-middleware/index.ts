import { createMethodMiddleware } from '@metamask/json-rpc-engine';
import {
  methodHandlers as multichainMethodHandlers,
  type MethodHandlerHooks as MultichainHandlerHooks,
} from '@metamask/multichain-api-middleware';

import {
  handlers as localHandlers,
  eip1193OnlyHandlers,
  ethAccountsHandler,
  type HandlerHooks,
  type Eip1193OnlyHooks,
  type EthAccountsHooks,
} from './handlers';

const onError = (error: unknown) => {
  if (process.env.METAMASK_DEBUG) {
    console.error(error);
  }
};

/**
 * The primary home of RPC method implementations for the injected EIP-1193
 * provider API. The returned middleware MUST be placed _after_ our
 * permissioning logic in the EIP-1193 JSON-RPC middleware pipeline.
 *
 * @param hooks - The hooks required by the EIP-1193 method handlers.
 * @returns A JSON-RPC middleware that handles EIP-1193 methods.
 */
export const createEip1193MethodMiddleware = (
  hooks: HandlerHooks & Eip1193OnlyHooks,
) =>
  // Handlers require `origin` on the request; createMethodMiddleware's
  // AnyMethodHandler map uses bare JsonRpcRequest, so the richer local
  // handler types are not directly assignable without a widening cast.
  createMethodMiddleware({
    // @ts-expect-error See above.
    handlers: {
      ...localHandlers,
      ...eip1193OnlyHandlers,
    },
    // @ts-expect-error See above.
    hooks,
    onError,
  });

/**
 * A collection of RPC method implementations that, for legacy reasons, MAY
 * precede our permissioning logic in the EIP-1193 JSON-RPC middleware
 * pipeline.
 *
 * @param hooks - The hooks required by the `eth_accounts` handler.
 * @returns A JSON-RPC middleware that handles `eth_accounts`.
 */
export const createEthAccountsMethodMiddleware = (hooks: EthAccountsHooks) =>
  createMethodMiddleware({
    handlers: ethAccountsHandler,
    hooks,
    onError,
  });

/**
 * Handles RPC methods invoked through the MultiChain API via
 * `wallet_invokeMethod` (e.g., `wallet_addEthereumChain`, `wallet_watchAsset`).
 * The returned middleware MUST be placed after the multichain API handlers
 * so that requests unwrapped by `wallet_invokeMethod` reach these handlers.
 *
 * @param hooks - The hooks required by the invoked method handlers.
 * @returns A JSON-RPC middleware that handles methods invoked through the
 * MultiChain API.
 */
export const createMultichainInvokedMethodMiddleware = (hooks: HandlerHooks) =>
  createMethodMiddleware({
    // @ts-expect-error See createEip1193MethodMiddleware — same
    // AnyMethodHandler assignability gap.
    handlers: localHandlers,
    // @ts-expect-error See createEip1193MethodMiddleware — same
    // AnyMethodHandler assignability gap.
    hooks,
    onError,
  });
