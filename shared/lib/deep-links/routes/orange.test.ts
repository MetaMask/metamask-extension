import { HomeQueryParams } from './home';
import { orange } from './orange';
import { DEFAULT_ROUTE } from './route';

describe('orange deep link route', () => {
  it('returns the Orange page title key', () => {
    expect(orange.getTitle(new URLSearchParams())).toBe(
      'deepLink_theOrangePage',
    );
  });

  it('opens the default route with QR modal params for the Orange deeplink', () => {
    const destination = orange.handler(new URLSearchParams());

    expect(destination).toHaveProperty('path', DEFAULT_ROUTE);
    expect(
      (destination as { query: URLSearchParams }).query.get(
        HomeQueryParams.OrangeDeeplinkUrl,
      ),
    ).toBe('https://link.metamask.io/orange');
  });

  it('includes query parameters in the QR deeplink', () => {
    const params = new URLSearchParams('utm_source=twitter');

    const destination = orange.handler(params);

    expect(
      (destination as { query: URLSearchParams }).query.get(
        HomeQueryParams.OrangeDeeplinkUrl,
      ),
    ).toBe('https://link.metamask.io/orange?utm_source=twitter');
  });
});
