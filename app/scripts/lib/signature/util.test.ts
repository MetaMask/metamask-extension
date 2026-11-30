import {
  SignatureController,
  SignatureRequestType,
} from '@metamask/signature-controller';
import type {
  MessageParamsTyped,
  MessageParamsPersonal,
  SignatureControllerMessenger,
} from '@metamask/signature-controller';
import {
  JsonRpcRequest,
  MiddlewareContext,
} from '@metamask/json-rpc-engine/v2';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { isValidSIWEOrigin, SIWEMessage } from '@metamask/controller-utils';
import { bytesToHex, stringToBytes } from '@metamask/utils';
import { endTrace, TraceName } from '../../../../shared/lib/trace';
import { addPersonalMessage, addTypedMessage } from './util';
import type { AddSignatureMessageRequest, SignatureParams } from './util';

jest.mock('../../../../shared/lib/trace', () => ({
  ...jest.requireActual('../../../../shared/lib/trace'),
  endTrace: jest.fn(),
}));

describe('addSignatureMessage', () => {
  const idMock = 1234;
  const hashMock = 'hash-mock';
  const messageParamsMock = {
    from: '0x12345',
  } as MessageParamsTyped | MessageParamsPersonal;

  const originalRequestMock = {
    id: idMock,
  } as JsonRpcRequest;

  const makeSignatureParamsMock = (version?: string): SignatureParams => [
    messageParamsMock,
    originalRequestMock,
    new MiddlewareContext(),
    version,
  ];

  const signatureControllerMock: SignatureController = {
    newUnsignedTypedMessage: jest.fn(() => hashMock),
    newUnsignedPersonalMessage: jest.fn(() => hashMock),
  } as unknown as SignatureController;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return a hash when called with valid parameters', async () => {
    const request: AddSignatureMessageRequest = {
      signatureParams: makeSignatureParamsMock(),
      signatureController: signatureControllerMock,
    };

    const result = await addTypedMessage(request);
    expect(result).toBe(hashMock);
  });

  it('should call endTrace with correct parameters', async () => {
    const request: AddSignatureMessageRequest = {
      signatureParams: makeSignatureParamsMock(),
      signatureController: signatureControllerMock,
    };

    await addTypedMessage(request);

    expect(endTrace).toHaveBeenCalledTimes(2);
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.Middleware,
      id: idMock.toString(),
    });
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.Signature,
      id: idMock.toString(),
    });
  });

  describe('trace context', () => {
    const traceContextMock = { name: 'Signature' };

    const makeRequestWithTraceContext = (version?: string) => {
      const requestContext = new MiddlewareContext();
      requestContext.set('traceContext', traceContextMock);
      const signatureParams: SignatureParams = [
        messageParamsMock,
        originalRequestMock,
        requestContext,
        version,
      ];
      return { signatureParams, signatureController: signatureControllerMock };
    };

    it('passes the trace context in the options of a personal message', async () => {
      await addPersonalMessage(makeRequestWithTraceContext());

      expect(
        signatureControllerMock.newUnsignedPersonalMessage,
      ).toHaveBeenCalledWith(messageParamsMock, expect.any(Object), {
        traceContext: traceContextMock,
      });
    });

    it('passes the version and the trace context in the options of a typed message', async () => {
      await addTypedMessage(makeRequestWithTraceContext('V4'));

      expect(
        signatureControllerMock.newUnsignedTypedMessage,
      ).toHaveBeenCalledWith(
        messageParamsMock,
        expect.any(Object),
        'V4',
        undefined,
        { traceContext: traceContextMock },
      );
    });
  });

  describe('personal message SIWE detection', () => {
    const ADDRESS_MOCK = '0x935E73EDb9fF52E23BaC7F7e043A1ecD06d05477';
    const MISMATCHED_ORIGIN_MOCK = 'https://malicious.example';
    const SIGNATURE_MOCK = '0xsignature';

    // Sign-In With Ethereum message for a third-party domain.
    const SIWE_MESSAGE = [
      'metamask.github.io wants you to sign in with your Ethereum account:',
      ADDRESS_MOCK,
      '',
      'I accept the MetaMask Terms of Service: https://community.metamask.io/tos',
      '',
      'URI: https://metamask.github.io',
      'Version: 1',
      'Chain ID: 1',
      'Nonce: 32891757',
      'Issued At: 2021-09-30T16:25:24.000Z',
    ].join('\n');

    const SIWE_MESSAGE_HEX = bytesToHex(stringToBytes(SIWE_MESSAGE));

    const makePersonalSignatureParams = (data: string): SignatureParams => {
      const requestContext = new MiddlewareContext();
      requestContext.set('origin', MISMATCHED_ORIGIN_MOCK);
      requestContext.set('networkClientId', 'mainnet');

      return [
        { from: ADDRESS_MOCK, data },
        { id: idMock, jsonrpc: '2.0', method: 'personal_sign' },
        requestContext,
      ];
    };

    it('passes plain text personal message data to the controller as hex', async () => {
      await addPersonalMessage({
        signatureParams: makePersonalSignatureParams(SIWE_MESSAGE),
        signatureController: signatureControllerMock,
      });

      expect(
        signatureControllerMock.newUnsignedPersonalMessage,
      ).toHaveBeenCalledWith(
        { from: ADDRESS_MOCK, data: SIWE_MESSAGE_HEX },
        expect.objectContaining({ origin: MISMATCHED_ORIGIN_MOCK }),
        expect.any(Object),
      );
    });

    it('passes hex personal message data to the controller unchanged', async () => {
      await addPersonalMessage({
        signatureParams: makePersonalSignatureParams(SIWE_MESSAGE_HEX),
        signatureController: signatureControllerMock,
      });

      expect(
        signatureControllerMock.newUnsignedPersonalMessage,
      ).toHaveBeenCalledWith(
        { from: ADDRESS_MOCK, data: SIWE_MESSAGE_HEX },
        expect.any(Object),
        expect.any(Object),
      );
    });

    describe('with a real SignatureController', () => {
      const signPersonalMessageMock = jest.fn();

      const createSignatureController = () => {
        const messenger = new Messenger<
          MockAnyNamespace,
          MessengerActions<SignatureControllerMessenger>,
          MessengerEvents<SignatureControllerMessenger>
        >({ namespace: MOCK_ANY_NAMESPACE });

        messenger.registerActionHandler(
          'NetworkController:getNetworkClientById',
          () =>
            ({ configuration: { chainId: '0x1' } }) as unknown as ReturnType<
              typeof messenger.call<'NetworkController:getNetworkClientById'>
            >,
        );
        messenger.registerActionHandler('LoggingController:add', jest.fn());
        messenger.registerActionHandler(
          'ApprovalController:addRequest',
          jest.fn().mockResolvedValue({}),
        );
        messenger.registerActionHandler(
          'KeyringController:signPersonalMessage',
          signPersonalMessageMock.mockResolvedValue(SIGNATURE_MOCK),
        );

        return new SignatureController({
          messenger: messenger as unknown as SignatureControllerMessenger,
        });
      };

      const signAndGetMetadata = async (data: string) => {
        const signatureController = createSignatureController();

        const signature = await addPersonalMessage({
          signatureParams: makePersonalSignatureParams(data),
          signatureController,
        });

        const [metadata] = Object.values(
          signatureController.state.signatureRequests,
        );

        return {
          signature,
          metadata,
          messageParams: metadata.messageParams as MessageParamsPersonal,
        };
      };

      it('flags a plain text SIWE message from a mismatched origin as SIWE', async () => {
        const { signature, metadata, messageParams } =
          await signAndGetMetadata(SIWE_MESSAGE);

        expect(signature).toBe(SIGNATURE_MOCK);
        expect(metadata.type).toBe(SignatureRequestType.PersonalSign);
        expect(messageParams).toMatchObject({
          data: SIWE_MESSAGE_HEX,
          origin: MISMATCHED_ORIGIN_MOCK,
          siwe: {
            isSIWEMessage: true,
            parsedMessage: {
              address: ADDRESS_MOCK,
              domain: 'metamask.github.io',
            },
          },
        });
        // The confirmation raises the domain mismatch alert from this check.
        expect(
          isValidSIWEOrigin({
            from: messageParams.from,
            origin: messageParams.origin as string,
            siwe: messageParams.siwe as SIWEMessage,
          }),
        ).toBe(false);
      });

      it('signs the same bytes for plain text and hex SIWE messages', async () => {
        const plainText = await signAndGetMetadata(SIWE_MESSAGE);
        const [[plainTextSignedParams]] = signPersonalMessageMock.mock.calls;
        signPersonalMessageMock.mockClear();

        const hex = await signAndGetMetadata(SIWE_MESSAGE_HEX);
        const [[hexSignedParams]] = signPersonalMessageMock.mock.calls;

        expect(plainTextSignedParams.data).toBe(SIWE_MESSAGE_HEX);
        expect(hexSignedParams.data).toBe(plainTextSignedParams.data);
        expect(plainText.messageParams.siwe).toStrictEqual(
          hex.messageParams.siwe,
        );
      });
    });
  });
});
