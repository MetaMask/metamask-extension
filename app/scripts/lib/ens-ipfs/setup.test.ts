import browser from 'webextension-polyfill';
import {
  getBasicFunctionalityToken,
  type BasicFunctionalityToken,
} from '../../../../shared/lib/basic-functionality-token';
import setupEnsIpfsResolver from './setup';
import resolveEnsToIpfsContentId, { type EthProvider } from './resolver';

const mockFetchWithTimeout = jest.fn();

jest.mock('../../../../shared/lib/fetch-with-timeout', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: () => (url: string, options: RequestInit) =>
    mockFetchWithTimeout(url, options),
}));

jest.mock('./resolver', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('webextension-polyfill', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: {
    webRequest: {
      onErrorOccurred: { addListener: jest.fn(), removeListener: jest.fn() },
    },
    tabs: { update: jest.fn().mockResolvedValue(undefined) },
  },
}));

const token = getBasicFunctionalityToken({
  useExternalServices: true,
}) as BasicFunctionalityToken;

const GATEWAY = 'dweb.link';
const TAB_ID = 7;
const ENS_SITE_URL = 'https://app.ens.domains/name/example.eth';

async function startRequest({
  readBasicFunctionalityToken,
  useAddressBarEnsResolution = true,
}: {
  readBasicFunctionalityToken: () => BasicFunctionalityToken | undefined;
  useAddressBarEnsResolution?: boolean;
}) {
  setupEnsIpfsResolver({
    provider: {} as EthProvider,
    getCurrentChainId: () => '0x1',
    getIpfsGateway: () => GATEWAY,
    getUseAddressBarEnsResolution: () => useAddressBarEnsResolution,
    readBasicFunctionalityToken,
  });
  const listener = jest.mocked(browser.webRequest.onErrorOccurred.addListener)
    .mock.calls[0][0] as (details: {
    tabId: number;
    url: string;
  }) => Promise<void>;
  await listener({ tabId: TAB_ID, url: 'https://example.eth/path' });
  // The listener does not await the resolution it starts.
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('setupEnsIpfsResolver', () => {
  const originalInTest = process.env.IN_TEST;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.IN_TEST;
    jest
      .mocked(resolveEnsToIpfsContentId)
      .mockResolvedValue({ type: 'ipfs-ns', hash: 'bafyhash' });
    mockFetchWithTimeout.mockResolvedValue({ status: 200 });
  });

  afterAll(() => {
    process.env.IN_TEST = originalInTest;
  });

  it('checks the IPFS gateway and redirects to it when Basic Functionality is on', async () => {
    await startRequest({ readBasicFunctionalityToken: () => token });

    expect(mockFetchWithTimeout).toHaveBeenCalledWith(
      `https://bafyhash.ipfs.${GATEWAY}/path`,
      { method: 'HEAD' },
    );
    expect(browser.tabs.update).toHaveBeenLastCalledWith(TAB_ID, {
      url: `https://bafyhash.ipfs.${GATEWAY}/path`,
    });
  });

  it('sends no HEAD request and does not redirect when Basic Functionality is off', async () => {
    await startRequest({ readBasicFunctionalityToken: () => undefined });

    expect(mockFetchWithTimeout).not.toHaveBeenCalled();
    expect(browser.tabs.update).not.toHaveBeenCalled();
  });

  it('reads the token again for each request', async () => {
    const readBasicFunctionalityToken = jest
      .fn<BasicFunctionalityToken | undefined, []>()
      .mockReturnValueOnce(token)
      .mockReturnValueOnce(undefined);
    await startRequest({ readBasicFunctionalityToken });
    const listener = jest.mocked(browser.webRequest.onErrorOccurred.addListener)
      .mock.calls[0][0] as (details: {
      tabId: number;
      url: string;
    }) => Promise<void>;
    mockFetchWithTimeout.mockClear();

    await listener({ tabId: TAB_ID, url: 'https://example.eth/path' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(readBasicFunctionalityToken).toHaveBeenCalledTimes(2);
    expect(mockFetchWithTimeout).not.toHaveBeenCalled();
  });

  it('still falls back to the ENS site URL when the gateway lacks the content', async () => {
    mockFetchWithTimeout.mockResolvedValue({ status: 404 });

    await startRequest({ readBasicFunctionalityToken: () => token });

    expect(browser.tabs.update).toHaveBeenLastCalledWith(TAB_ID, {
      url: ENS_SITE_URL,
    });
  });
});
