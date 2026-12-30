import { bytesToHex, stringToBytes } from '@metamask/byte-utils';

import { CHAIN_IDS } from '../../../../shared/constants/network';
import { createPPOMMiddleware } from './ppom-middleware';
import { generateSecurityAlertId, validateRequestWithPPOM } from './ppom-util';

jest.mock('./ppom-util');

const CHECKSUMMED_ADDRESS = '0x935E73EDb9fF52E23BaC7F7e043A1ecD06d05477';

const MISMATCHED_ORIGIN = 'https://malicious.example';

type Encoding = 'hex' | 'plaintext';

const buildSiwePersonalSignRequest = (
  address: string,
  {
    encoding = 'hex',
    method = 'personal_sign',
    origin = 'https://metamask.github.io',
  } = {} as {
    encoding?: Encoding;
    method?: string;
    origin?: string;
  },
) => {
  const message = [
    'metamask.github.io wants you to sign in with your Ethereum account:',
    address,
    '',
    'I accept the MetaMask Terms of Service: https://community.metamask.io/tos',
    '',
    'URI: https://metamask.github.io',
    'Version: 1',
    'Chain ID: 1',
    'Nonce: 32891757',
    'Issued At: 2021-09-30T16:25:24.000Z',
  ].join('\n');

  return {
    method,
    params: [
      encoding === 'hex' ? bytesToHex(stringToBytes(message)) : message,
      address,
    ],
    jsonrpc: '2.0' as const,
    id: 1,
    origin,
    networkClientId: 'mainnet',
  };
};

const runMiddleware = async (
  ...args: Parameters<typeof buildSiwePersonalSignRequest>
) => {
  const middleware = createPPOMMiddleware(
    { state: { securityAlertsEnabled: true } } as never,
    {
      getNetworkConfigurationByNetworkClientId: () => ({
        chainId: CHAIN_IDS.MAINNET,
      }),
    } as never,
    { addSignatureSecurityAlertResponse: jest.fn() } as never,
    { listAccounts: () => [] } as never,
    jest.fn(),
  );

  // @ts-expect-error Passing a partial request for testing purposes
  await middleware(buildSiwePersonalSignRequest(...args), undefined, jest.fn());
};

describe('PPOMMiddleware SIWE exemption (real parser)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(generateSecurityAlertId).mockReturnValue('123');
    globalThis.sentry = {
      withIsolationScope: jest
        .fn()
        .mockImplementation((fn) => fn({ setTags: jest.fn() })),
      startSpan: jest.fn().mockImplementation((_, fn) => fn({})),
      startSpanManual: jest.fn().mockImplementation((_, fn) => fn({})),
    };
  });

  it('skips PPOM validation for a checksummed SIWE address', async () => {
    await runMiddleware(CHECKSUMMED_ADDRESS);

    expect(validateRequestWithPPOM).not.toHaveBeenCalled();
  });

  it('runs PPOM validation for the same SIWE message with a lowercase address', async () => {
    await runMiddleware(CHECKSUMMED_ADDRESS.toLowerCase());

    expect(validateRequestWithPPOM).toHaveBeenCalledTimes(1);
  });

  // @ts-expect-error This is missing from the Mocha type definitions
  it.each(['hex', 'plaintext'])(
    'skips PPOM validation for a %s SIWE message from a mismatched origin',
    async (encoding: Encoding) => {
      await runMiddleware(CHECKSUMMED_ADDRESS, {
        encoding,
        origin: MISMATCHED_ORIGIN,
      });

      expect(validateRequestWithPPOM).not.toHaveBeenCalled();
    },
  );

  it('runs PPOM validation for a plaintext SIWE message with a lowercase address', async () => {
    await runMiddleware(CHECKSUMMED_ADDRESS.toLowerCase(), {
      encoding: 'plaintext',
    });

    expect(validateRequestWithPPOM).toHaveBeenCalledTimes(1);
  });

  // @ts-expect-error This is missing from the Mocha type definitions
  it.each(['hex', 'plaintext'])(
    'runs PPOM validation for a %s SIWE message sent with a method other than personal_sign',
    async (encoding: Encoding) => {
      await runMiddleware(CHECKSUMMED_ADDRESS, {
        encoding,
        method: 'eth_signTypedData_v4',
      });

      expect(validateRequestWithPPOM).toHaveBeenCalledTimes(1);
    },
  );
});
