/**
 * Performance benchmark mock server configuration.
 *
 * All response payloads live in mock-responses.ts and JSON fixture files.
 */
import { Mockttp, MockedEndpoint, RequestRuleBuilder } from 'mockttp';
import { AuthenticationController } from '@metamask/profile-sync-controller';
import {
  setPassThroughInterceptor,
  type PassThroughInterceptor,
} from '../../mock-e2e-pass-through';
import {
  mockTokensV2SupportedNetworks,
  mockTokensV3Assets,
} from '../../tests/btc/mocks/tokens-api';
import {
  bridgeGetTokensPopular,
  bridgeGetTokensSearch,
  gasPrices,
  priceV1ExchangeRates,
} from '../../mock-response-data/api-responses';
import {
  KNOWN_ANSWER_HISTORICAL_PRICES_DELAY,
  KNOWN_ANSWER_QUOTE_DELAY,
  KNOWN_ANSWER_SOLANA_BLOCKHASH_DELAY,
  withKnownAnswerDelay,
} from './known-answer';
import { POWER_USER_PRICES } from './price-data';
import { buildSseResponseBody } from './swap-mocks';
import bridgeNetworkTokens from './bridge-network-tokens.json';
import bridgeTokens from './bridge-tokens.json';
import bridgeTokensPopular from './bridge-tokens-popular.json';
import bridgeTokensSearch from './bridge-tokens-search.json';
import chainsList from './chains-list.json';
import swapQuoteEthUsdc from './swap-quote-eth-usdc.json';
import swapQuoteSolUsdc from './swap-quote-sol-usdc.json';
import {
  jsonRpcResponse,
  buildSpotPricesResponse,
  buildHistoricalPricesResponse,
  buildCryptocomparePrice,
  FIAT_EXCHANGE_RATES,
  CRYPTO_EXCHANGE_RATES,
  SUPPORTED_VS_CURRENCIES,
  SUPPORTED_NETWORKS,
  BITCOIN_SPOT_PRICES,
  SOLANA_SPOT_PRICES,
  CRYPTOCOMPARE_MULTI_PRICES,
  PHISHING_DETECTION,
  SUBSCRIPTION_ELIGIBILITY,
  BRIDGE_FEATURE_FLAGS,
  CLIENT_CONFIG_FLAGS,
  SECURITY_ALERTS,
  SUGGESTED_GAS_FEES,
  GAS_PRICES,
  TOP_ASSETS,
  AGGREGATOR_METADATA,
  ACCOUNTS_TRANSACTIONS,
  ACCOUNTS_BALANCES,
  solanaGetBalanceResponse,
  solanaGetAccountInfoResponse,
  SOLANA_GET_LATEST_BLOCKHASH,
  SOLANA_GET_FEE_FOR_MESSAGE,
  SOLANA_GET_MIN_BALANCE_RENT_EXEMPTION,
  SOLANA_GET_TOKEN_ACCOUNTS_BY_OWNER,
  SOLANA_SIMULATE_TRANSACTION,
  SOLANA_GET_SIGNATURES_FOR_ADDRESS,
  solanaCatchAllResponse,
} from './mock-responses';

const AuthMocks = AuthenticationController.Mocks;

/**
 * Mock Priority System for Performance Tests
 *
 * mockttp evaluates mocks by priority (higher = checked first).
 * The catch-all in mock-e2e.js (forAnyRequest) returns empty 200 for unhandled URLs,
 * so specific mocks need higher priority to be evaluated first.
 */
export const MOCK_PRIORITIES = {
  STANDARD: 100,
  CHAIN_SPECIFIC: 200,
  CHAIN_SPECIFIC_CATCHALL: 199,
  TEST_OVERRIDE: 300,
  TEST_OVERRIDE_CATCHALL: 299,
  HIGH_PRIORITY: 500,
} as const;

export type MockPriorityLevel = keyof typeof MOCK_PRIORITIES;

/**
 * Named sets of fixture delays. `BENCHMARK_ZERO_MOCK_DELAY_SET=<name>` zeroes
 * one set and leaves every other delay as written. A delay joins a set through
 * the `set` argument at its call site.
 */
export const MOCK_DELAY_SETS = [
  'auth-api',
  'user-storage',
  'solana-rpc',
] as const;

export type MockDelaySet = (typeof MOCK_DELAY_SETS)[number];

const ZERO_MOCK_DELAY_SET = 'BENCHMARK_ZERO_MOCK_DELAY_SET';

/**
 * Read which named set of fixture delays this run zeroes.
 * @returns The set `BENCHMARK_ZERO_MOCK_DELAY_SET` names, or undefined when it
 * is unset or empty.
 */
export function getZeroedMockDelaySet(): MockDelaySet | undefined {
  const raw = process.env[ZERO_MOCK_DELAY_SET];
  if (raw === undefined || raw === '') {
    return undefined;
  }
  const set = MOCK_DELAY_SETS.find((name) => name === raw);
  if (set === undefined) {
    throw new Error(
      `${ZERO_MOCK_DELAY_SET} must be one of ${MOCK_DELAY_SETS.join(', ')}, got "${raw}"`,
    );
  }
  return set;
}

/**
 * Every fixture delay in these mocks goes through here, so that
 * `BENCHMARK_ZERO_MOCK_DELAYS=1` zeroes them all and
 * `BENCHMARK_ZERO_MOCK_DELAY_SET` zeroes only the named set.
 */
export function mockDelayMs(ms: number, set?: MockDelaySet): number {
  if (process.env.BENCHMARK_ZERO_MOCK_DELAYS === '1') {
    return 0;
  }
  const zeroedSet = getZeroedMockDelaySet();
  return set !== undefined && set === zeroedSet ? 0 : ms;
}

/**
 * Wraps a static response with a simulated network delay. Delay values are
 * based on Sentry production traces; `set` names the set whose zeroing switch
 * removes the delay.
 */
function delayedResponse<TResponse>(
  delayMs: number,
  response: TResponse,
  set?: MockDelaySet,
): (req: { url: string }) => Promise<TResponse> {
  return async () => {
    await new Promise((resolve) =>
      setTimeout(resolve, mockDelayMs(delayMs, set)),
    );
    return response;
  };
}

function delayedCallback<TResponse>(
  delayMs: number,
  callback: (req: { url: string }) => TResponse,
): (req: { url: string }) => Promise<TResponse> {
  return async (req) => {
    await new Promise((resolve) => setTimeout(resolve, mockDelayMs(delayMs)));
    return callback(req);
  };
}

type AuthMockResponse = {
  url: string | RegExp;
  requestMethod: 'GET' | 'POST' | 'PUT' | 'DELETE';
  response: unknown;
};

export async function mockAuthAPICall(
  server: Mockttp,
  mockResponse: AuthMockResponse,
  delayMs = 0,
): Promise<MockedEndpoint> {
  // Fail at registration, before any browser starts, on an unknown set name.
  getZeroedMockDelaySet();
  let requestRuleBuilder: RequestRuleBuilder | undefined;

  if (mockResponse.requestMethod === 'GET') {
    requestRuleBuilder = server.forGet(mockResponse.url);
  } else if (mockResponse.requestMethod === 'POST') {
    requestRuleBuilder = server.forPost(mockResponse.url);
  } else if (mockResponse.requestMethod === 'PUT') {
    requestRuleBuilder = server.forPut(mockResponse.url);
  } else if (mockResponse.requestMethod === 'DELETE') {
    requestRuleBuilder = server.forDelete(mockResponse.url);
  }

  if (!requestRuleBuilder) {
    throw new Error(
      `Unsupported request method: ${mockResponse.requestMethod}`,
    );
  }

  return requestRuleBuilder
    .asPriority(150)
    .always()
    .thenCallback(async (request) => {
      const waitMs = mockDelayMs(delayMs, 'auth-api');
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      const { path, body } = request;
      const [requestBodyJson, requestBodyText] = await Promise.all([
        body.getJson().catch(() => undefined),
        body.getText().catch(() => ''),
      ]);
      const requestBody = requestBodyJson ?? requestBodyText;

      const json = (
        mockResponse.response as (
          requestBody: object | string | undefined,
          path: string,
          getE2ESrpIdentifierForPublicKey: (
            publicKey: string,
          ) => string | undefined,
        ) => unknown
      )(requestBody, path, () => 'MOCK_SRP_IDENTIFIER_1');

      return {
        statusCode: 200,
        json,
      };
    });
}

const MOCK_JWT =
  'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0IiwiaWF0IjoxNzA2MTEzMDYyLCJleHAiOjE5NjkxODUwNjN9.dGVzdA';
const MOCK_ACCESS_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0IiwiaWF0IjoxNTE2MjM5MDIyfQ.dGVzdA';

/**
 * Hostname/URL patterns that must be intercepted in pass-through mode.
 * Standard mockttp rules don't reliably catch all proxied requests in MV3
 * (service worker can bypass --proxy-server), so the benchmarkPassThroughInterceptor
 * acts as a safety net inside the catch-all thenPassThrough({ beforeRequest }).
 */
const INTERCEPTED_PATTERNS: {
  match: (url: string, method: string) => boolean;
  response: Record<string, unknown>;
}[] = [
  {
    match: (url) => /^https:\/\/sentry\.io\/api/u.test(url),
    response: { statusCode: 200, json: { success: true } },
  },
  {
    match: (url) => /^https:\/\/api\.segment\.io\/v1\//u.test(url),
    response: { statusCode: 200, json: {} },
  },
  {
    match: (url) => url.includes('chainid.network/chains.json'),
    response: { statusCode: 200, json: chainsList },
  },
  {
    match: (url) => url.includes('subscription') && url.includes('eligibility'),
    response: {
      statusCode: 200,
      json: [
        {
          canSubscribe: true,
          canViewEntryModal: true,
          minBalanceUSD: 1000,
          product: 'shield',
        },
      ],
    },
  },
  {
    match: (url) =>
      /subscription\.(dev-)?api\.cx\.metamask\.io\/v1\/subscriptions$/u.test(
        url,
      ),
    response: {
      statusCode: 200,
      json: { subscriptions: [], trialedProducts: [] },
    },
  },
  {
    match: (url) => url.includes('bitcoin-mainnet.infura.io'),
    response: { statusCode: 200, json: [] },
  },
  {
    match: (url) => url.includes('tron-mainnet.infura.io'),
    response: { statusCode: 200, json: {} },
  },
  /* eslint-disable @typescript-eslint/naming-convention */
  {
    match: (url) =>
      url.includes('authentication.api.cx.metamask.io') &&
      url.includes('/nonce'),
    response: {
      statusCode: 200,
      json: {
        nonce: 'mock-nonce-for-benchmark',
        identifier: '0x0000000000000000000000000000000000000000',
        expires_in: 300,
      },
    },
  },
  {
    match: (url, method) =>
      url.includes('authentication.api.cx.metamask.io') &&
      url.includes('/srp/login') &&
      method === 'POST',
    response: {
      statusCode: 200,
      json: {
        token: MOCK_JWT,
        expires_in: 3600,
        profile: {
          profile_id: 'mock-profile-id',
          metametrics_id: 'mock-metametrics-id',
          identifier_id: 'mock-identifier-id',
          identifier_type: 'SRP',
          encrypted_storage_key: 'mock-storage-key',
        },
      },
    },
  },
  {
    match: (url) => url.includes('oidc.api.cx.metamask.io'),
    response: {
      statusCode: 200,
      json: {
        access_token: MOCK_ACCESS_TOKEN,
        expires_in: 3600,
      },
    },
  },
  {
    match: (url) =>
      url.includes('authentication.api.cx.metamask.io') &&
      url.includes('/profile/lineage'),
    response: {
      statusCode: 200,
      json: {
        lineage: [
          {
            agent: 'extension',
            metametrics_id: 'mock-metametrics-id',
            created_at: '2024-01-01',
            updated_at: '2024-01-01',
          },
        ],
      },
    },
  },
  /* eslint-enable @typescript-eslint/naming-convention */
  {
    match: (url) =>
      url.includes('authentication.api.cx.metamask.io') &&
      url.includes('/profile/accounts'),
    response: { statusCode: 200, json: [] },
  },
  {
    match: (url) => url.includes('authentication.api.cx.metamask.io'),
    response: { statusCode: 200, json: {} },
  },
  {
    match: (url, method) =>
      url.includes('user-storage.api.cx.metamask.io') &&
      (method === 'PUT' || method === 'DELETE'),
    response: { statusCode: 204 },
  },
  {
    match: (url) => url.includes('user-storage.api.cx.metamask.io'),
    response: { statusCode: 200, json: null },
  },
  {
    match: (url) => url.includes('accounts.api.cx.metamask.io'),
    response: { statusCode: 200, json: [] },
  },
  {
    match: (url) =>
      url.includes('acl.execution.metamask.io') &&
      url.includes('registry.json'),
    response: { statusCode: 200, json: { registry: {} } },
  },
  {
    match: (url) =>
      url.includes('acl.execution.metamask.io') &&
      url.includes('signature.json'),
    response: { statusCode: 200, json: { signature: 'mock-signature' } },
  },
];

/**
 * Pass-through interceptor safety net. Evaluated inside the catch-all
 * thenPassThrough({ beforeRequest }) to intercept requests that bypass
 * standard mockttp rules in MV3 proxy mode.
 *
 * @param req - The incoming request with url and method.
 * @param req.url - The request URL.
 * @param req.method - The HTTP method.
 * @returns A mock response object if matched, or null to pass through.
 */
export function benchmarkPassThroughInterceptor(req: {
  url: string;
  method: string;
}): { response: Record<string, unknown> } | null {
  for (const pattern of INTERCEPTED_PATTERNS) {
    if (pattern.match(req.url, req.method)) {
      return { response: pattern.response };
    }
  }
  return null;
}

/**
 * Common mocks for pass-through mode.
 * Returns standard mockttp rules for analytics and other noisy endpoints.
 * All rules use .always() so they match every request (not just the first).
 *
 * @param server - The mockttp server instance.
 * @returns Array of mocked endpoint promises.
 */
export function getCommonMocks(server: Mockttp): Promise<MockedEndpoint>[] {
  return [
    server
      .forGet('https://chainid.network/chains.json')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: chainsList };
      }),
    server
      .forPost(/^https:\/\/sentry\.io\/api/u)
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: { success: true } };
      }),
    server
      .forPost(/^https:\/\/api\.segment\.io\/v1\//u)
      .always()
      .thenCallback(() => {
        return { statusCode: 200 };
      }),
    server
      .forGet(
        /^https:\/\/subscription\.(dev-)?api\.cx\.metamask\.io\/v1\/subscriptions\/eligibility/u,
      )
      .always()
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: [
            {
              canSubscribe: true,
              canViewEntryModal: true,
              minBalanceUSD: 1000,
              product: 'shield',
            },
          ],
        };
      }),
    server
      .forGet(
        /^https:\/\/subscription\.(dev-)?api\.cx\.metamask\.io\/v1\/subscriptions$/u,
      )
      .always()
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: { subscriptions: [], trialedProducts: [] },
        };
      }),
    server
      .forAnyRequest()
      .forHost('bitcoin-mainnet.infura.io')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: [] };
      }),
    server
      .forAnyRequest()
      .forHost('tron-mainnet.infura.io')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: {} };
      }),
    /* eslint-disable @typescript-eslint/naming-convention */
    server
      .forGet(
        /^https:\/\/authentication\.api\.cx\.metamask\.io\/api\/v2\/nonce/u,
      )
      .always()
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: {
            nonce: 'mock-nonce-for-benchmark',
            identifier: '0x0000000000000000000000000000000000000000',
            expires_in: 300,
          },
        };
      }),
    server
      .forPost(
        /^https:\/\/authentication\.api\.cx\.metamask\.io\/api\/v2\/srp\/login/u,
      )
      .always()
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: {
            token: MOCK_JWT,
            expires_in: 3600,
            profile: {
              profile_id: 'mock-profile-id',
              metametrics_id: 'mock-metametrics-id',
              identifier_id: 'mock-identifier-id',
              identifier_type: 'SRP',
              encrypted_storage_key: 'mock-storage-key',
            },
          },
        };
      }),
    server
      .forPost(/^https:\/\/oidc\.api\.cx\.metamask\.io\/oauth2\/token/u)
      .always()
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: {
            access_token: MOCK_ACCESS_TOKEN,
            expires_in: 3600,
          },
        };
      }),
    server
      .forGet(
        /^https:\/\/authentication\.api\.cx\.metamask\.io\/api\/v2\/profile\/lineage/u,
      )
      .always()
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: {
            lineage: [
              {
                agent: 'extension',
                metametrics_id: 'mock-metametrics-id',
                created_at: '2024-01-01',
                updated_at: '2024-01-01',
              },
            ],
          },
        };
      }),
    /* eslint-enable @typescript-eslint/naming-convention */
    server
      .forGet(
        /^https:\/\/authentication\.api\.cx\.metamask\.io\/api\/v2\/profile\/accounts/u,
      )
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: [] };
      }),
    server
      .forAnyRequest()
      .forHost('authentication.api.cx.metamask.io')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: {} };
      }),
    server
      .forGet(/^https:\/\/user-storage\.api\.cx\.metamask\.io/u)
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: null };
      }),
    server
      .forPut(/^https:\/\/user-storage\.api\.cx\.metamask\.io/u)
      .always()
      .thenCallback(() => {
        return { statusCode: 204 };
      }),
    server
      .forDelete(/^https:\/\/user-storage\.api\.cx\.metamask\.io/u)
      .always()
      .thenCallback(() => {
        return { statusCode: 204 };
      }),
    server
      .forAnyRequest()
      .forHost('user-storage.api.cx.metamask.io')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: null };
      }),
    server
      .forAnyRequest()
      .forHost('accounts.api.cx.metamask.io')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: [] };
      }),
    server
      .forGet('https://acl.execution.metamask.io/latest/registry.json')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: { registry: {} } };
      }),
    server
      .forGet('https://acl.execution.metamask.io/latest/signature.json')
      .always()
      .thenCallback(() => {
        return { statusCode: 200, json: { signature: 'mock-signature' } };
      }),
  ];
}

export function userStorageHostMock(server: Mockttp): Promise<MockedEndpoint> {
  const endpointPromise = server
    .forGet()
    .forHost('user-storage.api.cx.metamask.io')
    .always()
    .thenCallback(() => ({ statusCode: 200, json: null }));

  const existingInterceptor = (server as unknown as Record<string, unknown>)
    .__passThroughInterceptor as PassThroughInterceptor | undefined;
  setPassThroughInterceptor(server, (req) => {
    if (req.url.includes('user-storage.api.cx.metamask.io')) {
      if (req.method === 'PUT' || req.method === 'DELETE') {
        return { response: { statusCode: 204 } };
      }
      return { response: { statusCode: 200, json: null } };
    }
    return existingInterceptor?.(req) ?? null;
  });

  return endpointPromise;
}

/**
 * Answers the subscriptions poll with no subscriptions, as `mock-e2e.js` does.
 * @param server - The mockttp server instance.
 * @returns The endpoint promise.
 */
export function subscriptionsMock(server: Mockttp): Promise<MockedEndpoint> {
  const subscriptionsUrl =
    /^https:\/\/subscription\.(dev-)?api\.cx\.metamask\.io\/v1\/subscriptions$/u;
  const endpointPromise = server
    .forGet(subscriptionsUrl)
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: { subscriptions: [], trialedProducts: [] },
    }));

  const existingInterceptor = (server as unknown as Record<string, unknown>)
    .__passThroughInterceptor as PassThroughInterceptor | undefined;
  setPassThroughInterceptor(server, (req) => {
    if (subscriptionsUrl.test(req.url)) {
      return {
        response: {
          statusCode: 200,
          json: { subscriptions: [], trialedProducts: [] },
        },
      };
    }
    return existingInterceptor?.(req) ?? null;
  });

  return endpointPromise;
}

const SOLANA_URL_REGEX = /^https:\/\/solana-mainnet\.infura\.io\/v3\/.*/u;

const HISTORICAL_PRICES_V3_URL =
  /^https:\/\/price\.api\.cx\.metamask\.io\/v3\/historical-prices\/[^/]+\/[^/]+/u;

export async function mockBenchmarkEndpoints(
  server: Mockttp,
): Promise<MockedEndpoint[]> {
  // Fail at registration, before any browser starts, on an unknown set name.
  getZeroedMockDelaySet();
  const endpoints: MockedEndpoint[] = [];

  endpoints.push(
    await server
      .forPost(/sentry\.io/u)
      .asPriority(150)
      .always()
      .thenCallback(
        delayedResponse(100, { statusCode: 200, json: { success: true } }),
      ),
  );

  endpoints.push(
    await server
      .forPost(/segment\.io/u)
      .asPriority(150)
      .always()
      .thenCallback(delayedResponse(100, { statusCode: 200 })),
  );

  endpoints.push(
    await server
      .forGet(/token\.api\.cx\.metamask\.io\/tokens/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(250, { statusCode: 200, json: [] })),
  );

  endpoints.push(...(await mockTokensV2SupportedNetworks(server)));
  endpoints.push(await mockTokensV3Assets(server));

  endpoints.push(
    await server
      .forGet(/defiadapters\.api\.cx\.metamask\.io\/positions/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(50, { statusCode: 200, json: [] })),
  );

  endpoints.push(
    await server
      .forGet(/on-ramp-content\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(100, { statusCode: 200, json: { networks: [] } }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/accounts\.api\.cx\.metamask\.io\/v1\/users\/.*\/surveys/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(50, { statusCode: 200, json: [] })),
  );

  endpoints.push(
    await server
      .forGet(/chainid\.network\/chains\.json/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(500, { statusCode: 200, json: chainsList }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/phishing-detection\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(300, PHISHING_DETECTION)),
  );

  endpoints.push(
    await server
      .forGet(/client-side-detection\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(250, { statusCode: 200, json: [] })),
  );

  endpoints.push(
    await mockAuthAPICall(server, AuthMocks.getMockAuthNonceResponse(), 250),
  );
  endpoints.push(
    await mockAuthAPICall(server, AuthMocks.getMockAuthLoginResponse(), 250),
  );
  endpoints.push(
    await mockAuthAPICall(
      server,
      AuthMocks.getMockAuthAccessTokenResponse(),
      300,
    ),
  );

  endpoints.push(
    await server
      .forGet(/user-storage\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(500, { statusCode: 200, json: null }, 'user-storage'),
      ),
  );

  endpoints.push(
    await server
      .forPut(/user-storage\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(500, { statusCode: 204, json: null }, 'user-storage'),
      ),
  );

  endpoints.push(
    await server
      .forGet(
        /subscription\.(api|dev-api)\.cx\.metamask\.io\/v1\/subscriptions$/u,
      )
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(400, {
          statusCode: 200,
          json: { subscriptions: [], trialedProducts: [] },
        }),
      ),
  );

  endpoints.push(
    await server
      .forGet(
        /subscription\.(api|dev-api)\.cx\.metamask\.io\/v1\/subscriptions\/eligibility/u,
      )
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(400, SUBSCRIPTION_ELIGIBILITY)),
  );

  endpoints.push(
    await server
      .forPost(/^https:\/\/mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(800, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/polygon-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/bsc-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(650, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/optimism-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(475, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/arbitrum-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(650, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/base-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(400, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/linea-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(350, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/avalanche-mainnet\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(550, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/sepolia\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/linea-sepolia\.infura\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/https:\/\/celo-mainnet\.infura\.io\/v3\/.*/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(750, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost('https://rpc.gnosischain.com/')
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(300, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/mainnet\.era\.zksync\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(375, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/carrot\.megaeth\.com/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(100, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forPost(/testnet-rpc\.monad\.xyz/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(100, jsonRpcResponse('0x0'))),
  );

  endpoints.push(
    await server
      .forAnyRequest()
      .forHost('accounts.google.com')
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(100, { statusCode: 200, json: [] })),
  );

  endpoints.push(
    await server
      .forGet(/metamask\.github\.io\/ledger-iframe-bridge/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(100, {
          statusCode: 200,
          headers: { 'Content-Type': 'text/html' },
          body: '<!DOCTYPE html><html><body></body></html>',
        }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/tx-sentinel.*\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(100, { statusCode: 200, json: { networks: [] } }),
      ),
  );

  endpoints.push(
    await server
      .forAnyRequest()
      .forHost('trigger.api.cx.metamask.io')
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(100, { statusCode: 200, json: [] })),
  );

  endpoints.push(
    await server
      .forAnyRequest()
      .forHost('notification.api.cx.metamask.io')
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(100, { statusCode: 200, json: { notifications: [] } }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/cdn\.contentful\.com/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(100, { statusCode: 200, json: { items: [] } }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/static\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(200, {
          statusCode: 200,
          headers: { 'Content-Type': 'image/png' },
          body: Buffer.from([]),
        }),
      ),
  );

  endpoints.push(
    await server
      .forGet('https://acl.execution.metamask.io/latest/registry.json')
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(500, { statusCode: 200, json: { registry: {} } }),
      ),
  );

  endpoints.push(
    await server
      .forGet('https://acl.execution.metamask.io/latest/signature.json')
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(500, {
          statusCode: 200,
          json: { signature: 'mock-signature' },
        }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/portfolio\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(800, {
          statusCode: 200,
          body: '<!DOCTYPE html><html><body>Portfolio</body></html>',
        }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/price\.api\.cx\.metamask\.io\/v\d+\/supportedVsCurrencies/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, SUPPORTED_VS_CURRENCIES)),
  );

  endpoints.push(
    await server
      .forGet(/price\.api\.cx\.metamask\.io\/v\d+\/supportedNetworks/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, SUPPORTED_NETWORKS)),
  );

  endpoints.push(
    await server
      .forGet(
        /https:\/\/price\.api\.cx\.metamask\.io\/v[1-9]\/exchange-rates\/fiat/u,
      )
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(100, FIAT_EXCHANGE_RATES)),
  );

  endpoints.push(
    await priceV1ExchangeRates
      .rule(server)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(100, CRYPTO_EXCHANGE_RATES)),
  );

  endpoints.push(
    await server
      .forGet(/price\.api\.cx\.metamask\.io\/v\d+\/spot-prices\/bitcoin/u)
      .asPriority(102)
      .always()
      .thenCallback(delayedResponse(200, BITCOIN_SPOT_PRICES)),
  );

  endpoints.push(
    await server
      .forGet(/price\.api\.cx\.metamask\.io\/v\d+\/spot-prices\/solana/u)
      .asPriority(102)
      .always()
      .thenCallback(delayedResponse(200, SOLANA_SPOT_PRICES)),
  );

  endpoints.push(
    await server
      .forGet(/price\.api\.cx\.metamask\.io\/v\d+\/spot-prices\?.*solana/u)
      .asPriority(103)
      .always()
      .thenCallback(
        delayedCallback(200, (req) =>
          buildSpotPricesResponse(req.url, POWER_USER_PRICES),
        ),
      ),
  );

  endpoints.push(
    await server
      .forGet(/price\.api\.cx\.metamask\.io\/v\d+\/spot-prices/u)
      .asPriority(101)
      .always()
      .thenCallback(
        delayedCallback(200, (req) =>
          buildSpotPricesResponse(req.url, POWER_USER_PRICES),
        ),
      ),
  );

  // The three historical-prices rules carry the known-answer lever outside
  // their fixed delay, so it applies with the fixture's delays zeroed too.
  endpoints.push(
    await server
      .forGet(
        /https:\/\/price\.api\.cx\.metamask\.io\/v[1-9]\/chains\/.*\/historical-prices/u,
      )
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        withKnownAnswerDelay(
          KNOWN_ANSWER_HISTORICAL_PRICES_DELAY,
          delayedResponse(600, buildHistoricalPricesResponse()),
        ),
      ),
  );

  endpoints.push(
    await server
      .forGet(
        /https:\/\/price\.api\.cx\.metamask\.io\/v[1-9]\/networks\/.*\/historical-prices/u,
      )
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        withKnownAnswerDelay(
          KNOWN_ANSWER_HISTORICAL_PRICES_DELAY,
          delayedResponse(600, buildHistoricalPricesResponse()),
        ),
      ),
  );

  // The asset page's price chart requests
  // `/v3/historical-prices/{caipChainId}/{assetType}`
  // (`ui/pages/asset/hooks/useHistoricalPrices.ts`), which neither rule above
  // matches.
  endpoints.push(
    await server
      .forGet(HISTORICAL_PRICES_V3_URL)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        withKnownAnswerDelay(
          KNOWN_ANSWER_HISTORICAL_PRICES_DELAY,
          delayedResponse(600, buildHistoricalPricesResponse()),
        ),
      ),
  );

  endpoints.push(
    await server
      .forGet(/^https:\/\/min-api\.cryptocompare\.com\/data\/pricemulti/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, CRYPTOCOMPARE_MULTI_PRICES)),
  );

  endpoints.push(
    await server
      .forGet(/^https:\/\/min-api\.cryptocompare\.com\/data\/price(?!multi)/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedCallback(500, (req) => buildCryptocomparePrice(req.url)),
      ),
  );

  endpoints.push(
    await server
      .forGet(
        /accounts\.api\.cx\.metamask\.io\/v1\/accounts\/.*\/transactions/u,
      )
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, ACCOUNTS_TRANSACTIONS)),
  );

  endpoints.push(
    await server
      .forGet(/accounts\.api\.cx\.metamask\.io\/v1\/accounts\/.*\/balances/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(550, ACCOUNTS_BALANCES)),
  );

  // Solana RPC mock delays calibrated to real-world infura solana-mainnet latency:
  //   getSlot / getHealth / simple calls : ~50–150 ms  → 100 ms
  //   getBalance / getAccountInfo        : p50 ~100–250 ms → 150 ms
  //   getTokenAccountsByOwner            : scan, ~100–300 ms → 200 ms
  //   simulateTransaction                : heavy, ~200–400 ms → 300 ms
  //   getSignaturesForAddress            : tx history, ~200–500 ms → 350 ms
  //   catch-all (any other method)       : real p95 ~300–600 ms → 450 ms
  //                                        (previously 1500 ms — 2.5–5× too high)
  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getBalance' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(async (req) => {
        const body = (await req.body.getJson()) as { id?: string };
        await new Promise((resolve) =>
          setTimeout(resolve, mockDelayMs(150, 'solana-rpc')),
        );
        return solanaGetBalanceResponse(body.id || '1337');
      }),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getAccountInfo' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(async (req) => {
        const body = (await req.body.getJson()) as { id?: string };
        await new Promise((resolve) =>
          setTimeout(resolve, mockDelayMs(150, 'solana-rpc')),
        );
        return solanaGetAccountInfoResponse(body.id || '1337');
      }),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getLatestBlockhash' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(
        withKnownAnswerDelay(
          KNOWN_ANSWER_SOLANA_BLOCKHASH_DELAY,
          delayedResponse(100, SOLANA_GET_LATEST_BLOCKHASH, 'solana-rpc'),
        ),
      ),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getFeeForMessage' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(
        delayedResponse(100, SOLANA_GET_FEE_FOR_MESSAGE, 'solana-rpc'),
      ),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getMinimumBalanceForRentExemption' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(
        delayedResponse(
          100,
          SOLANA_GET_MIN_BALANCE_RENT_EXEMPTION,
          'solana-rpc',
        ),
      ),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getTokenAccountsByOwner' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(
        delayedResponse(200, SOLANA_GET_TOKEN_ACCOUNTS_BY_OWNER, 'solana-rpc'),
      ),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'simulateTransaction' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(
        delayedResponse(300, SOLANA_SIMULATE_TRANSACTION, 'solana-rpc'),
      ),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .withJsonBodyIncluding({ method: 'getSignaturesForAddress' })
      .asPriority(MOCK_PRIORITIES.HIGH_PRIORITY)
      .always()
      .thenCallback(
        delayedResponse(350, SOLANA_GET_SIGNATURES_FOR_ADDRESS, 'solana-rpc'),
      ),
  );

  endpoints.push(
    await server
      .forPost(SOLANA_URL_REGEX)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE_CATCHALL)
      .always()
      .thenCallback(async (req) => {
        const body = (await req.body.getJson()) as { id?: string };
        await new Promise((resolve) =>
          setTimeout(resolve, mockDelayMs(450, 'solana-rpc')),
        );
        return solanaCatchAllResponse(body.id || '1337');
      }),
  );

  endpoints.push(
    await bridgeGetTokensPopular
      .rule(server)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(300, { statusCode: 200, json: bridgeTokensPopular }),
      ),
  );

  endpoints.push(
    await bridgeGetTokensSearch
      .rule(server)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(300, { statusCode: 200, json: bridgeTokensSearch }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/getTokens/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(300, { statusCode: 200, json: bridgeTokens }),
      ),
  );

  endpoints.push(
    await server
      .forGet(/getQuoteStream/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        // The known-answer lever wraps the fixed delay rather than adding to
        // it, so `BENCHMARK_ZERO_MOCK_DELAYS=1` zeroes the fixed delay alone.
        withKnownAnswerDelay(
          KNOWN_ANSWER_QUOTE_DELAY,
          delayedCallback(2000, (req) => {
            const isSolana = req.url.includes('srcChainId=1151111081099710');
            const quote = isSolana ? swapQuoteSolUsdc : swapQuoteEthUsdc;
            return {
              statusCode: 200,
              headers: { 'Content-Type': 'text/event-stream' },
              body: buildSseResponseBody([quote]),
            };
          }),
        ),
      ),
  );

  endpoints.push(
    await server
      .forGet(/getQuote(?!Stream)/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        withKnownAnswerDelay(
          KNOWN_ANSWER_QUOTE_DELAY,
          delayedCallback(2000, (req) => {
            const isSolana = req.url.includes('srcChainId=1151111081099710');
            const quote = isSolana ? swapQuoteSolUsdc : swapQuoteEthUsdc;
            return { statusCode: 200, json: [quote] };
          }),
        ),
      ),
  );

  endpoints.push(
    await server
      .forGet(/bridge\.api\.cx\.metamask\.io/u)
      .asPriority(50)
      .always()
      .thenCallback(delayedResponse(500, { statusCode: 200, json: [] })),
  );

  endpoints.push(
    await server
      .forGet(/bridge\.api\.cx\.metamask\.io\/featureFlags/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(450, BRIDGE_FEATURE_FLAGS)),
  );

  endpoints.push(
    await server
      .forGet(/client-config\.api\.cx\.metamask\.io\/v1\/flags/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(350, CLIENT_CONFIG_FLAGS)),
  );

  endpoints.push(
    await server
      .forPost(/https:\/\/security-alerts\.api\.cx\.metamask\.io/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(400, SECURITY_ALERTS)),
  );

  endpoints.push(
    await server
      .forGet(/gas\.api\.cx\.metamask\.io\/networks\/\d+\/suggestedGasFees/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, SUGGESTED_GAS_FEES)),
  );

  endpoints.push(
    await gasPrices
      .rule(server)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(600, GAS_PRICES)),
  );

  endpoints.push(
    await server
      .forGet(/\/topAssets/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(400, TOP_ASSETS)),
  );

  endpoints.push(
    await server
      .forGet(/\/aggregatorMetadata/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(delayedResponse(500, AGGREGATOR_METADATA)),
  );

  endpoints.push(
    await server
      .forGet(/bridge\.api\.cx\.metamask\.io\/networks\/\d+\/tokens/u)
      .asPriority(MOCK_PRIORITIES.TEST_OVERRIDE)
      .always()
      .thenCallback(
        delayedResponse(300, { statusCode: 200, json: bridgeNetworkTokens }),
      ),
  );

  return endpoints;
}
