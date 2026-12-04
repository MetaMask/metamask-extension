import type {
  OriginalRequest,
  SignatureController,
  MessageParamsTyped,
  MessageParamsPersonal,
} from '@metamask/signature-controller';
import type {
  Json,
  JsonRpcRequest,
  MiddlewareContext,
} from '@metamask/json-rpc-engine/v2';
import { endTrace, TraceName } from '../../../../shared/lib/trace';
import { MESSAGE_TYPE } from '../../../../shared/constants/app';
import { normalizePersonalMessageParams } from './personal-message';

export type SignatureParams = [
  MessageParamsTyped | MessageParamsPersonal,
  JsonRpcRequest,
  MiddlewareContext,
  string?, // version if typed message
];

export type MessageType = keyof typeof MESSAGE_TYPE;

export type AddSignatureMessageRequest = {
  signatureParams: SignatureParams;
  signatureController: SignatureController;
};

async function handleSignature(
  signatureParams: SignatureParams,
  signatureController: SignatureController,
  functionName: keyof SignatureController,
) {
  const [messageParams, signatureRequest, requestContext, version] =
    signatureParams;
  const { id, method, params } = signatureRequest;
  const originalRequest = {
    // @ts-expect-error - Will resolve on package update
    id,
    method,
    params: params as string[],
    origin: requestContext.get('origin') as string,
    networkClientId: requestContext.get('networkClientId') as string,
    securityAlertResponse: requestContext.get(
      'securityAlertResponse',
    ) as Record<string, Json>,
  } satisfies OriginalRequest;

  const actionId = id?.toString();
  endTrace({ name: TraceName.Middleware, id: actionId });

  const options = { traceContext: requestContext.get('traceContext') };

  // The options bag is the 3rd parameter of `newUnsignedPersonalMessage` and
  // the 5th of `newUnsignedTypedMessage`, after the version and signing options.
  const args =
    functionName === 'newUnsignedTypedMessage'
      ? [messageParams, originalRequest, version, undefined, options]
      : [messageParams, originalRequest, options];

  // @ts-expect-error - Bludgeoning the types to make a polymorphic call
  const signature = await signatureController[functionName](...args);

  endTrace({ name: TraceName.Signature, id: actionId });

  return signature;
}

export async function addTypedMessage({
  signatureParams,
  signatureController,
}: AddSignatureMessageRequest) {
  return handleSignature(
    signatureParams,
    signatureController,
    'newUnsignedTypedMessage',
  );
}

export async function addPersonalMessage({
  signatureParams,
  signatureController,
}: AddSignatureMessageRequest) {
  const [messageParams, ...rest] = signatureParams;

  // `SignatureController` detects SIWE on the raw data but signs the
  // hex-normalized data, so a SIWE message sent as plain text would skip the
  // SIWE checks. Normalizing to hex here keeps the signed bytes the same and
  // lets the controller detect SIWE.
  // TODO: Remove once `@metamask/signature-controller` detects SIWE on the
  // normalized data.
  return handleSignature(
    [
      normalizePersonalMessageParams(messageParams as MessageParamsPersonal),
      ...rest,
    ],
    signatureController,
    'newUnsignedPersonalMessage',
  );
}
