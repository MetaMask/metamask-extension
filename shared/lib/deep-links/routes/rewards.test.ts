import { NavigationOrigin, parse } from '../parse';
import { rewards } from './rewards';

async function parseRewards(query: string) {
  const parsed = await parse(
    new URL(`https://link.metamask.io/rewards?${query}`),
    { navigationOrigin: NavigationOrigin.INTERNAL },
  );
  if (
    !parsed ||
    !('path' in parsed.destination) ||
    !('query' in parsed.destination)
  ) {
    throw new Error('Expected rewards destination');
  }
  return parsed.destination;
}

describe('rewards deep link route', () => {
  it('has the correct pathname', () => {
    expect(rewards.pathname).toBe('/rewards');
  });

  it('returns the correct title key', () => {
    expect(rewards.getTitle(new URLSearchParams())).toBe(
      'deepLink_theRewardsPage',
    );
  });

  it('returns the /rewards route and preserves query parameters', () => {
    const params = new URLSearchParams(
      'sig_params=utm_source&sig=signature&utm_source=twitter&_hsenc=value&attributionId=attr',
    );

    const destination = rewards.handler(params);

    expect(destination).toHaveProperty('path');
    expect((destination as { path: string }).path).toBe('/rewards');
    expect((destination as { query: URLSearchParams }).query).toBe(params);
    expect((destination as { query: URLSearchParams }).query.toString()).toBe(
      'sig_params=utm_source&sig=signature&utm_source=twitter&_hsenc=value&attributionId=attr',
    );
  });

  it('keeps a normalized unsigned referral when sig_params omits ref', async () => {
    const destination = await parseRewards(
      'ref=data-nerd&sig=signature&sig_params=utm_source&utm_source=twitter',
    );

    expect(destination.path).toBe('/rewards');
    expect(destination.query.get('utm_source')).toBe('twitter');
    expect(destination.query.getAll('ref')).toStrictEqual(['DATANERD']);
  });

  it('keeps a signed referral without duplicating it', async () => {
    const destination = await parseRewards(
      'ref=PEDRO&sig=signature&sig_params=ref%2Cutm_source&utm_source=twitter',
    );

    expect(destination.path).toBe('/rewards');
    expect(destination.query.get('utm_source')).toBe('twitter');
    expect(destination.query.getAll('ref')).toStrictEqual(['PEDRO']);
  });
});
