/* eslint-disable @typescript-eslint/naming-convention */
import type {
  CaipAccountId,
  CaipChainId,
  JsonRpcRequest,
} from '@metamask/utils';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { trackEvent } from '../../controllers/analytics';
import {
  classifyNonEvmDappTransactionError,
  wrapHandleNonEvmRequestForOrigin,
} from './dapp-transaction-failed-metrics';

jest.mock('../../controllers/analytics', () => ({
  createEventBuilder: jest.requireActual('../../controllers/analytics')
    .createEventBuilder,
  trackEvent: jest.fn(),
}));

const SCOPE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as CaipChainId;
const CONNECTED_ADDRESS: CaipAccountId =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:7S3P4NqKvKqfJdKsUvNYUvDzKbZpFmRsTwHe';
const ORIGIN = 'https://dapp.example';

function buildRequest(method: string): JsonRpcRequest {
  return {
    id: 'test-id',
    jsonrpc: '2.0',
    method,
    params: [],
  };
}

function buildParams(method: string) {
  return {
    connectedAddresses: [CONNECTED_ADDRESS],
    scope: SCOPE,
    request: buildRequest(method),
  };
}

describe('classifyNonEvmDappTransactionError', () => {
  it('classifies a 4001 rejection as confirmation with user_rejected', () => {
    expect(
      classifyNonEvmDappTransactionError({ code: 4001, message: 'Rejected' }),
    ).toStrictEqual({
      failurePhase: 'confirmation',
      errorCode: 'user_rejected',
    });
  });

  it('classifies a 4001 rejection as confirmation even when tagged with a different phase', () => {
    expect(
      classifyNonEvmDappTransactionError({
        code: 4001,
        data: { failure_phase: 'broadcast' },
      }),
    ).toStrictEqual({
      failurePhase: 'confirmation',
      errorCode: 'user_rejected',
    });
  });

  it('uses a tagged failure phase and the stringified code', () => {
    expect(
      classifyNonEvmDappTransactionError({
        code: -32000,
        data: { failure_phase: 'broadcast' },
      }),
    ).toStrictEqual({
      failurePhase: 'broadcast',
      errorCode: '-32000',
    });
  });

  it('uses the tagged error code when it is a string', () => {
    expect(
      classifyNonEvmDappTransactionError({
        code: -32000,
        data: { failure_phase: 'snap_rpc', error_code: 'insufficient_funds' },
      }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'insufficient_funds',
    });
  });

  it('falls back to snap_rpc for an untagged error', () => {
    expect(classifyNonEvmDappTransactionError({ code: -32000 })).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: '-32000',
    });
  });

  it('falls back to snap_rpc for an invalid tagged phase', () => {
    expect(
      classifyNonEvmDappTransactionError({
        code: -32000,
        data: { failure_phase: 'not_a_phase' },
      }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: '-32000',
    });
  });

  it('classifies routing errors as validation', () => {
    expect(classifyNonEvmDappTransactionError({ code: -32601 })).toStrictEqual({
      failurePhase: 'validation',
      errorCode: '-32601',
    });
    expect(
      classifyNonEvmDappTransactionError({
        code: -32602,
        message: 'No available account found for request.',
      }),
    ).toStrictEqual({
      failurePhase: 'validation',
      errorCode: '-32602',
    });
  });

  it('uses unknown when the error has no code', () => {
    expect(classifyNonEvmDappTransactionError(new Error('boom'))).toStrictEqual(
      {
        failurePhase: 'snap_rpc',
        errorCode: 'unknown',
      },
    );
  });

  it('uses unknown when the code is an object', () => {
    expect(
      classifyNonEvmDappTransactionError({ code: { reason: 'boom' } }),
    ).toStrictEqual({
      failurePhase: 'snap_rpc',
      errorCode: 'unknown',
    });
  });

  it('classifies an SEP-43 error envelope like a thrown error', () => {
    expect(
      classifyNonEvmDappTransactionError({
        code: -32000,
        data: { failure_phase: 'broadcast', error_code: 'sequence_conflict' },
      }),
    ).toStrictEqual({
      failurePhase: 'broadcast',
      errorCode: 'sequence_conflict',
    });
  });
});

describe('wrapHandleNonEvmRequestForOrigin', () => {
  beforeEach(() => {
    jest.mocked(trackEvent).mockClear();
  });

  it('emits exactly one event and rethrows the identical error', async () => {
    const error = { code: 4001, message: 'User rejected the request.' };
    const wrapped = wrapHandleNonEvmRequestForOrigin({
      origin: ORIGIN,
      handleRequest: jest.fn().mockRejectedValue(error),
    });

    await expect(wrapped(buildParams('signAndSendTransaction'))).rejects.toBe(
      error,
    );

    expect(trackEvent).toHaveBeenCalledTimes(1);
    const built = jest.mocked(trackEvent).mock.calls[0][0];
    expect(built.name).toBe(MetaMetricsEventName.DappTransactionFailed);
    expect(built.properties).toStrictEqual({
      category: MetaMetricsEventCategory.MultichainApi,
      failure_phase: 'confirmation',
      error_code: 'user_rejected',
      origin: ORIGIN,
      chain_id_caip: SCOPE,
      method: 'signAndSendTransaction',
      client: 'extension',
    });
    expect(built.options).toStrictEqual({ excludeMetaMetricsId: true });
  });

  it('does not emit on success', async () => {
    const result = { signature: '0x1' };
    const wrapped = wrapHandleNonEvmRequestForOrigin({
      origin: ORIGIN,
      handleRequest: jest.fn().mockResolvedValue(result),
    });

    await expect(wrapped(buildParams('signTransaction'))).resolves.toBe(result);
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('does not emit for non-transaction methods', async () => {
    const error = { code: -32000, message: 'boom' };
    const wrapped = wrapHandleNonEvmRequestForOrigin({
      origin: ORIGIN,
      handleRequest: jest.fn().mockRejectedValue(error),
    });

    await expect(wrapped(buildParams('getAccount'))).rejects.toBe(error);
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('emits once for an error envelope and returns the result unchanged', async () => {
    const result = {
      error: { code: -32000, data: { failure_phase: 'broadcast' } },
    };
    const wrapped = wrapHandleNonEvmRequestForOrigin({
      origin: ORIGIN,
      handleRequest: jest.fn().mockResolvedValue(result),
    });

    await expect(wrapped(buildParams('signAndSendTransaction'))).resolves.toBe(
      result,
    );

    expect(trackEvent).toHaveBeenCalledTimes(1);
    const built = jest.mocked(trackEvent).mock.calls[0][0];
    expect(built.name).toBe(MetaMetricsEventName.DappTransactionFailed);
    expect(built.properties).toMatchObject({
      failure_phase: 'broadcast',
      error_code: '-32000',
      origin: ORIGIN,
      chain_id_caip: SCOPE,
      method: 'signAndSendTransaction',
      client: 'extension',
    });
    expect(built.options).toStrictEqual({ excludeMetaMetricsId: true });
  });

  it('does not emit when a non-transaction method resolves with an error envelope', async () => {
    const result = { error: { code: -32000 } };
    const wrapped = wrapHandleNonEvmRequestForOrigin({
      origin: ORIGIN,
      handleRequest: jest.fn().mockResolvedValue(result),
    });

    await expect(wrapped(buildParams('getAccount'))).resolves.toBe(result);
    expect(trackEvent).not.toHaveBeenCalled();
  });
});
