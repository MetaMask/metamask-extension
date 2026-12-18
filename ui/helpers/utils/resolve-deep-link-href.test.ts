import { it as jestIt } from '@jest/globals';
import {
  isInternalRouteHref,
  resolveTrustedDeepLinkHref,
} from './resolve-deep-link-href';

describe('isInternalRouteHref', () => {
  jestIt.each([
    '/',
    '/settings/privacy#basic-functionality',
    '/swaps?url=https://example.com//path',
    '/asset#//section',
  ])('accepts the route path %s', (href) => {
    expect(isInternalRouteHref(href)).toBe(true);
  });

  jestIt.each([
    'https://metamask.io',
    '//example.com',
    'settings',
    '/settings//privacy',
  ])('refuses %s', (href) => {
    expect(isInternalRouteHref(href)).toBe(false);
  });

  it('refuses a path with a long run of slashes, which stalls React Router matching', () => {
    expect(isInternalRouteHref(`/x${'/'.repeat(40_000)}y`)).toBe(false);
  });
});

describe('resolveTrustedDeepLinkHref', () => {
  it('carries only the validated unsigned referral to a QR route', async () => {
    await expect(
      resolveTrustedDeepLinkHref(
        'https://link.metamask.io/rewards?sig_params=&ref=abc123&extra=ignored',
      ),
    ).resolves.toBe('/rewards?ref=ABC123');
  });

  jestIt.each(['link.metamask.io', 'link.metamask.com'])(
    'resolves a supported deep link from %s',
    async (host) => {
      await expect(
        resolveTrustedDeepLinkHref(
          `https://${host}/home?openNetworkSelector=true`,
        ),
      ).resolves.toBe('/?openNetworkSelector=true');
    },
  );

  jestIt.each(['invalid.link.metamask.io', 'invalid.link.metamask.com'])(
    'leaves a supported deep link from subdomain %s unchanged',
    async (host) => {
      const href = `https://${host}/home?openNetworkSelector=true`;
      await expect(resolveTrustedDeepLinkHref(href)).resolves.toBe(href);
    },
  );

  it('leaves a lookalike hostname unchanged', async () => {
    const href =
      'https://link.metamask.com.evil.com/home?openNetworkSelector=true';

    await expect(resolveTrustedDeepLinkHref(href)).resolves.toBe(href);
  });
});
