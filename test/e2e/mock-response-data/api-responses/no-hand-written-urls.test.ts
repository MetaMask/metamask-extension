import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import {
  endpointKey,
  extractUrlLiterals,
  findMatchingDefinition,
  hostOf,
  isApiHost,
  type ScannedDefinition,
  type UrlLiteral,
} from './scan-hand-written-urls';
import * as apiResponses from '.';

/**
 * Guards the rule of this folder: an endpoint with a definition is mocked
 * through it, and an endpoint of a MetaMask API without one is a conscious
 * exception. The test reads every `.ts` and `.js` file under `test/e2e` and
 * looks at the string, template and regex literals that are a URL, including
 * a regex that starts at a MetaMask host without the scheme, as in
 * `/token\.api\.cx\.metamask\.io\/tokens/u`.
 *
 * - Layer 1: a literal that a definition's matcher accepts (`url`, `urlFor` or
 *   `syncUrl`, with the query dropped as mockttp does) must go through that
 *   definition: `<definition>.mock()`, `.mockRaw()`, `.mockVariant()` or
 *   `.rule()`. Allowed only through `DEFINED_ENDPOINT_EXCEPTIONS`.
 * - Layer 2: a literal that points to a MetaMask API host, or a host a
 *   definition mocks, and has no definition must be in
 *   `UNDEFINED_ENDPOINT_ALLOWLIST`, or get a definition. A host written with
 *   a group, as in `subscription\.(api|dev-api)`, counts as its first
 *   alternative.
 *
 * Not scanned: this folder, `*.test.*` files (they send requests to the mock
 * helpers, they do not register mocks), literals that are only an origin
 * (`https://price.api.cx.metamask.io`), URLs built from a constant, as in
 * `${BASE_URL}/v1/flags`, and regexes with no host, as in `/\/topAssets/u`.
 * The `includes()` matchers of `benchmarks/mocks/` test a fragment such as
 * `api.cx.metamask.io`, never a whole URL, so they are not literals the
 * scanner reads.
 */

type DefinedEndpointException = {
  /** Path from the repository root. */
  file: string;
  reason: string;
  /** The `endpointKey` of each literal. */
  endpoints: string[];
};

type UndefinedEndpointGroup = {
  reason: string;
  /** The `endpointKey` of each literal. */
  endpoints: string[];
};

const DEFINED_ENDPOINT_EXCEPTIONS: DefinedEndpointException[] = [
  {
    file: 'test/e2e/snaps/test-snap-namelookup.spec.ts',
    reason:
      'Owned by @MetaMask/core-platform, which this migration does not involve; move them to tokenSupportedNetworks.rule() and tokensSupportedNetworks.rule() with that team.',
    endpoints: [
      'https://token.api.cx.metamask.io/v2/supportedNetworks',
      'https://tokens.api.cx.metamask.io/v2/supportedNetworks',
    ],
  },
  {
    file: 'test/e2e/tests/notifications/mocks.ts',
    reason:
      'Serves productAnnouncement from cdn only; contentfulBanners.url also matches preview.contentful.com, so the promotionalBanner request would get this body.',
    endpoints: ['https://cdn.contentful.com/.*'],
  },
  {
    file: 'test/e2e/tests/solana/common-solana.ts',
    reason:
      'Serves the Solana spot prices to every v1 to v9 request; narrowing it to priceV3Spot.rule() needs the Solana specs run first.',
    endpoints: ['https://price.api.cx.metamask.io/v[1-9]/spot-prices'],
  },
  {
    file: 'test/e2e/benchmarks/mocks/performance-mocks.ts',
    reason:
      'Benchmark mocks ranked by asPriority() that cover more than the definition (a whole host, any API version or any chain), so a definition would serve fewer requests.',
    endpoints: [
      'https://token.api.cx.metamask.io/tokens',
      'https://on-ramp-content.api.cx.metamask.io',
      'https://phishing-detection.api.cx.metamask.io',
      'https://client-side-detection.api.cx.metamask.io',
      'https://tx-sentinel.*.api.cx.metamask.io',
      'https://price.api.cx.metamask.io/v\\d+/supportedNetworks',
      'https://price.api.cx.metamask.io/v\\d+/spot-prices/bitcoin',
      'https://price.api.cx.metamask.io/v\\d+/spot-prices',
      'https://bridge.api.cx.metamask.io',
      'https://bridge.api.cx.metamask.io/networks/\\d+/tokens',
    ],
  },
];

const UNDEFINED_ENDPOINT_ALLOWLIST: UndefinedEndpointGroup[] = [
  {
    reason:
      'Remote feature flags: every spec serves its own flag set, so there is no shared fixture.',
    endpoints: ['https://client-config.api.cx.metamask.io/v1/flags'],
  },
  {
    reason:
      'Accounts API v6 balances: only v5 is defined; each spec builds its own balances.',
    endpoints: ['https://accounts.api.cx.metamask.io/v6/multiaccount/balances'],
  },
  {
    reason:
      'Other Accounts API routes (v1/v2 accounts, surveys, networks, active networks): handlers answer from the spec data.',
    endpoints: [
      'https://account.api.cx.metamask.io/networks',
      'https://accounts.api.cx.metamask.io/v1/accounts/0x5cfe73b6021e818b776b421b1c4db2474086a7e1/',
      'https://accounts.api.cx.metamask.io/v1/accounts/0xF68464152d7289D7eA9a2bEC2E0035c45188223c/transactions',
      'https://accounts.api.cx.metamask.io/v1/accounts/.*/balances',
      'https://accounts.api.cx.metamask.io/v1/accounts/.*/transactions',
      'https://accounts.api.cx.metamask.io/v1/networks/\\d+/transactions/0x[0-9a-fA-F]+',
      'https://accounts.api.cx.metamask.io/v2/accounts/0x5cfe73b6021e818b776b421b1c4db2474086a7e1/balances',
      'https://accounts.api.cx.metamask.io/v2/accounts/.*/balances',
      'https://accounts.api.cx.metamask.io/v1/users/.*/surveys',
      'https://accounts.api.cx.metamask.io/v2/activeNetworks',
    ],
  },
  {
    reason:
      'Authentication, OIDC and auth-service flows (onboarding, seedless, rewards): one handler per flow, no shared fixture.',
    endpoints: [
      'https://authentication.api.cx.metamask.io/api/v2/nonce',
      'https://authentication.api.cx.metamask.io/api/v2/profile/accounts',
      'https://authentication.api.cx.metamask.io/api/v2/profile/lineage',
      'https://authentication.api.cx.metamask.io/api/v2/profile/pair/identifier',
      'https://authentication.api.cx.metamask.io/api/v2/srp/login',
      'https://auth-service.dev-api.cx.metamask.io/api/v1/oauth/marketing_opt_in_status',
      'https://auth-service.dev-api.cx.metamask.io/api/v1/oauth/mint',
      'https://auth-service.dev-api.cx.metamask.io/api/v1/oauth/token',
      'https://auth-service.dev-api.cx.metamask.io/api/v2/oauth/renew_refresh_token',
      'https://auth-service.dev-api.cx.metamask.io/api/v2/oauth/revoke',
      'https://oidc.api.cx.metamask.io/oauth2/token',
      'https://rewards.uat-api.cx.metamask.io/auth/mobile-login',
      'https://rewards.uat-api.cx.metamask.io/public/rewards/ois',
    ],
  },
  {
    reason:
      'User storage and notifications: stateful mock controllers, not a fixed response.',
    endpoints: [
      'https://user-storage.api.cx.metamask.io',
      'https://user-storage.(?:dev-api|uat-api|api).cx.metamask.io/api/v1/preferences/notifications',
      'https://notification.api.cx.metamask.io/api/v4/notifications',
    ],
  },
  {
    reason:
      'Bridge routes per chain other than Ethereum and Linea (the defined ones), plus trades, quotes and quote streams, which are scenario-specific (see "Other layouts" in the README).',
    endpoints: [
      'https://bridge.api.cx.metamask.io/networks/1',
      'https://bridge.api.cx.metamask.io/networks/1/trades',
      'https://bridge.api.cx.metamask.io/networks/137/aggregatorMetadata',
      'https://bridge.api.cx.metamask.io/networks/137/tokens',
      'https://bridge.api.cx.metamask.io/networks/137/topAssets',
      'https://bridge.api.cx.metamask.io/networks/42161/aggregatorMetadata',
      'https://bridge.api.cx.metamask.io/networks/42161/tokens',
      'https://bridge.api.cx.metamask.io/networks/56/aggregatorMetadata',
      'https://bridge.api.cx.metamask.io/networks/56/tokens',
      'https://bridge.api.cx.metamask.io/networks/56/topAssets',
      'https://bridge.dev-api.cx.metamask.io/getQuoteStream',
      'https://bridge.(api|dev-api).cx.metamask.io/getQuote',
      'https://bridge.(api|dev-api).cx.metamask.io/getQuote(?!Stream)',
      'https://bridge.(api|dev-api).cx.metamask.io/getQuoteStream',
      'https://swap.api.cx.metamask.io/networks/1/aggregatorMetadata',
      'https://swap.api.cx.metamask.io/networks/1/topAssets',
    ],
  },
  {
    reason:
      'Price API routes without a definition: historical prices, v2 chain and Solana spot prices, supported currencies and the legacy fiat exchange rates (not price-v1-exchange-rates, which is /v1/exchange-rates).',
    endpoints: [
      'https://price.api.cx.metamask.io/v1/1/historical-prices/0x0000000000000000000000000000000000000000',
      'https://price.api.cx.metamask.io/v1/1/historical-prices/0x6B175474E89094C44Da98b954EedeAC495271d0F',
      'https://price.api.cx.metamask.io/v1/1/historical-prices/0x[a-fA-F0-9]{40}',
      'https://price.api.cx.metamask.io/v[1-9]/chains/.*/historical-prices',
      'https://price.api.cx.metamask.io/v[1-9]/exchange-rates/fiat',
      'https://price.api.cx.metamask.io/v[1-9]/networks/.*/historical-prices',
      'https://price.api.cx.metamask.io/v1/exchange-rates/fiat',
      'https://price.api.cx.metamask.io/v2/chains/\\d+/spot-prices',
      'https://price.api.cx.metamask.io/v\\d+/spot-prices/solana',
      'https://price.api.cx.metamask.io/v\\d+/supportedVsCurrencies',
    ],
  },
  {
    reason:
      'Token API lookups without a definition: search, asset metadata and v3 chain assets.',
    endpoints: [
      'https://token.api.cx.metamask.io/assets',
      'https://token.api.cx.metamask.io/tokens/search',
      'https://token.api.cx.metamask.io/v2/assets',
      'https://tokens.api.cx.metamask.io/v3/chains/.+/assets',
    ],
  },
  {
    reason: 'NFT API: no definition, each spec serves its own collection data.',
    endpoints: [
      'https://nft.api.cx.metamask.io/collections',
      'https://nft.api.cx.metamask.io/tokens',
      'https://nft.api.cx.metamask.io/users/0x[0-9a-fA-F]{40}/tokens',
      'https://nft.api.cx.metamask.io/users/*/tokens',
      'https://nft.api.cx.metamask.io/users/.*/tokens',
    ],
  },
  {
    reason:
      'Security APIs (phishing detection POST and diffs, client-side detection, security alerts): handlers answer per spec.',
    endpoints: [
      'https://client-side-detection.api.cx.metamask.io/',
      'https://phishing-detection.api.cx.metamask.io/',
      'https://phishing-detection.api.cx.metamask.io/v2/diffsSince',
      'https://security-alerts.api.cx.metamask.io',
      'https://security-alerts.api.cx.metamask.io/solana/message/scan',
    ],
  },
  {
    reason:
      'Shield subscription, ruleset and claims services: served by the shield and benchmark mock helpers.',
    endpoints: [
      'https://ruleset-engine.api.cx.metamask.io/v1',
      'https://subscription.api.cx.metamask.io/v1',
      'https://subscription.api.cx.metamask.io/v1/subscriptions',
      'https://subscription.api.cx.metamask.io/v1/subscriptions/eligibility',
      'https://subscription.(api|dev-api).cx.metamask.io/v1/subscriptions',
      'https://subscription.(api|dev-api).cx.metamask.io/v1/subscriptions/eligibility',
      'https://subscription.(dev-)?api.cx.metamask.io/v1/subscriptions',
      'https://subscription.(dev-)?api.cx.metamask.io/v1/subscriptions/eligibility',
    ],
  },
  {
    reason:
      'Other APIs with no definition: DeFi positions, gas networks, signature insights base URL, money vaults and the card eligibility check.',
    endpoints: [
      'https://defiadapters.api.cx.metamask.io/positions',
      'https://defiadapters.api.cx.metamask.io/positions/0x5cfe73b6021e818b776b421b1c4db2474086a7e1',
      'https://gas.api.cx.metamask.io/v1/supportedNetworks',
      'https://money.api.cx.metamask.io/v1/vaults',
      'https://on-ramp.api.cx.metamask.io/eligibility/mm-card',
      'https://signature-insights.api.cx.metamask.io/v1',
    ],
  },
  {
    reason:
      'MetaMask Pay intents relay (quote, execute, status): scenario-specific handlers in the metamask-pay mocks.',
    endpoints: [
      'https://intents.(uat-)?api.cx.metamask.io/relay/execute',
      'https://intents.(uat-)?api.cx.metamask.io/relay/intents/status',
      'https://intents.(uat-)?api.cx.metamask.io/relay/quote',
    ],
  },
  {
    reason:
      'URL inside a feature flag payload of the registry, not a request a spec mocks.',
    endpoints: [
      'https://intents.api.cx.metamask.io/relay/execute',
      'https://intents.api.cx.metamask.io/relay/quote',
    ],
  },
];

const E2E_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(E2E_ROOT, '../..');

const exportNames = new Map<unknown, string>(
  Object.entries(apiResponses).map(([name, value]) => [value, name]),
);

const definitions: ScannedDefinition[] = Object.values(
  apiResponses.API_ENDPOINTS,
).map((endpoint) => ({
  name: exportNames.get(endpoint) ?? endpoint.id,
  url: endpoint.url,
  urlFor: endpoint.urlFor,
  syncUrl: endpoint.syncUrl,
}));

function listSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || fullPath === __dirname
        ? []
        : listSourceFiles(fullPath);
    }
    return /(?<!\.test)\.(ts|js)$/u.test(entry.name) ? [fullPath] : [];
  });
}

type Finding = {
  literal: UrlLiteral;
  endpoint: string;
  definition?: ScannedDefinition;
};

/**
 * Sorts the URL literals of a set of files into those a definition matches
 * (layer 1) and those that point to a MetaMask API host without a definition
 * (layer 2).
 *
 * @param files - The files' code, by path from the repository root.
 * @returns The findings of both layers.
 */
function scan(files: Record<string, string>) {
  const defined: Finding[] = [];
  const undefinedEndpoints: Finding[] = [];
  for (const [file, source] of Object.entries(files)) {
    for (const literal of extractUrlLiterals(source, file)) {
      const endpoint = endpointKey(literal);
      const definition = findMatchingDefinition(literal, definitions);
      const host = hostOf(literal);
      if (definition && endpoint) {
        defined.push({ literal, endpoint, definition });
      } else if (endpoint && host && isApiHost(host, definitions)) {
        undefinedEndpoints.push({ literal, endpoint });
      }
    }
  }
  return { defined, undefinedEndpoints };
}

const repoFiles = Object.fromEntries(
  listSourceFiles(E2E_ROOT).map((file) => [
    path.relative(REPO_ROOT, file),
    readFileSync(file, 'utf8'),
  ]),
);

const findings = scan(repoFiles);

const isException = ({ literal, endpoint }: Finding) =>
  DEFINED_ENDPOINT_EXCEPTIONS.some(
    (exception) =>
      exception.file === literal.file && exception.endpoints.includes(endpoint),
  );

describe('hand-written API URLs in the E2E suite', () => {
  describe('layer 1: endpoints with a definition', () => {
    it('go through the definition', () => {
      const offenders = findings.defined
        .filter((finding) => !isException(finding))
        .map(
          ({ literal, definition }) =>
            `${literal.file}:${literal.line} writes ${literal.text}, which \`${definition?.name}\` defines. Use ${definition?.name}.mock(), .mockRaw(), .mockVariant() or .rule() instead, or add an entry with a reason to DEFINED_ENDPOINT_EXCEPTIONS.`,
        );

      expect(offenders).toStrictEqual([]);
    });

    it('has no exception that matches nothing', () => {
      const stale = DEFINED_ENDPOINT_EXCEPTIONS.flatMap(({ file, endpoints }) =>
        endpoints
          .filter(
            (exception) =>
              !findings.defined.some(
                ({ literal, endpoint }) =>
                  literal.file === file && endpoint === exception,
              ),
          )
          .map((endpoint) => `${file}: ${endpoint}`),
      );

      expect(stale).toStrictEqual([]);
    });

    it('gives every exception a reason', () => {
      expect(
        DEFINED_ENDPOINT_EXCEPTIONS.filter(({ reason }) => !reason.trim()),
      ).toStrictEqual([]);
    });
  });

  describe('layer 2: MetaMask API endpoints without a definition', () => {
    const allowed = new Set(
      UNDEFINED_ENDPOINT_ALLOWLIST.flatMap(({ endpoints }) => endpoints),
    );

    it('are defined, or allowlisted with a reason', () => {
      const offenders = findings.undefinedEndpoints
        .filter(({ endpoint }) => !allowed.has(endpoint))
        .map(
          ({ literal, endpoint }) =>
            `${literal.file}:${literal.line} writes ${literal.text}, an endpoint of ${hostOf(literal)} that has no definition. Add one to api-responses/index.ts with defineApiMock, or add '${endpoint}' to UNDEFINED_ENDPOINT_ALLOWLIST with a reason.`,
        );

      expect(offenders).toStrictEqual([]);
    });

    it('has no allowlist entry that matches nothing', () => {
      const used = new Set(
        findings.undefinedEndpoints.map(({ endpoint }) => endpoint),
      );

      expect(
        [...allowed].filter((endpoint) => !used.has(endpoint)),
      ).toStrictEqual([]);
    });

    it('gives every group a reason and lists an endpoint once', () => {
      const endpoints = UNDEFINED_ENDPOINT_ALLOWLIST.flatMap(
        (group) => group.endpoints,
      );

      expect(
        UNDEFINED_ENDPOINT_ALLOWLIST.filter(({ reason }) => !reason.trim()),
      ).toStrictEqual([]);
      expect(new Set(endpoints).size).toBe(endpoints.length);
    });
  });

  describe('scanner', () => {
    const gasPricesDefinition: ScannedDefinition = {
      name: 'gasPrices',
      url: /^https:\/\/gas\.api\.cx\.metamask\.io\/networks\/\d+\/gasPrices(?:\?.*)?$/u,
      urlFor: ({ chainId }: { chainId: number }) =>
        `https://gas.api.cx.metamask.io/networks/${chainId}/gasPrices`,
      syncUrl: 'https://gas.api.cx.metamask.io/networks/1/gasPrices',
    };
    const priceDefinition: ScannedDefinition = {
      name: 'priceSupportedNetworks',
      url: 'https://price.api.cx.metamask.io/v2/supportedNetworks',
      syncUrl: 'https://price.api.cx.metamask.io/v2/supportedNetworks',
    };
    const scanned = [gasPricesDefinition, priceDefinition];

    /** Sample code writes `@{` for `${`, which the linter reads as a typo. */
    const code = (source: string) => source.replaceAll('@{', '${');
    const firstLiteral = (source: string) =>
      extractUrlLiterals(code(source), 'spec.ts')[0];
    const matchOf = (source: string) =>
      findMatchingDefinition(firstLiteral(source), scanned)?.name;

    describe('extractUrlLiterals', () => {
      it('finds string, template and regex literals with their line', () => {
        const literals = extractUrlLiterals(
          code(
            [
              `const a = 'https://price.api.cx.metamask.io/v2/supportedNetworks';`,
              '',
              'const b = `https://gas.api.cx.metamask.io/networks/@{chainId}/gasPrices`;',
              String.raw`const c = /^https:\/\/gas\.api\.cx\.metamask\.io\/networks\/\d+/u;`,
              `const d = "https://price.api.cx.metamask.io/v2/supportedNetworks?x=1";`,
            ].join('\n'),
          ),
          'spec.ts',
        );

        expect(
          literals.map(({ kind, line }) => ({ kind, line })),
        ).toStrictEqual([
          { kind: 'string', line: 1 },
          { kind: 'template', line: 3 },
          { kind: 'regex', line: 4 },
          { kind: 'string', line: 5 },
        ]);
      });

      it('ignores text that is not a URL', () => {
        expect(
          extractUrlLiterals(
            [
              `const a = 'see https://price.api.cx.metamask.io/v2/supportedNetworks';`,
              `const b = 'price.api.cx.metamask.io';`,
              `// https://price.api.cx.metamask.io/v2/supportedNetworks`,
              String.raw`const c = /^http(s)?:\/\//i;`,
              `const d = 'http';`,
            ].join('\n'),
            'spec.ts',
          ),
        ).toStrictEqual([]);
      });

      it('reads a regex that starts at a MetaMask host, in a file with no scheme', () => {
        const literals = extractUrlLiterals(
          [
            String.raw`server.forGet(/token\.api\.cx\.metamask\.io\/tokens/u);`,
            String.raw`server.forGet(/^subscription\.(api|dev-api)\.cx\.metamask\.io\/v1/u);`,
            String.raw`server.forPost(/sentry\.io/u);`,
            String.raw`server.forGet(/\/topAssets/u);`,
          ].join('\n'),
          'mocks.ts',
        );

        expect(
          literals.map(({ kind, line }) => ({ kind, line })),
        ).toStrictEqual([
          { kind: 'regex', line: 1 },
          { kind: 'regex', line: 2 },
        ]);
      });

      it('reads JavaScript files', () => {
        expect(
          extractUrlLiterals(
            `module.exports = { url: 'https://price.api.cx.metamask.io/v2/supportedNetworks' };`,
            'mocks.js',
          ),
        ).toHaveLength(1);
      });
    });

    describe('findMatchingDefinition', () => {
      it('matches a string equal to a string matcher', () => {
        expect(
          matchOf(`'https://price.api.cx.metamask.io/v2/supportedNetworks'`),
        ).toBe('priceSupportedNetworks');
      });

      it('matches a string against a regex matcher', () => {
        expect(
          matchOf(`'https://gas.api.cx.metamask.io/networks/59144/gasPrices'`),
        ).toBe('gasPrices');
      });

      it('drops the query before matching, as mockttp does', () => {
        expect(
          matchOf(
            `'https://gas.api.cx.metamask.io/networks/1/gasPrices?includeMarketData=true'`,
          ),
        ).toBe('gasPrices');
        expect(
          matchOf(
            `'https://price.api.cx.metamask.io/v2/supportedNetworks?a=1&b=2'`,
          ),
        ).toBe('priceSupportedNetworks');
      });

      it('matches a template literal with a chain id', () => {
        expect(
          matchOf(
            'const chainId = 1; `https://gas.api.cx.metamask.io/networks/@{chainId}/gasPrices`',
          ),
        ).toBe('gasPrices');
        expect(
          matchOf(
            'const chainId = 1; `https://gas.api.cx.metamask.io/networks/@{chainId}/gasPrices?a=@{chainId}`',
          ),
        ).toBe('gasPrices');
      });

      it('matches a regex literal that tests a defined URL', () => {
        expect(
          matchOf(
            String.raw`/^https:\/\/gas\.api\.cx\.metamask\.io\/networks\/\d+\/gasPrices/u`,
          ),
        ).toBe('gasPrices');
        expect(
          matchOf(
            String.raw`/https:\/\/price\.api\.cx\.metamask\.io\/v2\/supportedNetworks/u`,
          ),
        ).toBe('priceSupportedNetworks');
      });

      it('matches a regex literal that starts at the host', () => {
        expect(
          matchOf(
            String.raw`/gas\.api\.cx\.metamask\.io\/networks\/\d+\/gasPrices/u`,
          ),
        ).toBe('gasPrices');
        expect(
          matchOf(
            String.raw`/price\.api\.cx\.metamask\.io\/v\d+\/supportedNetworks/u`,
          ),
        ).toBe('priceSupportedNetworks');
        expect(
          matchOf(String.raw`/price\.api\.cx\.metamask\.io\/v2\/spot-prices/u`),
        ).toBeUndefined();
      });

      it('does not match another path, host or version', () => {
        expect(
          matchOf(
            `'https://gas.api.cx.metamask.io/networks/1/suggestedGasFees'`,
          ),
        ).toBeUndefined();
        expect(
          matchOf(`'https://gas.api.cx.metamask.io/v1/supportedNetworks'`),
        ).toBeUndefined();
        expect(
          matchOf(`'https://price.api.cx.metamask.io/v3/supportedNetworks'`),
        ).toBeUndefined();
        expect(
          matchOf(`'https://other.example.com/networks/1/gasPrices'`),
        ).toBeUndefined();
        expect(
          matchOf(
            String.raw`/^https:\/\/price\.api\.cx\.metamask\.io\/v2\/spot-prices/u`,
          ),
        ).toBeUndefined();
      });

      it('matches the URL of one instance, from urlFor', () => {
        const instanceOnly: ScannedDefinition = {
          name: 'perChain',
          url: 'https://api.example.metamask.io/never',
          urlFor: ({ chainId }: { chainId: number }) =>
            `https://api.example.metamask.io/chains/${chainId}`,
          syncUrl: 'https://api.example.metamask.io/sync',
        };

        expect(
          findMatchingDefinition(
            firstLiteral(`'https://api.example.metamask.io/chains/1'`),
            [instanceOnly],
          )?.name,
        ).toBe('perChain');
        expect(
          findMatchingDefinition(
            firstLiteral(`'https://api.example.metamask.io/chains/2'`),
            [instanceOnly],
          ),
        ).toBeUndefined();
      });

      it('does not match a longer path', () => {
        expect(
          matchOf(
            `'https://price.api.cx.metamask.io/v2/supportedNetworks/extra'`,
          ),
        ).toBeUndefined();
      });
    });

    describe('endpointKey', () => {
      it('drops the query and names each placeholder', () => {
        expect(
          endpointKey(
            firstLiteral(
              'const a = 1; `https://nft.api.cx.metamask.io/users/@{a}/tokens?chainIds=1`',
            ),
          ),
        ).toBe('https://nft.api.cx.metamask.io/users/*/tokens');
      });

      it('reads the source of a regex without its anchors and escapes', () => {
        expect(
          endpointKey(
            firstLiteral(
              String.raw`/^https:\/\/accounts\.api\.cx\.metamask\.io\/v1\/networks\/\d+\/transactions$/u`,
            ),
          ),
        ).toBe(
          String.raw`https://accounts.api.cx.metamask.io/v1/networks/\d+/transactions`,
        );
      });

      it('puts the scheme in front of a regex that starts at the host', () => {
        expect(
          endpointKey(
            firstLiteral(String.raw`/^token\.api\.cx\.metamask\.io\/tokens$/u`),
          ),
        ).toBe('https://token.api.cx.metamask.io/tokens');
      });

      it('has no endpoint for an origin', () => {
        expect(
          endpointKey(firstLiteral(`'https://price.api.cx.metamask.io'`)),
        ).toBeUndefined();
        expect(
          endpointKey(firstLiteral(`'https://price.api.cx.metamask.io/'`)),
        ).toBeUndefined();
      });
    });

    describe('hostOf and isApiHost', () => {
      it('reads the host of a string, template and regex', () => {
        expect(hostOf(firstLiteral(`'https://nft.api.cx.metamask.io/a'`))).toBe(
          'nft.api.cx.metamask.io',
        );
        expect(
          hostOf(
            firstLiteral('const a = 1; `https://@{a}.api.cx.metamask.io/a`'),
          ),
        ).toBeUndefined();
        expect(
          hostOf(
            firstLiteral(
              String.raw`/^https:\/\/nft\.api\.cx\.metamask\.io\/a/u`,
            ),
          ),
        ).toBe('nft.api.cx.metamask.io');
        expect(
          hostOf(firstLiteral(String.raw`/nft\.api\.cx\.metamask\.io\/a/u`)),
        ).toBe('nft.api.cx.metamask.io');
      });

      it('reads a host written with a group as its first alternative', () => {
        expect(
          hostOf(
            firstLiteral(
              String.raw`/subscription\.(api|dev-api)\.cx\.metamask\.io\/v1/u`,
            ),
          ),
        ).toBe('subscription.api.cx.metamask.io');
        expect(
          hostOf(
            firstLiteral(
              String.raw`/^https:\/\/user-storage\.(?:dev-api|api)\.cx\.metamask\.io\/a/u`,
            ),
          ),
        ).toBe('user-storage.dev-api.cx.metamask.io');
        expect(
          hostOf(
            firstLiteral(
              String.raw`/intents\.(uat-)?api\.cx\.metamask\.io\/relay/u`,
            ),
          ),
        ).toBe('intents.api.cx.metamask.io');
        expect(
          hostOf(
            firstLiteral(String.raw`/tx-sentinel.*\.api\.cx\.metamask\.io/u`),
          ),
        ).toBeUndefined();
      });

      it('accepts MetaMask API hosts and the hosts of the definitions', () => {
        const withChainList: ScannedDefinition[] = [
          {
            name: 'chainidChains',
            url: 'https://chainid.network/chains.json',
            syncUrl: 'https://chainid.network/chains.json',
          },
        ];

        expect(isApiHost('nft.api.cx.metamask.io', [])).toBe(true);
        expect(isApiHost('auth-service.dev-api.cx.metamask.io', [])).toBe(true);
        expect(isApiHost('rewards.uat-api.cx.metamask.io', [])).toBe(true);
        expect(isApiHost('chainid.network', withChainList)).toBe(true);
        expect(isApiHost('chainid.network', [])).toBe(false);
        expect(isApiHost('static.cx.metamask.io', [])).toBe(false);
        expect(isApiHost('example.com', withChainList)).toBe(false);
      });
    });

    describe('scan', () => {
      it('reports a defined URL in layer 1 and an undefined API URL in layer 2', () => {
        const result = scan({
          'test/e2e/tests/a.spec.ts': code(
            [
              'const chainId = 1;',
              'mock(`https://gas.api.cx.metamask.io/networks/@{chainId}/gasPrices`);',
              `mock('https://nft.api.cx.metamask.io/collections?limit=1');`,
              `mock('https://example.com/something');`,
            ].join('\n'),
          ),
        });

        expect(
          result.defined.map(({ literal, definition }) => [
            `${literal.file}:${literal.line}`,
            definition?.name,
          ]),
        ).toStrictEqual([['test/e2e/tests/a.spec.ts:2', 'gasPrices']]);
        expect(
          result.undefinedEndpoints.map(({ literal, endpoint }) => [
            `${literal.file}:${literal.line}`,
            endpoint,
          ]),
        ).toStrictEqual([
          [
            'test/e2e/tests/a.spec.ts:3',
            'https://nft.api.cx.metamask.io/collections',
          ],
        ]);
      });
    });
  });
});
