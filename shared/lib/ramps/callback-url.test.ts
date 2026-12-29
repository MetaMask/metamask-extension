import * as rampsController from '@metamask/ramps-controller';
import { getRampsEnvironment } from './environment';
import {
  getRampCallbackBaseUrl,
  getRampCallbackBaseUrls,
} from './callback-url';

jest.mock('./environment', () => ({
  getRampsEnvironment: jest.fn(),
}));

jest.mock('@metamask/ramps-controller', () => {
  const actual = jest.requireActual('@metamask/ramps-controller');

  return {
    ...actual,
    // Delegate to core by default; individual tests override the return value.
    getDefaultRedirectCallbackUrl: jest.fn(
      actual.getDefaultRedirectCallbackUrl,
    ),
  };
});

const mockGetRampsEnvironment = jest.mocked(getRampsEnvironment);

const PRODUCTION_IO_CALLBACK =
  'https://on-ramp-content.api.cx.metamask.io/regions/fake-callback';
const PRODUCTION_COM_CALLBACK =
  'https://on-ramp-content.api.cx.metamask.com/regions/fake-callback';
const STAGING_IO_CALLBACK =
  'https://on-ramp-content.uat-api.cx.metamask.io/regions/fake-callback';
const STAGING_COM_CALLBACK =
  'https://on-ramp-content.uat-api.cx.metamask.com/regions/fake-callback';
const DEVELOPMENT_IO_CALLBACK =
  'https://on-ramp.dev-api.cx.metamask.io/regions/fake-callback';
const DEVELOPMENT_COM_CALLBACK =
  'https://on-ramp.dev-api.cx.metamask.com/regions/fake-callback';

describe('getRampCallbackBaseUrl', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the core callback base for the resolved environment', () => {
    mockGetRampsEnvironment.mockReturnValue(
      rampsController.RampsEnvironment.Production,
    );

    expect(getRampCallbackBaseUrl()).toBe(
      rampsController.getDefaultRedirectCallbackUrl(
        rampsController.RampsEnvironment.Production,
      ),
    );
  });
});

describe('getRampCallbackBaseUrls', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns both domains for a production callback', () => {
    mockGetRampsEnvironment.mockReturnValue(
      rampsController.RampsEnvironment.Production,
    );

    const urls = getRampCallbackBaseUrls();

    expect(urls).toHaveLength(2);
    expect(urls).toStrictEqual(
      expect.arrayContaining([PRODUCTION_IO_CALLBACK, PRODUCTION_COM_CALLBACK]),
    );
    // Core's base stays first so callers that hand out a callback URL keep
    // using the same domain core selects.
    expect(urls[0]).toBe(
      rampsController.getDefaultRedirectCallbackUrl(
        rampsController.RampsEnvironment.Production,
      ),
    );
  });

  it('returns both domains for a staging callback', () => {
    mockGetRampsEnvironment.mockReturnValue(
      rampsController.RampsEnvironment.Staging,
    );

    const urls = getRampCallbackBaseUrls();

    expect(urls).toHaveLength(2);
    expect(urls).toStrictEqual(
      expect.arrayContaining([STAGING_IO_CALLBACK, STAGING_COM_CALLBACK]),
    );
    expect(urls[0]).toBe(
      rampsController.getDefaultRedirectCallbackUrl(
        rampsController.RampsEnvironment.Staging,
      ),
    );
  });

  it('returns both domains for a development callback', () => {
    mockGetRampsEnvironment.mockReturnValue(
      rampsController.RampsEnvironment.Development,
    );

    const urls = getRampCallbackBaseUrls();

    expect(urls).toHaveLength(2);
    expect(urls).toStrictEqual(
      expect.arrayContaining([
        DEVELOPMENT_IO_CALLBACK,
        DEVELOPMENT_COM_CALLBACK,
      ]),
    );
    expect(urls[0]).toBe(
      rampsController.getDefaultRedirectCallbackUrl(
        rampsController.RampsEnvironment.Development,
      ),
    );
  });

  it('returns both domains when core already resolves a .com callback', () => {
    jest
      .mocked(rampsController.getDefaultRedirectCallbackUrl)
      .mockReturnValueOnce(PRODUCTION_COM_CALLBACK);
    mockGetRampsEnvironment.mockReturnValue(
      rampsController.RampsEnvironment.Production,
    );

    expect(getRampCallbackBaseUrls()).toStrictEqual([
      PRODUCTION_COM_CALLBACK,
      PRODUCTION_IO_CALLBACK,
    ]);
  });

  it('does not invent a twin for a local callback', () => {
    mockGetRampsEnvironment.mockReturnValue(
      rampsController.RampsEnvironment.Local,
    );

    expect(getRampCallbackBaseUrls()).toStrictEqual([
      'http://localhost:3000/regions/fake-callback',
    ]);
  });
});
