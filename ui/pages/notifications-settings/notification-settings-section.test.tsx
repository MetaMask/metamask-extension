import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import mockState from '../../../test/data/mock-state.json';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import { FirstTimeFlowType } from '../../../shared/constants/onboarding';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import { MetaMetricsEventName } from '../../../shared/constants/metametrics';
import { useI18nContext } from '../../hooks/useI18nContext';
import { useNotificationPreferences } from '../../hooks/metamask-notifications/useNotificationPreferences';
import { createMockNotificationPreferences } from '../../hooks/metamask-notifications/mocks';
import * as BackgroundConnection from '../../store/background-connection';
import { NotificationSettingsSection } from './notification-settings-section';
import { getNotificationsSettingsSectionConfigs } from './notifications-settings-types';

const mockTrackEvent = jest.fn();

jest.mock('../../components/ui/toggle-button', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: ({
    value,
    onToggle,
    disabled,
    dataTestId,
  }: {
    value: boolean;
    onToggle: () => void;
    disabled: boolean;
    dataTestId: string;
  }) => (
    <input
      type="checkbox"
      checked={value}
      aria-checked={value}
      onChange={onToggle}
      disabled={disabled}
      data-testid={dataTestId}
    />
  ),
}));

jest.mock('../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: mockTrackEvent,
      createEventBuilder,
    }),
  };
});

jest.mock(
  '../../contexts/metamask-notifications/metamask-notifications',
  () => ({
    useMetamaskNotificationsContext: () => ({
      listNotifications: jest.fn(),
    }),
  }),
);

const mockStore = configureMockStore([thunk]);

const flattenArgs = (value: unknown): unknown[] =>
  Array.isArray(value) ? value.flatMap(flattenArgs) : [value];

const MarketingSectionWithRealPreferences = () => {
  const t = useI18nContext();
  const { preferences, updatePreference } = useNotificationPreferences();
  const marketingSection = getNotificationsSettingsSectionConfigs(t).find(
    (section) => section.type === 'marketing',
  );

  if (!preferences || !marketingSection) {
    return null;
  }

  return (
    <NotificationSettingsSection
      section={marketingSection}
      preferences={preferences}
      notificationAccountGroups={[]}
      accountSettingsProps={{
        data: {},
        initialLoading: false,
        error: null,
        accountsBeingUpdated: [],
        update: jest.fn(),
      }}
      updatePreference={updatePreference}
    />
  );
};

describe('NotificationSettingsSection with real preferences hook', () => {
  let submitRequestToBackgroundSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    submitRequestToBackgroundSpy?.mockRestore();
  });

  it('restores the failed toggle and retries enabling the channel with real saveMarketingConsent and useNotificationPreferences', async () => {
    const initialPreferences = createMockNotificationPreferences({
      marketing: {
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: false,
      },
    });
    const savedPreferences = createMockNotificationPreferences({
      marketing: {
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: false,
      },
    });

    let getPreferencesCalls = 0;
    let updatePreferencesCalls = 0;
    let resolvePendingRefetch: (
      value: typeof initialPreferences,
    ) => void = () => undefined;

    submitRequestToBackgroundSpy = jest
      .spyOn(BackgroundConnection, 'submitRequestToBackground')
      .mockImplementation((method, args) => {
        if (method === 'getState') {
          return Promise.resolve({});
        }
        if (method === 'getStatePatches') {
          return Promise.resolve([]);
        }
        if (
          method === 'messengerCall' &&
          Array.isArray(args) &&
          args[0] === 'MarketingConsentSyncService:setMarketingConsent'
        ) {
          return Promise.resolve(undefined);
        }
        if (
          method ===
          'AuthenticatedUserStorageService:getNotificationPreferences'
        ) {
          getPreferencesCalls += 1;
          if (getPreferencesCalls === 1) {
            return Promise.resolve(initialPreferences);
          }
          return new Promise((resolve) => {
            resolvePendingRefetch = resolve;
          });
        }
        if (
          method === 'messengerCall' &&
          Array.isArray(args) &&
          args[0] ===
            'NotificationServicesController:updateNotificationPreferences'
        ) {
          updatePreferencesCalls += 1;
          if (updatePreferencesCalls === 1) {
            return Promise.reject(new Error('Could not enable channel'));
          }
          return Promise.resolve(savedPreferences);
        }
        return Promise.resolve(undefined);
      });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const store = mockStore({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        dataCollectionForMarketing: false,
      },
    });

    renderWithProvider(
      <QueryClientProvider client={queryClient}>
        <MarketingSectionWithRealPreferences />
      </QueryClientProvider>,
      store,
    );

    const pushToggle = await screen.findByTestId(
      'marketing-push-notifications-toggle-input',
    );
    expect(pushToggle).not.toBeChecked();
    expect(pushToggle).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(pushToggle);
    fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('marketing-consent-sheet'),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getAllByText(messages.notificationsSettingsBoxError.message)
        .length,
    ).toBeGreaterThan(0);
    expect(pushToggle).toHaveAttribute('aria-checked', 'false');
    expect(pushToggle).not.toBeChecked();
    expect(mockTrackEvent).not.toHaveBeenCalled();

    // Retry while the background invalidation refetch is still unresolved.
    fireEvent.click(pushToggle);

    await waitFor(() => {
      expect(updatePreferencesCalls).toBe(2);
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });
    expect(pushToggle).toBeChecked();
    const updateCalls = submitRequestToBackgroundSpy.mock.calls.filter(
      ([method, args]) =>
        method === 'messengerCall' &&
        Array.isArray(args) &&
        args[0] ===
          'NotificationServicesController:updateNotificationPreferences',
    );
    expect(updateCalls).toHaveLength(2);
    expect(updateCalls[1][1]).toStrictEqual([
      'NotificationServicesController:updateNotificationPreferences',
      [{ marketing: { pushNotificationsEnabled: true } }],
    ]);
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.NotificationsSettingsUpdated,
        properties: expect.objectContaining({
          /* eslint-disable @typescript-eslint/naming-convention */
          settings_type: 'marketing',
          notification_channel: 'push',
          /* eslint-enable @typescript-eslint/naming-convention */
          enabled: true,
        }),
      }),
    );

    const consentSaveCalls = submitRequestToBackgroundSpy.mock.calls.filter(
      ([method, args]) =>
        method === 'messengerCall' &&
        Array.isArray(args) &&
        args[0] === 'MarketingConsentSyncService:setMarketingConsent',
    );
    expect(consentSaveCalls).toHaveLength(1);
    expect(consentSaveCalls[0][1]).toStrictEqual([
      'MarketingConsentSyncService:setMarketingConsent',
      [true],
    ]);

    const allBackgroundArgs = submitRequestToBackgroundSpy.mock.calls.flatMap(
      (call) => flattenArgs(call),
    );
    expect(allBackgroundArgs).not.toContain('OAuthService:setMarketingConsent');
    expect(allBackgroundArgs).not.toContain('OAuthService:getMarketingConsent');

    resolvePendingRefetch(initialPreferences);
  });

  it('writes OAuth marketing consent on social login opt-in without failing when OAuth rejects', async () => {
    const initialPreferences = createMockNotificationPreferences({
      marketing: {
        pushNotificationsEnabled: false,
        inAppNotificationsEnabled: false,
      },
    });
    const savedPreferences = createMockNotificationPreferences({
      marketing: {
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: false,
      },
    });

    let getPreferencesCalls = 0;
    submitRequestToBackgroundSpy = jest
      .spyOn(BackgroundConnection, 'submitRequestToBackground')
      .mockImplementation((method, args) => {
        if (method === 'getState') {
          return Promise.resolve({});
        }
        if (method === 'getStatePatches') {
          return Promise.resolve([]);
        }
        if (method === 'OAuthService:setMarketingConsent') {
          return Promise.reject(new Error('OAuth unavailable'));
        }
        if (
          method === 'messengerCall' &&
          Array.isArray(args) &&
          args[0] === 'MarketingConsentSyncService:setMarketingConsent'
        ) {
          return Promise.resolve(undefined);
        }
        if (
          method ===
          'AuthenticatedUserStorageService:getNotificationPreferences'
        ) {
          getPreferencesCalls += 1;
          return Promise.resolve(
            getPreferencesCalls === 1 ? initialPreferences : savedPreferences,
          );
        }
        if (
          method === 'messengerCall' &&
          Array.isArray(args) &&
          args[0] ===
            'NotificationServicesController:updateNotificationPreferences'
        ) {
          return Promise.resolve(savedPreferences);
        }
        return Promise.resolve(undefined);
      });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const store = mockStore({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        firstTimeFlowType: FirstTimeFlowType.socialCreate,
        dataCollectionForMarketing: false,
      },
    });

    renderWithProvider(
      <QueryClientProvider client={queryClient}>
        <MarketingSectionWithRealPreferences />
      </QueryClientProvider>,
      store,
    );

    const pushToggle = await screen.findByTestId(
      'marketing-push-notifications-toggle-input',
    );
    fireEvent.click(pushToggle);
    fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('marketing-consent-sheet'),
      ).not.toBeInTheDocument();
      expect(pushToggle).toBeChecked();
    });

    expect(submitRequestToBackgroundSpy).toHaveBeenCalledWith('messengerCall', [
      'MarketingConsentSyncService:setMarketingConsent',
      [true],
    ]);
    expect(submitRequestToBackgroundSpy).toHaveBeenCalledWith(
      'OAuthService:setMarketingConsent',
      [true],
    );
    const allBackgroundArgs = submitRequestToBackgroundSpy.mock.calls.flatMap(
      (call) => flattenArgs(call),
    );
    expect(allBackgroundArgs).not.toContain('OAuthService:getMarketingConsent');
  });
});
