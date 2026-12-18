import fc from 'fast-check';
import type browser from 'webextension-polyfill';
import type MetaMaskController from '../../app/scripts/metamask-controller';
import { DeepLinkRouter } from '../../app/scripts/lib/deep-links/deep-link-router';
import ExtensionPlatform from '../../app/scripts/platforms/extension';
import { DEEP_LINK_HOSTS } from '../../shared/lib/deep-links/common';
import { parse } from '../../shared/lib/deep-links/parse';
import { routes } from '../../shared/lib/deep-links/routes';
import { DEEP_LINK_ROUTE } from '../../shared/lib/deep-links/routes/route';
import { DeferredDeepLinkRouteType } from '../../shared/lib/deep-links/types';
import { getDeferredDeepLinkRoute } from '../../shared/lib/deep-links/utils';
import {
  INVALID,
  MISSING,
  VALID,
  verify,
  type SignatureStatus,
} from '../../shared/lib/deep-links/verify';
import { searchTokens } from '../../shared/lib/token-search/token-search-api';

// The Jest types for these are overridden by the Mocha types.
const it = globalThis.it as unknown as jest.It;
const describe = globalThis.describe as unknown as jest.Describe;

const NUM_RUNS = 200;

const TRUSTED_ORIGINS = ['https://metamask.io', 'https://app.metamask.io'];

type Outcome = 'destination' | 'interstitial' | 'error' | 'none';

type NavigationRequest = browser.WebRequest.OnBeforeRequestDetailsType;

type Wallet = {
  skipDeepLinkInterstitial: boolean;
  completedOnboarding: boolean | undefined;
};

type Link = { host: string; pathname: string; query: URLSearchParams };

const mockTabsUpdate = jest.fn();
const mockAddListener = jest.fn();

jest.mock('webextension-polyfill', () => ({
  tabs: {
    update: (...args: unknown[]) => mockTabsUpdate(...args),
    TAB_ID_NONE: -1,
  },
  runtime: { getURL: (path: string) => `ext://extension-id/${path}` },
  webRequest: {
    onBeforeRequest: {
      addListener: (...args: unknown[]) => mockAddListener(...args),
      removeListener: jest.fn(),
    },
  },
}));

jest.mock('../../shared/lib/mv3.utils', () => ({ isManifestV3: true }));

// The signature check is out of scope for this rule, so each run picks the
// status that the router and the deferred-link path receive.
jest.mock('../../shared/lib/deep-links/verify', () => ({
  ...jest.requireActual('../../shared/lib/deep-links/verify'),
  verify: jest.fn(),
}));

jest.mock('../../shared/lib/token-search/token-search-api', () => ({
  ...jest.requireActual('../../shared/lib/token-search/token-search-api'),
  searchTokens: jest.fn(),
}));

const verifyMock = verify as jest.MockedFunction<typeof verify>;
const searchTokensMock = searchTokens as jest.MockedFunction<
  typeof searchTokens
>;

const routePaths = [...routes.keys()];

/**
 * Classifies where the tab was sent: the interstitial, the 404 or share page
 * (neither opens a destination), or anything else, which is a destination.
 *
 * @param url - The URL the router passed to `browser.tabs.update`.
 */
const classify = (url: string): Outcome => {
  const [route, query = ''] = new URL(url).hash.slice(1).split('?');
  if (route !== DEEP_LINK_ROUTE.replace(/^\//u, '')) {
    return 'destination';
  }
  const params = new URLSearchParams(query);
  return params.has('errorCode') || params.has('mobileShare')
    ? 'error'
    : 'interstitial';
};

const assetIds = fc.oneof(
  fc
    .tuple(
      fc.integer({ min: 1, max: 1_000_000 }),
      fc.stringMatching(/^[0-9a-f]{40}$/u),
    )
    .map(([chain, address]) => `eip155:${chain}/erc20:0x${address}`),
  fc
    .tuple(fc.integer({ min: 1, max: 1_000_000 }), fc.nat(1000))
    .map(([chain, coin]) => `eip155:${chain}/slip44:${coin}`),
  fc.string(),
);

const queryKeys = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.constantFrom(
      'assetId',
      'symbol',
      'screen',
      'tab',
      'from',
      'to',
      'amount',
      'setting',
      'section',
      'q',
      'ref',
      'isDeeplink',
      'openNetworkSelector',
      'showShieldEntryModal',
      'sig_params',
    ),
  },
  { weight: 1, arbitrary: fc.string() },
);

const queryValues = fc.oneof(
  { weight: 3, arbitrary: assetIds },
  {
    weight: 3,
    arbitrary: fc.constantFrom(
      'true',
      'false',
      '1',
      '0',
      'search',
      'markets',
      'home',
      'positions',
      'metametrics',
      'BTC',
      'ETH',
    ),
  },
  { weight: 2, arbitrary: fc.string() },
);

const queries = fc
  .array(fc.tuple(queryKeys, queryValues), { maxLength: 5 })
  .map((entries) => new URLSearchParams(entries));

const untrustedOrigins = fc.oneof(
  fc.constant(undefined),
  fc.constantFrom(
    'https://evil.metamask.io',
    'https://www.metamask.io',
    'https://metamask.io.evil.test',
    'https://app.metamask.io.evil.test',
    'http://metamask.io',
    'http://app.metamask.io',
    'https://metamask.io:8443',
    'https://link.metamask.io',
    'https://metamask.com',
    'null',
    'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
  ),
  fc.domain().map((domain) => `https://${domain}.metamask.io`),
  fc
    .webUrl({ validSchemes: ['https', 'http'] })
    .map((url) => new URL(url).origin)
    .filter((origin) => !TRUSTED_ORIGINS.includes(origin)),
);

const trustedOrigins = fc.constantFrom(...TRUSTED_ORIGINS);

const unsignedStatuses = fc.constantFrom<SignatureStatus>(MISSING, INVALID);

const wallets: fc.Arbitrary<Wallet> = fc.record({
  skipDeepLinkInterstitial: fc.boolean(),
  completedOnboarding: fc.constantFrom<boolean | undefined>(
    true,
    false,
    undefined,
  ),
});

const links = (pathname: string): fc.Arbitrary<Link> =>
  fc.record({
    host: fc.constantFrom(...DEEP_LINK_HOSTS),
    // The registry matches the lower-cased pathname.
    pathname: fc.constantFrom(pathname, pathname.toUpperCase()),
    query: queries,
  });

const buildDeepLinkUrl = (
  { host, pathname, query }: Link,
  status: SignatureStatus,
) => {
  const params = new URLSearchParams(query);
  if (status !== MISSING) {
    params.set('sig', 'AAAA');
  }
  return new URL(`https://${host}${pathname}?${params.toString()}`);
};

describe('an unsigned or invalidly signed deep link', () => {
  let navigate: (request: NavigationRequest) => unknown;
  let router: DeepLinkRouter;
  let wallet: Wallet;
  const fetchStub = jest.fn(() => {
    throw new Error('The interstitial decision made a network call');
  });
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    wallet = { skipDeepLinkInterstitial: false, completedOnboarding: true };
    mockTabsUpdate.mockReset();
    mockAddListener.mockReset();
    mockAddListener.mockImplementation((listener) => {
      navigate = listener;
    });
    fetchStub.mockClear();
    globalThis.fetch = fetchStub as unknown as typeof fetch;
    searchTokensMock.mockReset();
    searchTokensMock.mockImplementation(() => {
      throw new Error('The interstitial decision called the Token API');
    });
    router = new DeepLinkRouter({
      getExtensionURL: new ExtensionPlatform().getExtensionURL,
      getState: (() => ({
        preferences: {
          skipDeepLinkInterstitial: wallet.skipDeepLinkInterstitial,
        },
        completedOnboarding: wallet.completedOnboarding,
      })) as unknown as MetaMaskController['getState'],
    });
    router.install();
  });

  afterEach(() => {
    router.uninstall();
    globalThis.fetch = originalFetch;
  });

  const intercept = async (
    url: URL,
    status: SignatureStatus,
    requestOrigin: string | undefined,
  ): Promise<Outcome> => {
    verifyMock.mockResolvedValue(status);
    mockTabsUpdate.mockClear();
    await navigate({
      tabId: 1,
      url: url.href,
      initiator: requestOrigin,
    } as NavigationRequest);
    // Every update counts: a link that opens the interstitial and then its
    // destination has still opened the destination.
    const outcomes: Outcome[] = mockTabsUpdate.mock.calls.map(
      ([, { url: updatedUrl }]) => classify(updatedUrl),
    );
    return outcomes.includes('destination')
      ? 'destination'
      : (outcomes[0] ?? 'none');
  };

  const defer = async (url: URL, status: SignatureStatus) => {
    verifyMock.mockResolvedValue(status);
    return getDeferredDeepLinkRoute({
      originalUrl: url.href,
      createdAt: Date.now(),
    });
  };

  const expectNoNetworkCall = () => {
    expect(fetchStub).not.toHaveBeenCalled();
    expect(searchTokensMock).not.toHaveBeenCalled();
  };

  it('has routes to check', () => {
    expect(routePaths).toContain('/asset');
    expect(routePaths.length).toBeGreaterThan(1);
  });

  // A link whose route handler rejects its query goes to the 404 page, not to
  // its destination, so the expected outcome depends on `parse`.
  it.each(routePaths)(
    'redirects an intercepted link to %s to the interstitial, whatever the wallet state',
    async (pathname) => {
      let accepted = 0;
      await fc.assert(
        fc.asyncProperty(
          links(pathname),
          unsignedStatuses,
          untrustedOrigins,
          wallets,
          async (link, status, origin, state) => {
            wallet = state;
            const url = buildDeepLinkUrl(link, status);
            const isRouteAccepted = Boolean(await parse(url));
            accepted += Number(isRouteAccepted);

            expect(await intercept(url, status, origin)).toBe(
              isRouteAccepted ? 'interstitial' : 'error',
            );
          },
        ),
        { numRuns: NUM_RUNS },
      );
      // A generator that no handler accepts would check nothing.
      expect(accepted).toBeGreaterThan(0);
      expectNoNetworkCall();
    },
  );

  it.each(routePaths)(
    'resolves a deferred link to %s to the interstitial',
    async (pathname) => {
      let accepted = 0;
      await fc.assert(
        fc.asyncProperty(
          links(pathname),
          unsignedStatuses,
          async (link, status) => {
            const url = buildDeepLinkUrl(link, status);
            const isRouteAccepted = Boolean(await parse(url));
            accepted += Number(isRouteAccepted);

            expect(await defer(url, status)).toStrictEqual(
              isRouteAccepted
                ? {
                    type: DeferredDeepLinkRouteType.Interstitial,
                    urlPathAndQuery: url.pathname + url.search,
                    signature: status,
                  }
                : null,
            );
          },
        ),
        { numRuns: NUM_RUNS },
      );
      expect(accepted).toBeGreaterThan(0);
      expectNoNetworkCall();
    },
  );

  it.each(routePaths)(
    'still reaches %s from the two trusted origins',
    async (pathname) => {
      await fc.assert(
        fc.asyncProperty(
          links(pathname),
          unsignedStatuses,
          trustedOrigins,
          wallets,
          async (link, status, origin, state) => {
            wallet = state;
            const url = buildDeepLinkUrl(link, status);

            expect(await intercept(url, status, origin)).toBe(
              (await parse(url)) ? 'destination' : 'error',
            );
          },
        ),
        { numRuns: NUM_RUNS },
      );
    },
  );

  it.each(routePaths)(
    'still reaches %s when the signature is valid and the skip preference is on',
    async (pathname) => {
      await fc.assert(
        fc.asyncProperty(
          links(pathname),
          untrustedOrigins,
          fc.constantFrom<boolean | undefined>(true, false, undefined),
          async (link, origin, completedOnboarding) => {
            wallet = { skipDeepLinkInterstitial: true, completedOnboarding };
            const url = buildDeepLinkUrl(link, VALID);

            expect(await intercept(url, VALID, origin)).toBe(
              (await parse(url)) ? 'destination' : 'error',
            );
          },
        ),
        { numRuns: NUM_RUNS },
      );
    },
  );

  describe.each(['intercepted', 'deferred'] as const)(
    'when %s and the Token API classifies its asset as known-safe',
    (flow) => {
      it('still goes to the interstitial', async () => {
        let parsed = 0;
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom(...DEEP_LINK_HOSTS),
            assetIds,
            unsignedStatuses,
            untrustedOrigins,
            async (host, assetId, status, origin) => {
              searchTokensMock.mockImplementation((async () => ({
                data: [{ assetId, securityData: { resultType: 'Benign' } }],
              })) as unknown as typeof searchTokens);
              const url = buildDeepLinkUrl(
                {
                  host,
                  pathname: '/asset',
                  query: new URLSearchParams({ assetId }),
                },
                status,
              );
              if (!(await parse(url))) {
                return;
              }
              parsed += 1;

              if (flow === 'intercepted') {
                expect(await intercept(url, status, origin)).toBe(
                  'interstitial',
                );
              } else {
                expect((await defer(url, status))?.type).toBe(
                  DeferredDeepLinkRouteType.Interstitial,
                );
              }
            },
          ),
          { numRuns: NUM_RUNS },
        );
        // A generator no handler accepts would check nothing.
        expect(parsed).toBeGreaterThan(0);
      });
    },
  );
});
