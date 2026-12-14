/* eslint-disable @typescript-eslint/naming-convention */
import { errorCodes } from '@metamask/rpc-errors';
import type {
  CaipAccountId,
  CaipChainId,
  Json,
  JsonRpcRequest,
} from '@metamask/utils';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { createEventBuilder, trackEvent } from '../../controllers/analytics';

/**
 * Non-EVM `wallet_invokeMethod` methods that put a transaction on chain, whose
 * failures are reported as `Dapp Transaction Failed`.
 */
const TransactionMethods: Set<string> = new Set([
  'signTransaction',
  'signAndSendTransaction',
  'signPsbt',
  'sendTransfer',
  'broadcastPsbt',
]);

/**
 * Stage of the non-EVM dapp transaction lifecycle at which a failure occurred.
 */
export const NonEvmDappTransactionFailurePhase = {
  Validation: 'validation',
  Confirmation: 'confirmation',
  SnapRpc: 'snap_rpc',
  Broadcast: 'broadcast',
  Unknown: 'unknown',
} as const;

export type NonEvmDappTransactionFailurePhase =
  (typeof NonEvmDappTransactionFailurePhase)[keyof typeof NonEvmDappTransactionFailurePhase];

/**
 * Stable machine-readable reason for a failed non-EVM dapp transaction.
 */
export const NonEvmDappTransactionErrorCode = {
  UserRejected: 'user_rejected',
  Unknown: 'unknown',
} as const;

const FailurePhases: Set<string> = new Set(
  Object.values(NonEvmDappTransactionFailurePhase),
);

/**
 * JSON-RPC codes thrown by the MultichainRoutingService before the request
 * reaches a Snap: no account was found for the scope (`invalidParams`) or no
 * Snap can service the request (`methodNotFound`).
 */
const PreSnapErrorCodes: Set<number> = new Set([
  errorCodes.rpc.methodNotFound,
  errorCodes.rpc.invalidParams,
]);

export type NonEvmDappTransactionErrorClassification = {
  /** Lifecycle stage the failure occurred at. */
  failurePhase: NonEvmDappTransactionFailurePhase;
  /** Machine-readable reason for the failure. */
  errorCode: string;
};

/**
 * Classify a failed non-EVM dapp transaction request into the failure axes
 * recorded on `Dapp Transaction Failed`, mirroring the `Send Failed`
 * conventions.
 *
 * A `4001` rejection is always reported as a confirmation-phase user
 * rejection, so cancelled attempts stay countable and can be filtered out by
 * `error_code`. A Snap that reaches a failure can tag the request with
 * `data.failure_phase` and `data.error_code`; those tags win over inference.
 * Routing failures thrown before a Snap is reached are reported as
 * `validation`. Anything else is attributed to the Snap RPC call.
 *
 * @param error - The error thrown by, or the `error` envelope resolved by, the
 * non-EVM transaction request.
 * @returns The error code and failure phase to report.
 */
export function classifyNonEvmDappTransactionError(
  error: unknown,
): NonEvmDappTransactionErrorClassification {
  const { code, data } = (error ?? {}) as {
    code?: unknown;
    data?: { failure_phase?: unknown; error_code?: unknown };
  };

  if (code === errorCodes.provider.userRejectedRequest) {
    return {
      failurePhase: NonEvmDappTransactionFailurePhase.Confirmation,
      errorCode: NonEvmDappTransactionErrorCode.UserRejected,
    };
  }

  const taggedPhase = data?.failure_phase;
  let failurePhase: NonEvmDappTransactionFailurePhase;
  if (isFailurePhase(taggedPhase)) {
    failurePhase = taggedPhase;
  } else if (isPreSnapErrorCode(code)) {
    failurePhase = NonEvmDappTransactionFailurePhase.Validation;
  } else {
    failurePhase = NonEvmDappTransactionFailurePhase.SnapRpc;
  }

  const taggedErrorCode = data?.error_code;
  let errorCode: string;
  if (typeof taggedErrorCode === 'string') {
    errorCode = taggedErrorCode;
  } else if (typeof code === 'number') {
    errorCode = String(code);
  } else if (typeof code === 'string' && code.length > 0) {
    errorCode = code;
  } else {
    errorCode = NonEvmDappTransactionErrorCode.Unknown;
  }

  return { failurePhase, errorCode };
}

type HandleNonEvmRequestForOriginParams = {
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
  request: JsonRpcRequest;
};

type JsonObject = { [prop: string]: Json };

type HandleNonEvmRequestForOrigin = (
  params: HandleNonEvmRequestForOriginParams,
) => Promise<Json>;

/**
 * Wrap the `handleNonEvmRequestForOrigin` hook so that failures of the
 * transaction methods emit exactly one `Dapp Transaction Failed` event and
 * then propagate unchanged, leaving every other method and success path
 * untouched.
 *
 * A request that resolves with an `error` envelope instead of throwing, as
 * SEP-43 Snaps do, is reported the same way and its result is returned
 * unchanged so the dapp still sees the envelope.
 *
 * @param options - Wrapper options.
 * @param options.origin - The origin of the requesting dapp.
 * @param options.handleRequest - The routed non-EVM request handler.
 * @returns The wrapped hook.
 */
export function wrapHandleNonEvmRequestForOrigin({
  origin,
  handleRequest,
}: {
  origin: string;
  handleRequest: HandleNonEvmRequestForOrigin;
}): HandleNonEvmRequestForOrigin {
  return async (params) => {
    const { scope, request } = params;
    const isTransactionMethod = TransactionMethods.has(request.method);

    try {
      const result = await handleRequest(params);
      if (isTransactionMethod && isFailureEnvelope(result)) {
        captureDappTransactionFailed({
          origin,
          scope,
          method: request.method,
          error: result.error,
        });
      }
      return result;
    } catch (error) {
      if (isTransactionMethod) {
        captureDappTransactionFailed({
          origin,
          scope,
          method: request.method,
          error,
        });
      }
      throw error;
    }
  };
}

function isFailurePhase(
  value: unknown,
): value is NonEvmDappTransactionFailurePhase {
  return typeof value === 'string' && FailurePhases.has(value);
}

function isPreSnapErrorCode(code: unknown): boolean {
  return typeof code === 'number' && PreSnapErrorCodes.has(code);
}

/**
 * Check whether a resolved result carries an SEP-43 style error envelope.
 *
 * @param result - The result resolved by the non-EVM transaction request.
 * @returns Whether the result is an object with an `error` object.
 */
function isFailureEnvelope(result: Json): result is { error: JsonObject } {
  return (
    typeof result === 'object' &&
    result !== null &&
    typeof (result as { error?: unknown }).error === 'object' &&
    (result as { error?: unknown }).error !== null
  );
}

function captureDappTransactionFailed({
  origin,
  scope,
  method,
  error,
}: {
  origin: string;
  scope: string;
  method: string;
  error: unknown;
}): void {
  const { failurePhase, errorCode } = classifyNonEvmDappTransactionError(error);

  trackEvent(
    createEventBuilder(MetaMetricsEventName.DappTransactionFailed)
      .addCategory(MetaMetricsEventCategory.MultichainApi)
      .addProperties({
        failure_phase: failurePhase,
        error_code: errorCode,
        origin,
        chain_id_caip: scope,
        method,
        client: 'extension',
      })
      .build({
        excludeMetaMetricsId: true,
      }),
  );
}
