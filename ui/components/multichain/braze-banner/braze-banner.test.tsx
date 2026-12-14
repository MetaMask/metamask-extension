import { it } from '@jest/globals';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { BrazeBanner as BrazeBannerData } from '../../../../shared/lib/braze';
import { captureException } from '../../../../shared/lib/sentry';
import { BrazeBanner } from './braze-banner';

const mockUseNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockUseNavigate,
}));

const mockCall = jest.fn();
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
const mockMessenger = {
  call: mockCall,
  subscribe: mockSubscribe,
  unsubscribe: mockUnsubscribe,
};
jest.mock('../../../hooks/useMessenger', () => ({
  useMessenger: () => mockMessenger,
}));

jest.mock('../../../contexts/route-messenger', () => ({
  RouteMessengerProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

jest.mock('../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string) => key,
}));

jest.mock('../../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
  sentryLogger: {
    extend: jest.fn(() => jest.fn()),
  },
}));

const PLACEMENT_ID = 'extension-wallet-home';

const banner: BrazeBannerData = {
  id: 'banner-1',
  placementId: PLACEMENT_ID,
  isControl: false,
  title: 'Welcome',
  body: 'Explore your wallet',
  imageUrl: null,
  ctaLabel: null,
  deeplink: 'https://link.metamask.io/swap',
};

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

const renderBanner = async (result: BrazeBannerData | null) => {
  mockCall.mockImplementation(async (action: string) =>
    action === 'BrazeService:getBanner' ? result : undefined,
  );
  const rendered = render(<BrazeBanner />);
  await act(flushPromises);
  return rendered;
};

describe('BrazeBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.platform = {
      openTab: jest.fn(),
    } as unknown as typeof global.platform;
  });

  it('requests the home banner once', async () => {
    await renderBanner(null);

    expect(
      mockCall.mock.calls.filter(
        ([action]) => action === 'BrazeService:getBanner',
      ),
    ).toStrictEqual([['BrazeService:getBanner', PLACEMENT_ID]]);
  });

  it('renders nothing without a banner', async () => {
    await renderBanner(null);

    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();
    expect(mockCall).not.toHaveBeenCalledWith(
      'BrazeService:logBannerImpression',
      expect.anything(),
      expect.anything(),
    );
  });

  it('renders the banner and logs its impression', async () => {
    await renderBanner(banner);

    expect(screen.getByText('Explore your wallet')).toBeInTheDocument();
    expect(mockCall).toHaveBeenCalledWith(
      'BrazeService:logBannerImpression',
      PLACEMENT_ID,
      'banner-1',
    );
  });

  it('logs the impression of a control banner without rendering it', async () => {
    await renderBanner({ ...banner, isControl: true, body: null, title: null });

    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();
    expect(mockCall).toHaveBeenCalledWith(
      'BrazeService:logBannerImpression',
      PLACEMENT_ID,
      'banner-1',
    );
  });

  it.each([
    {
      name: 'resolves internal deep links in place',
      deeplink: 'https://link.metamask.io/home',
      expected: { navigate: '/' },
    },
    {
      name: 'opens external https links in a new tab',
      deeplink: 'https://example.com/promo',
      expected: { openTab: 'https://example.com/promo' },
    },
  ])('logs the click and $name', async ({ deeplink, expected }) => {
    await renderBanner({ ...banner, deeplink });

    fireEvent.click(screen.getByTestId('braze-banner-action'));
    await act(flushPromises);

    expect(mockCall).toHaveBeenCalledWith(
      'BrazeService:logBannerClick',
      PLACEMENT_ID,
      'banner-1',
    );
    if ('navigate' in expected) {
      expect(mockUseNavigate).toHaveBeenCalledWith(expected.navigate);
      expect(global.platform.openTab).not.toHaveBeenCalled();
    } else {
      expect(global.platform.openTab).toHaveBeenCalledWith({
        url: expected.openTab,
      });
      expect(mockUseNavigate).not.toHaveBeenCalled();
    }
  });

  it('reports failed click navigation', async () => {
    const error = new Error('tab failed');
    jest.mocked(global.platform.openTab).mockRejectedValueOnce(error);
    await renderBanner({ ...banner, deeplink: 'https://example.com/promo' });

    fireEvent.click(screen.getByTestId('braze-banner-action'));
    await act(flushPromises);

    expect(captureException).toHaveBeenCalledWith(error);
  });

  it('renders a passive banner without a link', async () => {
    await renderBanner({ ...banner, deeplink: null });

    fireEvent.click(screen.getByTestId('braze-banner-action'));
    await act(flushPromises);

    expect(screen.getByTestId('braze-banner-action').tagName).toBe('DIV');
    expect(mockUseNavigate).not.toHaveBeenCalled();
    expect(global.platform.openTab).not.toHaveBeenCalled();
  });

  it('hides the banner and dismisses it', async () => {
    await renderBanner(banner);

    fireEvent.click(screen.getByTestId('braze-banner-dismiss'));
    await act(flushPromises);

    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();
    expect(mockCall).toHaveBeenCalledWith(
      'BrazeService:dismissBanner',
      PLACEMENT_ID,
      'banner-1',
    );
  });

  it('ignores a banner that arrives after unmounting', async () => {
    let resolveBanner: (value: BrazeBannerData) => void = () => undefined;
    mockCall.mockImplementation(
      (action: string) =>
        new Promise((resolve) => {
          if (action === 'BrazeService:getBanner') {
            resolveBanner = resolve;
          }
        }),
    );
    const { unmount } = render(<BrazeBanner />);
    unmount();

    resolveBanner(banner);
    await act(flushPromises);

    expect(mockCall).toHaveBeenCalledTimes(1);
  });

  it('re-fetches when BrazeService:userIdentified fires after an initial null banner', async () => {
    let onUserIdentified: (() => void) | undefined;
    mockSubscribe.mockImplementation((event: string, listener: () => void) => {
      if (event === 'BrazeService:userIdentified') {
        onUserIdentified = listener;
      }
    });
    mockCall.mockResolvedValueOnce(null);

    const { unmount } = render(<BrazeBanner />);
    await act(flushPromises);
    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();

    mockCall.mockImplementation(async (action: string) =>
      action === 'BrazeService:getBanner' ? banner : undefined,
    );
    await act(async () => {
      onUserIdentified?.();
      await flushPromises();
    });

    expect(screen.getByText('Explore your wallet')).toBeInTheDocument();
    expect(mockCall).toHaveBeenCalledWith(
      'BrazeService:logBannerImpression',
      PLACEMENT_ID,
      'banner-1',
    );

    // Later userIdentified events do not re-fetch or re-log once resolved.
    mockCall.mockClear();
    await act(async () => {
      onUserIdentified?.();
      await flushPromises();
    });
    expect(mockCall).not.toHaveBeenCalled();

    // Dismissing does not re-fetch when userIdentified fires again.
    fireEvent.click(screen.getByTestId('braze-banner-dismiss'));
    await act(flushPromises);
    mockCall.mockClear();
    await act(async () => {
      onUserIdentified?.();
      await flushPromises();
    });
    expect(mockCall).not.toHaveBeenCalled();

    unmount();
    expect(mockUnsubscribe).toHaveBeenCalledWith(
      'BrazeService:userIdentified',
      onUserIdentified,
    );
  });

  it('updates the banner on BrazeService:bannerUpdated and ignores other placements or dismissed IDs', async () => {
    const listeners = new Map<string, (...args: unknown[]) => void>();
    mockSubscribe.mockImplementation(
      (event: string, listener: (...args: unknown[]) => void) => {
        listeners.set(event, listener);
      },
    );
    mockCall.mockResolvedValueOnce(null);

    const { unmount } = render(<BrazeBanner />);
    await act(flushPromises);

    mockCall.mockImplementation(async (action: string) =>
      action === 'BrazeService:getBanner' ? banner : undefined,
    );
    const updatedBanner: BrazeBannerData = {
      ...banner,
      id: 'banner-2',
      body: 'New campaign',
    };

    // Unrelated placement is ignored (including background-connection array payloads).
    await act(async () => {
      listeners.get('BrazeService:bannerUpdated')?.([
        { placementId: 'other-placement', banner: updatedBanner },
      ]);
      await flushPromises();
    });
    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();

    // Matching placement updates banner and logs its impression (array-wrapped payload
    // matching `MessengerSubscriptions` -> `background-connection.ts`).
    await act(async () => {
      listeners.get('BrazeService:bannerUpdated')?.([
        { placementId: PLACEMENT_ID, banner: updatedBanner },
      ]);
      await flushPromises();
    });
    expect(screen.getByText('New campaign')).toBeInTheDocument();
    expect(mockCall).toHaveBeenCalledWith(
      'BrazeService:logBannerImpression',
      PLACEMENT_ID,
      'banner-2',
    );

    // Same banner ID with updated copy updates UI without re-logging impression.
    mockCall.mockClear();
    await act(async () => {
      listeners.get('BrazeService:bannerUpdated')?.({
        placementId: PLACEMENT_ID,
        banner: {
          ...updatedBanner,
          body: 'Edited campaign',
        },
      });
      await flushPromises();
    });
    expect(screen.getByText('Edited campaign')).toBeInTheDocument();
    expect(mockCall).not.toHaveBeenCalled();

    // Dismissing blocks stale bannerUpdated for the same banner ID.
    fireEvent.click(screen.getByTestId('braze-banner-dismiss'));
    await act(flushPromises);
    await act(async () => {
      listeners.get('BrazeService:bannerUpdated')?.([
        {
          placementId: PLACEMENT_ID,
          banner: {
            ...updatedBanner,
            body: 'Should stay hidden',
          },
        },
      ]);
      await flushPromises();
    });
    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();

    // Clearing via null hides an active banner.
    const thirdBanner: BrazeBannerData = {
      ...banner,
      id: 'banner-3',
      body: 'Third campaign',
    };
    await act(async () => {
      listeners.get('BrazeService:bannerUpdated')?.([
        { placementId: PLACEMENT_ID, banner: thirdBanner },
      ]);
      await flushPromises();
    });
    expect(screen.getByText('Third campaign')).toBeInTheDocument();

    await act(async () => {
      listeners.get('BrazeService:bannerUpdated')?.([
        { placementId: PLACEMENT_ID, banner: null },
      ]);
      await flushPromises();
    });
    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();

    unmount();
    expect(mockUnsubscribe).toHaveBeenCalledWith(
      'BrazeService:bannerUpdated',
      listeners.get('BrazeService:bannerUpdated'),
    );
  });

  it('reports a failed request', async () => {
    const error = new Error('not registered');
    mockCall.mockRejectedValue(error);

    render(<BrazeBanner />);
    await act(flushPromises);

    expect(captureException).toHaveBeenCalledWith(error);
    expect(screen.queryByTestId('braze-banner')).not.toBeInTheDocument();
  });
});
