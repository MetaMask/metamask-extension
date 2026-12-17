import { NavigationOrigin, parse } from '../parse';
import { predict } from './predict';
import { HomeQueryParams } from './home';
import { DEFAULT_ROUTE } from './route';

async function parsePredict(query: string) {
  const parsed = await parse(
    new URL(`https://link.metamask.io/predict?${query}`),
    { navigationOrigin: NavigationOrigin.INTERNAL },
  );
  if (
    !parsed ||
    !('path' in parsed.destination) ||
    !('query' in parsed.destination)
  ) {
    throw new Error('Expected predict destination');
  }
  return parsed.destination;
}

describe('predict deep link route', () => {
  it('opens the default route with QR modal params and includes query parameters in the encoded deeplink', () => {
    const params = new URLSearchParams('marketId=30615');

    const destination = predict.handler(params);

    expect(destination).toHaveProperty('path');
    expect((destination as { path: string }).path).toBe(DEFAULT_ROUTE);
    expect(
      (destination as { query: URLSearchParams }).query.get(
        HomeQueryParams.PredictDeeplinkUrl,
      ),
    ).toBe('https://link.metamask.io/predict?marketId=30615');
  });

  it('keeps a normalized unsigned referral in the encoded deeplink when sig_params omits ref', async () => {
    const destination = await parsePredict(
      'ref=data-nerd&sig=signature&sig_params=marketId&marketId=30615',
    );
    const deeplinkUrl = new URL(
      destination.query.get(HomeQueryParams.PredictDeeplinkUrl) ?? '',
    );

    expect(destination.path).toBe(DEFAULT_ROUTE);
    expect(deeplinkUrl.toString()).toBe(
      'https://link.metamask.io/predict?marketId=30615&ref=DATANERD',
    );
  });

  it('keeps a signed referral in the encoded deeplink without duplicating it', async () => {
    const destination = await parsePredict(
      'ref=PEDRO&sig=signature&sig_params=marketId%2Cref&marketId=30615',
    );
    const deeplinkUrl = new URL(
      destination.query.get(HomeQueryParams.PredictDeeplinkUrl) ?? '',
    );

    expect(destination.path).toBe(DEFAULT_ROUTE);
    expect(deeplinkUrl.toString()).toBe(
      'https://link.metamask.io/predict?marketId=30615&ref=PEDRO',
    );
  });
});
