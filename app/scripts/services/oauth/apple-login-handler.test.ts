import { Web3AuthNetwork } from '@metamask/seedless-onboarding-controller';
import { AuthConnection } from '../../../../shared/constants/onboarding';
import { AppleLoginHandler } from './apple-login-handler';
import { LoginHandlerOptions, WebAuthenticator } from './types';

const MOCK_AUTH_SERVER_URL = 'https://auth.example.com';
const MOCK_CLIENT_ID = 'mock-apple-client-id';
const MOCK_NETWORK = Web3AuthNetwork.Devnet;
const MOCK_CODE_VERIFIER = 'mock-code-verifier';
const MOCK_CODE_CHALLENGE = 'mock-code-challenge';
const MOCK_NONCE = 'mock-nonce';
const MOCK_REDIRECT_URI = 'https://mocked-redirect-uri';

function createAppleLoginHandler(
  overrides: Partial<LoginHandlerOptions> = {},
): AppleLoginHandler {
  const webAuthenticator: WebAuthenticator = {
    getRedirectURL: jest.fn().mockReturnValue(MOCK_REDIRECT_URI),
    generateNonce: jest.fn().mockReturnValue(MOCK_NONCE),
    generateCodeVerifierAndChallenge: jest.fn().mockResolvedValue({
      codeVerifier: MOCK_CODE_VERIFIER,
      challenge: MOCK_CODE_CHALLENGE,
    }),
    launchWebAuthFlow: jest.fn(),
  };

  const handler = new AppleLoginHandler({
    authServerUrl: MOCK_AUTH_SERVER_URL,
    oAuthClientId: MOCK_CLIENT_ID,
    web3AuthNetwork: MOCK_NETWORK,
    webAuthenticator,
    ...overrides,
  });

  handler.codeVerifier = MOCK_CODE_VERIFIER;

  return handler;
}

describe('AppleLoginHandler', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('generateAuthTokenRequestData', () => {
    it('omits code when not provided', () => {
      const handler = createAppleLoginHandler();
      const result = JSON.parse(handler.generateAuthTokenRequestData());

      expect(result).toStrictEqual({
        // eslint-disable-next-line @typescript-eslint/naming-convention
        code_verifier: MOCK_CODE_VERIFIER,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        client_id: MOCK_CLIENT_ID,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        redirect_uri: `${MOCK_AUTH_SERVER_URL}/api/v1/oauth/callback`,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        login_provider: AuthConnection.Apple,
        network: MOCK_NETWORK,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        access_type: 'offline',
      });
      expect(result).not.toHaveProperty('code');
    });

    it('omits code when an empty string is provided', () => {
      const handler = createAppleLoginHandler();
      const result = JSON.parse(handler.generateAuthTokenRequestData(''));

      expect(result).not.toHaveProperty('code');
    });

    it('includes code when provided', () => {
      const handler = createAppleLoginHandler();
      const result = JSON.parse(
        handler.generateAuthTokenRequestData('mock-auth-code'),
      );

      expect(result).toStrictEqual({
        code: 'mock-auth-code',
        // eslint-disable-next-line @typescript-eslint/naming-convention
        code_verifier: MOCK_CODE_VERIFIER,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        client_id: MOCK_CLIENT_ID,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        redirect_uri: `${MOCK_AUTH_SERVER_URL}/api/v1/oauth/callback`,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        login_provider: AuthConnection.Apple,
        network: MOCK_NETWORK,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        access_type: 'offline',
      });
    });
  });

  describe('getAuthIdToken', () => {
    it('sends code in the verify request body when provided', async () => {
      const handler = createAppleLoginHandler();
      const mockResponse = {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        id_token: 'mock-id-token',
      };
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        json: jest.fn().mockResolvedValue(mockResponse),
      } as unknown as Response);

      const res = await handler.getAuthIdToken('mock-auth-code');

      expect(res).toStrictEqual(mockResponse);
      expect(fetchSpy).toHaveBeenCalledWith(
        `${MOCK_AUTH_SERVER_URL}/api/v1/oauth/callback/verify`,
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: handler.generateAuthTokenRequestData('mock-auth-code'),
        }),
      );
    });

    it('omits code in the verify request body when not provided', async () => {
      const handler = createAppleLoginHandler();
      const mockResponse = {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        id_token: 'mock-id-token',
      };
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        json: jest.fn().mockResolvedValue(mockResponse),
      } as unknown as Response);

      const res = await handler.getAuthIdToken();

      expect(res).toStrictEqual(mockResponse);
      expect(fetchSpy).toHaveBeenCalledWith(
        `${MOCK_AUTH_SERVER_URL}/api/v1/oauth/callback/verify`,
        expect.objectContaining({
          method: 'POST',
          body: handler.generateAuthTokenRequestData(),
        }),
      );
    });
  });
});
