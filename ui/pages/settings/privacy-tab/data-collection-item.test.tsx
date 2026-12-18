import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import log from 'loglevel';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import mockState from '../../../../test/data/mock-state.json';
import { enLocale as messages } from '../../../../test/lib/i18n-helpers';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { getIsSocialLoginFlow } from '../../../selectors/first-time-flow';
import { setBackgroundConnection } from '../../../store/background-connection';
import {
  MetaMetricsEventName,
  MetaMetricsUserTrait,
} from '../../../../shared/constants/metametrics';
import { DataCollectionToggleItem } from './data-collection-item';

const mockTrackAnalyticsEvent = jest.fn();

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: mockTrackAnalyticsEvent,
      createEventBuilder,
    }),
  };
});

jest.mock('../../../selectors/first-time-flow', () => {
  const actual = jest.requireActual<
    typeof import('../../../selectors/first-time-flow')
  >('../../../selectors/first-time-flow');
  return {
    ...actual,
    getIsSocialLoginFlow: jest.fn().mockReturnValue(false),
  };
});

const mockMessengerCall = jest.fn().mockResolvedValue(undefined);

const backgroundConnectionMock = new Proxy(
  {},
  {
    get: (_target, method) =>
      method === 'messengerCall'
        ? mockMessengerCall
        : jest.fn().mockResolvedValue(undefined),
  },
);

const createMockStore = (overrides = {}) =>
  configureMockStore([thunk])({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      useExternalServices: true,
      consentDecisionMade: true,
      optedIn: true,
      marketingConsentDecisionMade: true,
      optedInToMarketing: false,
      ...overrides,
    },
  });

describe('DataCollectionToggleItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setBackgroundConnection(backgroundConnectionMock as never);
    (getIsSocialLoginFlow as jest.Mock).mockReturnValue(false);
  });

  it('renders title', () => {
    const mockStore = createMockStore();
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    expect(
      screen.getByText(messages.dataCollectionForMarketing.message),
    ).toBeInTheDocument();
  });

  it('renders description', () => {
    const mockStore = createMockStore();
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    expect(
      screen.getByText(messages.dataCollectionForMarketingDescription.message),
    ).toBeInTheDocument();
  });

  it('renders toggle in enabled state', () => {
    const mockStore = createMockStore({ optedInToMarketing: true });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    expect(
      screen.getByTestId('data-collection-for-marketing-input'),
    ).toHaveAttribute('value', 'true');
  });

  it('renders toggle in disabled state', () => {
    const mockStore = createMockStore({ optedInToMarketing: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    expect(
      screen.getByTestId('data-collection-for-marketing-input'),
    ).toHaveAttribute('value', 'false');
  });

  it('opts into marketing when toggled on', () => {
    const mockStore = createMockStore({ optedInToMarketing: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      [true],
    );
  });

  it('opts out of marketing when toggled off', () => {
    const mockStore = createMockStore({ optedInToMarketing: true });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      [false],
    );
  });

  it('is disabled when useExternalServices is false', () => {
    const mockStore = createMockStore({ useExternalServices: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    const toggle = screen.getByRole('checkbox');
    expect(toggle.closest('.toggle-button--disabled')).toBeInTheDocument();
  });

  it('is enabled when metrics participation is off', () => {
    const mockStore = createMockStore({ optedIn: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    const toggle = screen.getByRole('checkbox');
    expect(toggle.closest('.toggle-button--disabled')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      [true],
    );
    expect(mockTrackAnalyticsEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.AnalyticsPreferenceSelected,
        properties: expect.objectContaining({
          [MetaMetricsUserTrait.IsMetricsOptedIn]: false,
        }),
      }),
    );
  });

  it('writes marketing consent through OAuth without reading it when social login flow is active', () => {
    (getIsSocialLoginFlow as jest.Mock).mockReturnValue(true);
    const mockStore = createMockStore({ optedInToMarketing: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    expect(mockMessengerCall).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    const messengerActions = mockMessengerCall.mock.calls.map(
      ([method]) => method,
    );
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      [true],
    );
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'OAuthService:setMarketingConsent',
      [true],
    );
    expect(messengerActions).not.toContain('OAuthService:getMarketingConsent');
  });

  it('writes marketing consent through OAuth without reading it when social login opts out', () => {
    (getIsSocialLoginFlow as jest.Mock).mockReturnValue(true);
    const mockStore = createMockStore({ optedInToMarketing: true });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    const messengerActions = mockMessengerCall.mock.calls.map(
      ([method]) => method,
    );
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'MarketingConsentSyncService:setMarketingConsent',
      [false],
    );
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'OAuthService:setMarketingConsent',
      [false],
    );
    expect(messengerActions).not.toContain('OAuthService:getMarketingConsent');
  });

  it('does not write marketing consent through OAuth when social login flow is inactive', () => {
    const mockStore = createMockStore({ optedInToMarketing: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    const messengerActions = mockMessengerCall.mock.calls.map(
      ([method]) => method,
    );
    expect(messengerActions).toContain(
      'MarketingConsentSyncService:setMarketingConsent',
    );
    expect(messengerActions).not.toContain('OAuthService:setMarketingConsent');
    expect(messengerActions).not.toContain('OAuthService:getMarketingConsent');
  });

  it('logs a failure when saving marketing consent fails', async () => {
    const logErrorSpy = jest.spyOn(log, 'error').mockImplementation();
    mockMessengerCall.mockRejectedValueOnce(new Error('AUS save failed'));
    const mockStore = createMockStore({ optedInToMarketing: false });
    renderWithProvider(<DataCollectionToggleItem />, mockStore);

    fireEvent.click(screen.getByTestId('data-collection-for-marketing-input'));

    await waitFor(() => {
      expect(logErrorSpy).toHaveBeenCalledWith(
        'Error setting data collection for marketing:',
        expect.any(Error),
      );
    });

    logErrorSpy.mockRestore();
  });
});
