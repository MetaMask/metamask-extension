import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';

import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../../test/lib/i18n-helpers';
import { getIsPerpsIncludedInBuild } from '../../../../shared/lib/environment';
import { FirstTimeFlowType } from '../../../../shared/constants/onboarding';
import {
  NOTIFICATIONS_SETTINGS_SECTION_ROUTES,
  NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
  type NotificationsSettingsSectionType,
} from '../../../../shared/lib/notifications-settings';
import { MetaMetricsEventName } from '../../../../shared/constants/metametrics';
import { createMockNotificationPreferences } from '../../../hooks/metamask-notifications/mocks';
import {
  useNotificationPreferences,
  type NotificationPreferences,
} from '../../../hooks/metamask-notifications/useNotificationPreferences';
import { useAccountSettingsProps } from '../../../hooks/metamask-notifications/useSwitchNotifications';
import { saveMarketingConsent } from '../../../store/actions';
import * as BackgroundConnection from '../../../store/background-connection';
import { NotificationSectionSubPage } from './notification-section-sub-page';

const mockTrackEvent = jest.fn();
const mockSwitchAccountNotifications = jest.fn();
const mockUpdateAccountSettings = jest.fn();
const mockRefetchPreferences = jest.fn();

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: mockTrackEvent,
      createEventBuilder,
    }),
  };
});

jest.mock(
  '../../notifications-settings/notifications-settings-per-account',
  () => ({
    NotificationsSettingsPerAccount: ({
      address,
      name,
      disabledSwitch,
      isEnabled,
      onToggle,
    }: {
      address: string;
      name: string;
      disabledSwitch: boolean;
      isEnabled: boolean;
      onToggle: (nextValue: boolean) => Promise<void>;
    }) => (
      <button
        data-testid={`notifications-settings-account-${address}`}
        disabled={disabledSwitch}
        onClick={() => {
          onToggle(!isEnabled).catch(() => undefined);
        }}
      >
        {name}
      </button>
    ),
  }),
);

jest.mock(
  '../../../hooks/metamask-notifications/useSwitchNotifications',
  () => ({
    useAccountSettingsProps: jest.fn(),
    useSwitchAccountNotificationsChange: jest.fn(() => ({
      onChange: mockSwitchAccountNotifications,
      error: null,
    })),
  }),
);

jest.mock(
  '../../../hooks/metamask-notifications/useNotificationPreferences',
  () => ({
    useNotificationPreferences: jest.fn(),
  }),
);

jest.mock(
  '../../../contexts/metamask-notifications/metamask-notifications',
  () => ({
    useMetamaskNotificationsContext: () => ({
      listNotifications: jest.fn(),
    }),
  }),
);

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
  saveMarketingConsent: jest.fn(() => () => Promise.resolve()),
}));

const mockStore = configureMockStore([thunk]);

const flattenArgs = (value: unknown): unknown[] =>
  Array.isArray(value) ? value.flatMap(flattenArgs) : [value];

const createInternalAccount = ({
  id,
  address,
  type,
  name,
}: {
  id: string;
  address: string;
  type: string;
  name: string;
}) => ({
  id,
  address,
  type,
  options: {},
  methods: [],
  metadata: {
    name,
    keyring: {},
    importTime: 0,
  },
  scopes: ['eip155:1'],
});

describe('NotificationSectionSubPage', () => {
  let consoleWarnSpy: jest.SpyInstance;
  let submitRequestToBackgroundSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleWarnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    submitRequestToBackgroundSpy = jest
      .spyOn(BackgroundConnection, 'submitRequestToBackground')
      .mockResolvedValue(undefined);
    jest.mocked(useAccountSettingsProps).mockReturnValue({
      data: {},
      initialLoading: false,
      error: null,
      accountsBeingUpdated: [],
      update: mockUpdateAccountSettings,
    });
    jest.mocked(useNotificationPreferences).mockReturnValue({
      preferences: createMockNotificationPreferences(),
      hasNotificationPreferences: true,
      isLoading: false,
      isUpdatingPreferences: false,
      error: null,
      refetchPreferences: mockRefetchPreferences,
      ensurePreferences: jest.fn(),
      markMarketingChannelsOff: jest.fn(),
      updatePreference: jest.fn(),
      updatePreferencesSection: jest.fn(),
    });
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
    submitRequestToBackgroundSpy.mockRestore();
    jest.clearAllMocks();
  });

  it('renders a loading indicator while preferences are being fetched', () => {
    jest.mocked(useNotificationPreferences).mockReturnValue({
      preferences: undefined,
      hasNotificationPreferences: false,
      isLoading: true,
      isUpdatingPreferences: false,
      error: null,
      refetchPreferences: jest.fn(),
      ensurePreferences: jest.fn(),
      markMarketingChannelsOff: jest.fn(),
      updatePreference: jest.fn(),
      updatePreferencesSection: jest.fn(),
    });

    const store = mockStore({
      metamask: {
        isNotificationServicesEnabled: true,
        isUpdatingMetamaskNotifications: false,
        isUpdatingMetamaskNotificationsAccount: [],
        accountTree: { selectedAccountGroup: '', wallets: {} },
        internalAccounts: { selectedAccount: '', accounts: {} },
      },
    });

    renderWithProvider(
      <NotificationSectionSubPage sectionType="walletActivity" />,
      store,
      NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
    );

    expect(
      screen.getByTestId('notifications-section-loading'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('notifications-settings-per-account'),
    ).not.toBeInTheDocument();
  });

  it('renders notification accounts grouped by wallet', () => {
    const account1 = createInternalAccount({
      id: 'account-1',
      address: '0x1111111111111111111111111111111111111111',
      type: 'eip155:eoa',
      name: 'Account 1',
    });
    const account2 = createInternalAccount({
      id: 'account-2',
      address: '0x2222222222222222222222222222222222222222',
      type: 'eip155:eoa',
      name: 'Account 2',
    });
    const account3 = createInternalAccount({
      id: 'account-3',
      address: '0x3333333333333333333333333333333333333333',
      type: 'eip155:eoa',
      name: 'Imported 1',
    });
    const nonEvmAccount = createInternalAccount({
      id: 'account-4',
      address: 'SolanaAddress222222222222222222222222222222',
      type: 'solana:data-account',
      name: 'Imported 2',
    });

    const store = mockStore({
      metamask: {
        isNotificationServicesEnabled: true,
        isUpdatingMetamaskNotifications: false,
        isUpdatingMetamaskNotificationsAccount: [],
        subscriptionAccountsSeen: [
          account1.address,
          account2.address,
          account3.address,
        ],
        accountTree: {
          selectedAccountGroup: 'entropy:wallet-1/0',
          wallets: {
            'entropy:wallet-1': {
              id: 'entropy:wallet-1',
              type: 'entropy',
              metadata: { name: 'Wallet 1' },
              groups: {
                'entropy:wallet-1/0': {
                  id: 'entropy:wallet-1/0',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Account 1',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [account1.id],
                },
                'entropy:wallet-1/1': {
                  id: 'entropy:wallet-1/1',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Account 2',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [account2.id],
                },
              },
            },
            'keyring:wallet-2': {
              id: 'keyring:wallet-2',
              type: 'keyring',
              metadata: { name: 'Imported wallet' },
              groups: {
                'keyring:wallet-2/0': {
                  id: 'keyring:wallet-2/0',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Imported 1',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [account3.id],
                },
                'keyring:wallet-2/1': {
                  id: 'keyring:wallet-2/1',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Imported 2',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [nonEvmAccount.id],
                },
              },
            },
          },
        },
        internalAccounts: {
          selectedAccount: account1.id,
          accounts: {
            [account1.id]: account1,
            [account2.id]: account2,
            [account3.id]: account3,
            [nonEvmAccount.id]: nonEvmAccount,
          },
        },
      },
    });

    renderWithProvider(
      <NotificationSectionSubPage sectionType="walletActivity" />,
      store,
      NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
    );

    expect(
      screen.getByTestId('notifications-settings-per-account'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('notifications-settings-section-back-button'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Wallet 1')).toBeInTheDocument();
    expect(screen.getByText('Imported wallet')).toBeInTheDocument();
    expect(
      screen.getByTestId(
        'notifications-settings-account-0x1111111111111111111111111111111111111111',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(
        'notifications-settings-account-0x2222222222222222222222222222222222222222',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(
        'notifications-settings-account-0x3333333333333333333333333333333333333333',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Imported 2')).not.toBeInTheDocument();
  });

  it('queues rapid account toggles while rendering optimistic account states', async () => {
    const account1 = createInternalAccount({
      id: 'account-1',
      address: '0x1111111111111111111111111111111111111111',
      type: 'eip155:eoa',
      name: 'Account 1',
    });
    const account2 = createInternalAccount({
      id: 'account-2',
      address: '0x2222222222222222222222222222222222222222',
      type: 'eip155:eoa',
      name: 'Account 2',
    });
    const store = mockStore({
      metamask: {
        isNotificationServicesEnabled: true,
        isUpdatingMetamaskNotifications: false,
        isUpdatingMetamaskNotificationsAccount: [],
        subscriptionAccountsSeen: [account1.address, account2.address],
        accountTree: {
          selectedAccountGroup: 'entropy:wallet-1/0',
          wallets: {
            'entropy:wallet-1': {
              id: 'entropy:wallet-1',
              type: 'entropy',
              metadata: { name: 'Wallet 1' },
              groups: {
                'entropy:wallet-1/0': {
                  id: 'entropy:wallet-1/0',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Account 1',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [account1.id],
                },
                'entropy:wallet-1/1': {
                  id: 'entropy:wallet-1/1',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Account 2',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [account2.id],
                },
              },
            },
          },
        },
        internalAccounts: {
          selectedAccount: account1.id,
          accounts: {
            [account1.id]: account1,
            [account2.id]: account2,
          },
        },
      },
    });
    let resolveFirstToggle: () => void = () => undefined;
    const firstToggle = new Promise<void>((resolve) => {
      resolveFirstToggle = resolve;
    });
    mockSwitchAccountNotifications.mockImplementation(() =>
      mockSwitchAccountNotifications.mock.calls.length === 1
        ? firstToggle
        : Promise.resolve(),
    );
    jest.mocked(useAccountSettingsProps).mockReturnValue({
      data: {
        [account1.address.toLowerCase()]: true,
        [account2.address.toLowerCase()]: true,
      },
      initialLoading: false,
      error: null,
      accountsBeingUpdated: [],
      update: mockUpdateAccountSettings,
    });

    renderWithProvider(
      <NotificationSectionSubPage sectionType="walletActivity" />,
      store,
      NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
    );

    fireEvent.click(
      screen.getByTestId(
        'notifications-settings-account-0x1111111111111111111111111111111111111111',
      ),
    );

    await waitFor(() => {
      expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(1);
    });

    const secondAccountToggle = screen.getByTestId(
      'notifications-settings-account-0x2222222222222222222222222222222222222222',
    );
    expect(secondAccountToggle).not.toBeDisabled();
    fireEvent.click(secondAccountToggle);

    expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(1);
    resolveFirstToggle();

    await waitFor(() => {
      expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(2);
    });
    expect(mockSwitchAccountNotifications).toHaveBeenNthCalledWith(
      1,
      ['0x1111111111111111111111111111111111111111'],
      false,
    );
    expect(mockSwitchAccountNotifications).toHaveBeenNthCalledWith(
      2,
      ['0x2222222222222222222222222222222222222222'],
      false,
    );
  });

  it('renders local EVM accounts when AUS wallet activity accounts are empty', () => {
    const account = createInternalAccount({
      id: 'account-1',
      address: '0x1111111111111111111111111111111111111111',
      type: 'eip155:eoa',
      name: 'Account 1',
    });

    const store = mockStore({
      metamask: {
        isNotificationServicesEnabled: true,
        isUpdatingMetamaskNotifications: false,
        isUpdatingMetamaskNotificationsAccount: [],
        subscriptionAccountsSeen: [],
        accountTree: {
          selectedAccountGroup: 'entropy:wallet-1/0',
          wallets: {
            'entropy:wallet-1': {
              id: 'entropy:wallet-1',
              type: 'entropy',
              metadata: { name: 'Wallet 1' },
              groups: {
                'entropy:wallet-1/0': {
                  id: 'entropy:wallet-1/0',
                  type: 'multichain-account',
                  metadata: {
                    name: 'Account 1',
                    pinned: false,
                    hidden: false,
                  },
                  accounts: [account.id],
                },
              },
            },
          },
        },
        internalAccounts: {
          selectedAccount: account.id,
          accounts: {
            [account.id]: account,
          },
        },
      },
    });

    jest.mocked(useNotificationPreferences).mockReturnValue({
      preferences: createMockNotificationPreferences({
        walletActivity: {
          pushNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
          accounts: [],
        },
      }),
      hasNotificationPreferences: true,
      isLoading: false,
      isUpdatingPreferences: false,
      error: null,
      refetchPreferences: jest.fn(),
      ensurePreferences: jest.fn(),
      markMarketingChannelsOff: jest.fn(),
      updatePreference: jest.fn(),
      updatePreferencesSection: jest.fn(),
    });

    renderWithProvider(
      <NotificationSectionSubPage sectionType="walletActivity" />,
      store,
      NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
    );

    expect(
      screen.getByTestId('notifications-settings-per-account'),
    ).toBeInTheDocument();
    expect(screen.getByText('Wallet 1')).toBeInTheDocument();
    expect(
      screen.getByTestId(
        'notifications-settings-account-0x1111111111111111111111111111111111111111',
      ),
    ).toBeInTheDocument();
  });

  /* eslint-disable @typescript-eslint/naming-convention */
  describe('wallet-activity aggregate toggle analytics', () => {
    const address1 =
      '0x1111111111111111111111111111111111111111' as `0x${string}`;
    const address2 =
      '0x2222222222222222222222222222222222222222' as `0x${string}`;

    const acc1 = createInternalAccount({
      id: 'agg-account-1',
      address: address1,
      type: 'eip155:eoa',
      name: 'Agg Account 1',
    });
    const acc2 = createInternalAccount({
      id: 'agg-account-2',
      address: address2,
      type: 'eip155:eoa',
      name: 'Agg Account 2',
    });

    const buildAggStore = () =>
      mockStore({
        metamask: {
          isNotificationServicesEnabled: true,
          isUpdatingMetamaskNotifications: false,
          isUpdatingMetamaskNotificationsAccount: [],
          subscriptionAccountsSeen: [address1, address2],
          accountTree: {
            selectedAccountGroup: 'entropy:wallet-agg/0',
            wallets: {
              'entropy:wallet-agg': {
                id: 'entropy:wallet-agg',
                type: 'entropy',
                metadata: { name: 'Wallet Agg' },
                groups: {
                  'entropy:wallet-agg/0': {
                    id: 'entropy:wallet-agg/0',
                    type: 'multichain-account',
                    metadata: {
                      name: 'Agg Account 1',
                      pinned: false,
                      hidden: false,
                    },
                    accounts: [acc1.id],
                  },
                  'entropy:wallet-agg/1': {
                    id: 'entropy:wallet-agg/1',
                    type: 'multichain-account',
                    metadata: {
                      name: 'Agg Account 2',
                      pinned: false,
                      hidden: false,
                    },
                    accounts: [acc2.id],
                  },
                },
              },
            },
          },
          internalAccounts: {
            selectedAccount: acc1.id,
            accounts: { [acc1.id]: acc1, [acc2.id]: acc2 },
          },
        },
      });

    beforeEach(() => {
      mockSwitchAccountNotifications.mockResolvedValue(undefined);
    });

    const renderAggPage = (
      accounts: { address: `0x${string}`; enabled: boolean }[],
    ) => {
      jest.mocked(useAccountSettingsProps).mockReturnValue({
        data: Object.fromEntries(
          accounts.map((account) => [
            account.address.toLowerCase(),
            account.enabled,
          ]),
        ),
        initialLoading: false,
        error: null,
        accountsBeingUpdated: [],
        update: mockUpdateAccountSettings,
      });
      jest.mocked(useNotificationPreferences).mockReturnValue({
        preferences: createMockNotificationPreferences({
          walletActivity: {
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: true,
            accounts,
          },
        }),
        hasNotificationPreferences: true,
        isLoading: false,
        isUpdatingPreferences: false,
        error: null,
        refetchPreferences: mockRefetchPreferences,
        ensurePreferences: jest.fn(),
        markMarketingChannelsOff: jest.fn(),
        updatePreference: jest.fn(),
        updatePreferencesSection: jest.fn(),
      });

      renderWithProvider(
        <NotificationSectionSubPage sectionType="walletActivity" />,
        buildAggStore(),
        NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
      );
    };

    it('tracks aggregate wallet_activity enabled when the first disabled account is toggled on', async () => {
      renderAggPage([
        { address: address1, enabled: false },
        { address: address2, enabled: false },
      ]);

      fireEvent.click(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      );

      await waitFor(() => {
        expect(mockTrackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              settings_type: 'wallet_activity',
              notification_channel: 'all',
              enabled: true,
            }),
          }),
        );
      });
    });

    it('enables only the toggled account when turning on the first account from all-off', async () => {
      renderAggPage([
        { address: address1, enabled: false },
        { address: address2, enabled: false },
      ]);

      fireEvent.click(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      );

      await waitFor(() => {
        expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(1);
      });
      expect(mockSwitchAccountNotifications).toHaveBeenCalledWith(
        [address1],
        true,
      );
    });

    it('tracks aggregate wallet_activity disabled when the last enabled account is toggled off', async () => {
      renderAggPage([
        { address: address1, enabled: true },
        { address: address2, enabled: false },
      ]);

      fireEvent.click(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      );

      await waitFor(() => {
        expect(mockTrackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              settings_type: 'wallet_activity',
              notification_channel: 'all',
              enabled: false,
            }),
          }),
        );
      });
    });

    it('disables only the toggled account when turning off the last enabled account', async () => {
      renderAggPage([
        { address: address1, enabled: true },
        { address: address2, enabled: false },
      ]);

      fireEvent.click(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      );

      await waitFor(() => {
        expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(1);
      });
      expect(mockSwitchAccountNotifications).toHaveBeenCalledWith(
        [address1],
        false,
      );
    });

    it('enables every account and tracks aggregate enabled when select all is clicked', async () => {
      renderAggPage([
        { address: address1, enabled: false },
        { address: address2, enabled: false },
      ]);

      fireEvent.click(
        screen.getByTestId('notifications-settings-toggle-all-accounts'),
      );

      await waitFor(() => {
        expect(mockSwitchAccountNotifications).toHaveBeenCalledWith(
          [address1, address2],
          true,
        );
      });
      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            settings_type: 'wallet_activity',
            notification_channel: 'all',
            enabled: true,
          }),
        }),
      );
      expect(mockRefetchPreferences).not.toHaveBeenCalled();
    });

    it('disables every account and tracks aggregate disabled when deselect all is clicked', async () => {
      renderAggPage([
        { address: address1, enabled: true },
        { address: address2, enabled: true },
      ]);

      fireEvent.click(
        screen.getByTestId('notifications-settings-toggle-all-accounts'),
      );

      await waitFor(() => {
        expect(mockSwitchAccountNotifications).toHaveBeenCalledWith(
          [address1, address2],
          false,
        );
      });
      expect(mockTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            settings_type: 'wallet_activity',
            notification_channel: 'all',
            enabled: false,
          }),
        }),
      );
      expect(mockRefetchPreferences).not.toHaveBeenCalled();
    });

    it('skips analytics when select all fails to persist', async () => {
      mockSwitchAccountNotifications.mockRejectedValueOnce(
        new Error('mock failure'),
      );
      renderAggPage([
        { address: address1, enabled: false },
        { address: address2, enabled: false },
      ]);

      fireEvent.click(
        screen.getByTestId('notifications-settings-toggle-all-accounts'),
      );

      await waitFor(() => {
        expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(1);
      });
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });

    it('does not refetch stored preferences after toggling an account', async () => {
      renderAggPage([
        { address: address1, enabled: true },
        { address: address2, enabled: true },
      ]);

      fireEvent.click(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      );

      await waitFor(() => {
        expect(mockSwitchAccountNotifications).toHaveBeenCalledTimes(1);
      });
      expect(mockRefetchPreferences).not.toHaveBeenCalled();
      expect(mockUpdateAccountSettings).toHaveBeenCalled();
    });

    it('ignores stale stored wallet-activity account flags', () => {
      jest.mocked(useAccountSettingsProps).mockReturnValue({
        data: {},
        initialLoading: false,
        error: null,
        accountsBeingUpdated: [],
        update: mockUpdateAccountSettings,
      });
      jest.mocked(useNotificationPreferences).mockReturnValue({
        preferences: createMockNotificationPreferences({
          walletActivity: {
            pushNotificationsEnabled: true,
            inAppNotificationsEnabled: true,
            accounts: [
              { address: address1, enabled: true },
              { address: address2, enabled: true },
            ],
          },
        }),
        hasNotificationPreferences: true,
        isLoading: false,
        isUpdatingPreferences: false,
        error: null,
        refetchPreferences: mockRefetchPreferences,
        ensurePreferences: jest.fn(),
        markMarketingChannelsOff: jest.fn(),
        updatePreference: jest.fn(),
        updatePreferencesSection: jest.fn(),
      });

      renderWithProvider(
        <NotificationSectionSubPage sectionType="walletActivity" />,
        buildAggStore(),
        NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
      );

      expect(
        screen.getByTestId('notifications-settings-toggle-all-accounts'),
      ).toHaveTextContent('Select all');
    });

    it('surfaces a failed account-settings read with switches disabled', () => {
      jest.mocked(useAccountSettingsProps).mockReturnValue({
        data: {},
        initialLoading: false,
        error: 'Failed to get account settings',
        accountsBeingUpdated: [],
        update: mockUpdateAccountSettings,
      });

      renderWithProvider(
        <NotificationSectionSubPage sectionType="walletActivity" />,
        buildAggStore(),
        NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
      );

      expect(
        screen.getByText(
          "We couldn't load your account notification settings. Try again later.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('notifications-settings-toggle-all-accounts'),
      ).toBeDisabled();
      expect(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      ).toBeDisabled();
    });

    it('keeps switches interactive when a failed read has earlier settings to show', () => {
      jest.mocked(useAccountSettingsProps).mockReturnValue({
        data: { [address1]: true },
        initialLoading: false,
        error: 'Failed to get account settings',
        accountsBeingUpdated: [],
        update: mockUpdateAccountSettings,
      });

      renderWithProvider(
        <NotificationSectionSubPage sectionType="walletActivity" />,
        buildAggStore(),
        NOTIFICATIONS_SETTINGS_WALLET_ACTIVITY_ROUTE,
      );

      expect(
        screen.queryByText(
          "We couldn't load your account notification settings. Try again later.",
        ),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('notifications-settings-toggle-all-accounts'),
      ).not.toBeDisabled();
      expect(
        screen.getByTestId(`notifications-settings-account-${address1}`),
      ).not.toBeDisabled();
    });
  });
  /* eslint-enable @typescript-eslint/naming-convention */

  describe('section notification toggle wiring', () => {
    const buildStore = (metamaskOverrides = {}) =>
      mockStore({
        metamask: {
          isNotificationServicesEnabled: true,
          isUpdatingMetamaskNotifications: false,
          isUpdatingMetamaskNotificationsAccount: [],
          marketingConsentDecisionMade: true,
          optedInToMarketing: false,
          subscriptionAccountsSeen: [],
          accountTree: { selectedAccountGroup: '', wallets: {} },
          internalAccounts: { selectedAccount: '', accounts: {} },
          ...metamaskOverrides,
        },
      });

    const renderSection = (
      section: NotificationsSettingsSectionType,
      preferences: NotificationPreferences,
      metamaskOverrides = {},
    ) => {
      const updatePreference = jest.fn();
      jest.mocked(useNotificationPreferences).mockReturnValue({
        preferences,
        hasNotificationPreferences: true,
        isLoading: false,
        isUpdatingPreferences: false,
        error: null,
        refetchPreferences: jest.fn(),
        ensurePreferences: jest.fn(),
        markMarketingChannelsOff: jest.fn(),
        updatePreference,
        updatePreferencesSection: jest.fn(),
      });
      renderWithProvider(
        <NotificationSectionSubPage sectionType={section} />,
        buildStore(metamaskOverrides),
        NOTIFICATIONS_SETTINGS_SECTION_ROUTES[section],
      );
      return updatePreference;
    };

    const cases: {
      section: NotificationsSettingsSectionType;
      preferences: NotificationPreferences;
      description: string;
    }[] = [
      {
        section: 'marketing',
        preferences: createMockNotificationPreferences(),
        description: messages.notificationsSettingsMarketingDescription.message,
      },
      {
        section: 'agenticCli',
        preferences: {
          ...createMockNotificationPreferences(),
          agenticCli: {
            inAppNotificationsEnabled: true,
            pushNotificationsEnabled: true,
          },
        },
        description:
          messages.notificationsSettingsAgenticCliDescription.message,
      },
      ...(getIsPerpsIncludedInBuild()
        ? [
            {
              section: 'perps' as const,
              preferences: createMockNotificationPreferences(),
              description:
                messages.notificationsSettingsPerpsDescription.message,
            },
          ]
        : []),
    ];

    it('omits the channel toggles for the wallet activity section', () => {
      renderSection('walletActivity', createMockNotificationPreferences());

      expect(
        screen.queryByTestId(
          'walletActivity-in-app-notifications-toggle-input',
        ),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('walletActivity-push-notifications-toggle-input'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(
          messages.notificationsSettingsWalletActivityDescription.message,
        ),
      ).not.toBeInTheDocument();
    });

    it('shows marketing consent before enabling a marketing channel when both channels are off', () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
      );

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );

      expect(screen.getByTestId('marketing-consent-sheet')).toBeInTheDocument();
      const expectedHint =
        messages.notificationsSettingsMarketingConsentSheetTurnOffHint.message
          .replace('$1', messages.settings.message)
          .replace('$2', messages.securityAndPrivacy.message);
      expect(
        screen.getByText(
          (_, element) =>
            element?.tagName === 'P' &&
            element.textContent?.trim() === expectedHint,
        ),
      ).toBeInTheDocument();
      expect(updatePreference).not.toHaveBeenCalled();
    });

    it('shows marketing consent before enabling a marketing channel when the other channel is already on', () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: true,
          },
        }),
      );

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );

      expect(screen.getByTestId('marketing-consent-sheet')).toBeInTheDocument();
      expect(updatePreference).not.toHaveBeenCalled();
    });

    it('shows marketing consent before enabling a channel when consent is unset', () => {
      const updatePreference = jest.fn();
      const preferences = createMockNotificationPreferences({
        marketing: {
          pushNotificationsEnabled: false,
          inAppNotificationsEnabled: false,
        },
      });
      jest.mocked(useNotificationPreferences).mockReturnValue({
        preferences,
        hasNotificationPreferences: true,
        isLoading: false,
        isUpdatingPreferences: false,
        error: null,
        refetchPreferences: jest.fn(),
        ensurePreferences: jest.fn(),
        markMarketingChannelsOff: jest.fn(),
        updatePreference,
        updatePreferencesSection: jest.fn(),
      });

      renderWithProvider(
        <NotificationSectionSubPage sectionType="marketing" />,
        buildStore({ marketingConsentDecisionMade: false }),
        NOTIFICATIONS_SETTINGS_SECTION_ROUTES.marketing,
      );

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );

      expect(screen.getByTestId('marketing-consent-sheet')).toBeInTheDocument();
      expect(updatePreference).not.toHaveBeenCalled();
    });

    ['marketing-consent-sheet-cancel', 'marketing-consent-sheet-close'].forEach(
      (dismissTestId) => {
        it(`dismisses marketing consent when ${dismissTestId} is clicked`, () => {
          const updatePreference = renderSection(
            'marketing',
            createMockNotificationPreferences({
              marketing: {
                pushNotificationsEnabled: false,
                inAppNotificationsEnabled: false,
              },
            }),
          );

          fireEvent.click(
            screen.getByTestId('marketing-push-notifications-toggle-input'),
          );
          fireEvent.click(screen.getByTestId(dismissTestId));

          expect(
            screen.queryByTestId('marketing-consent-sheet'),
          ).not.toBeInTheDocument();
          expect(updatePreference).not.toHaveBeenCalled();
        });
      },
    );

    it('dismisses marketing consent when clicking outside the sheet', () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
      );

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );
      fireEvent.mouseDown(document.body);

      expect(
        screen.queryByTestId('marketing-consent-sheet'),
      ).not.toBeInTheDocument();
      expect(updatePreference).not.toHaveBeenCalled();
    });

    describe('while marketing consent is submitting', () => {
      const dismissals: [string, () => void][] = [
        [
          'the header close button is clicked',
          () =>
            fireEvent.click(
              screen.getByTestId('marketing-consent-sheet-close'),
            ),
        ],
        [
          'Escape is pressed',
          () => fireEvent.keyDown(document.body, { key: 'Escape' }),
        ],
        [
          'clicking outside the sheet',
          () => fireEvent.mouseDown(document.body),
        ],
      ];

      // @ts-expect-error This function is missing from the Mocha type definitions
      it.each(dismissals)(
        'keeps the sheet open when %s',
        async (_name: string, dismiss: () => void) => {
          let resolveConsent: () => void = () => undefined;
          jest.mocked(saveMarketingConsent).mockReturnValueOnce(() => {
            return new Promise<void>((resolve) => {
              resolveConsent = () => resolve();
            });
          });
          const updatePreference = renderSection(
            'marketing',
            createMockNotificationPreferences({
              marketing: {
                pushNotificationsEnabled: false,
                inAppNotificationsEnabled: false,
              },
            }),
          );

          fireEvent.click(
            screen.getByTestId('marketing-push-notifications-toggle-input'),
          );
          fireEvent.click(
            screen.getByTestId('marketing-consent-sheet-confirm'),
          );
          await waitFor(() => {
            expect(
              screen.getByTestId('marketing-consent-sheet-confirm'),
            ).toBeDisabled();
          });

          dismiss();

          expect(
            screen.getByTestId('marketing-consent-sheet'),
          ).toBeInTheDocument();

          resolveConsent();
          await waitFor(() => {
            expect(updatePreference).toHaveBeenCalledWith(
              'marketing',
              'pushNotificationsEnabled',
              true,
            );
          });
        },
      );
    });

    it('opts in to marketing and enables only the selected channel', async () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
      );

      fireEvent.click(
        screen.getByTestId('marketing-in-app-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(saveMarketingConsent).toHaveBeenCalledWith(true);
        expect(updatePreference).toHaveBeenCalledWith(
          'marketing',
          'inAppNotificationsEnabled',
          true,
        );
      });
      const backgroundArgs = submitRequestToBackgroundSpy.mock.calls.flatMap(
        (call) => flattenArgs(call),
      );
      expect(backgroundArgs).not.toContain('OAuthService:setMarketingConsent');
      expect(backgroundArgs).not.toContain('OAuthService:getMarketingConsent');
    });

    it('also writes OAuth marketing consent for social login users after AUS consent opt-in succeeds', async () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
        { firstTimeFlowType: FirstTimeFlowType.socialCreate },
      );

      fireEvent.click(
        screen.getByTestId('marketing-in-app-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(saveMarketingConsent).toHaveBeenCalledWith(true);
        expect(submitRequestToBackgroundSpy).toHaveBeenCalledWith(
          'OAuthService:setMarketingConsent',
          [true],
        );
        expect(updatePreference).toHaveBeenCalledWith(
          'marketing',
          'inAppNotificationsEnabled',
          true,
        );
      });
      const backgroundArgs = submitRequestToBackgroundSpy.mock.calls.flatMap(
        (call) => flattenArgs(call),
      );
      expect(backgroundArgs).not.toContain('OAuthService:getMarketingConsent');
    });

    it('still enables the channel and closes the sheet when OAuth consent write fails for social login users', async () => {
      submitRequestToBackgroundSpy.mockImplementation((method) => {
        if (method === 'OAuthService:setMarketingConsent') {
          return Promise.reject(new Error('OAuth unavailable'));
        }
        return Promise.resolve(undefined);
      });

      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
        { firstTimeFlowType: FirstTimeFlowType.socialCreate },
      );

      fireEvent.click(
        screen.getByTestId('marketing-in-app-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(saveMarketingConsent).toHaveBeenCalledWith(true);
        expect(submitRequestToBackgroundSpy).toHaveBeenCalledWith(
          'OAuthService:setMarketingConsent',
          [true],
        );
        expect(updatePreference).toHaveBeenCalledWith(
          'marketing',
          'inAppNotificationsEnabled',
          true,
        );
        expect(
          screen.queryByTestId('marketing-consent-sheet'),
        ).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not write OAuth marketing consent when AUS consent opt-in fails for social login users', async () => {
      jest
        .mocked(saveMarketingConsent)
        .mockReturnValueOnce(() =>
          Promise.reject(new Error('AUS write failed')),
        );
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
        { firstTimeFlowType: FirstTimeFlowType.socialCreate },
      );

      fireEvent.click(
        screen.getByTestId('marketing-in-app-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(
          messages.notificationsSettingsBoxError.message,
        );
      });
      expect(submitRequestToBackgroundSpy).not.toHaveBeenCalledWith(
        'OAuthService:setMarketingConsent',
        expect.anything(),
      );
      expect(updatePreference).not.toHaveBeenCalled();
    });

    it('skips the consent sheet on subsequent channel toggles once consent is saved', async () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
      );

      fireEvent.click(
        screen.getByTestId('marketing-in-app-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(
          screen.queryByTestId('marketing-consent-sheet'),
        ).not.toBeInTheDocument();
      });

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );

      await waitFor(() => {
        expect(updatePreference).toHaveBeenNthCalledWith(
          2,
          'marketing',
          'pushNotificationsEnabled',
          true,
        );
      });
      expect(
        screen.queryByTestId('marketing-consent-sheet'),
      ).not.toBeInTheDocument();
      expect(saveMarketingConsent).toHaveBeenCalledTimes(1);
    });

    it('re-opens the consent sheet when Redux marketing consent flips to false after saving consent', async () => {
      let state = {
        metamask: {
          isNotificationServicesEnabled: true,
          isUpdatingMetamaskNotifications: false,
          isUpdatingMetamaskNotificationsAccount: [],
          marketingConsentDecisionMade: true,
          optedInToMarketing: false,
          subscriptionAccountsSeen: [],
          accountTree: { selectedAccountGroup: '', wallets: {} },
          internalAccounts: { selectedAccount: '', accounts: {} },
        },
      };
      const store = mockStore(() => state);
      jest.mocked(saveMarketingConsent).mockReturnValueOnce((thunkDispatch) => {
        state = {
          metamask: { ...state.metamask, optedInToMarketing: true },
        };
        thunkDispatch({ type: 'SET_MARKETING_CONSENT', value: true });
        return Promise.resolve();
      });
      const updatePreference = jest.fn().mockResolvedValue(undefined);
      jest.mocked(useNotificationPreferences).mockReturnValue({
        preferences: createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
        hasNotificationPreferences: true,
        isLoading: false,
        isUpdatingPreferences: false,
        error: null,
        refetchPreferences: jest.fn(),
        ensurePreferences: jest.fn(),
        markMarketingChannelsOff: jest.fn(),
        updatePreference,
        updatePreferencesSection: jest.fn(),
      });

      renderWithProvider(
        <NotificationSectionSubPage sectionType="marketing" />,
        store,
        NOTIFICATIONS_SETTINGS_SECTION_ROUTES.marketing,
      );

      fireEvent.click(
        screen.getByTestId('marketing-in-app-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(updatePreference).toHaveBeenCalledWith(
          'marketing',
          'inAppNotificationsEnabled',
          true,
        );
        expect(
          screen.queryByTestId('marketing-consent-sheet'),
        ).not.toBeInTheDocument();
      });

      act(() => {
        state = {
          metamask: { ...state.metamask, optedInToMarketing: false },
        };
        store.dispatch({ type: 'SET_MARKETING_CONSENT', value: false });
      });

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );

      expect(screen.getByTestId('marketing-consent-sheet')).toBeInTheDocument();
      expect(updatePreference).toHaveBeenCalledTimes(1);
    });

    it('closes the sheet, surfaces a localized error, and emits analytics once on retry when enabling the channel fails after consent succeeds', async () => {
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
      );
      updatePreference
        .mockRejectedValueOnce(new Error('Could not enable channel'))
        .mockResolvedValue(undefined);

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(
          screen.queryByTestId('marketing-consent-sheet'),
        ).not.toBeInTheDocument();
      });
      expect(saveMarketingConsent).toHaveBeenCalledTimes(1);
      expect(saveMarketingConsent).toHaveBeenCalledWith(true);
      expect(
        screen.getAllByText(messages.notificationsSettingsBoxError.message)
          .length,
      ).toBeGreaterThan(0);
      expect(
        screen.queryByText('Could not enable channel'),
      ).not.toBeInTheDocument();
      expect(mockTrackEvent).not.toHaveBeenCalled();

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );
      await waitFor(() => {
        expect(updatePreference).toHaveBeenCalledTimes(2);
        expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      });
      expect(
        screen.queryByTestId('marketing-consent-sheet'),
      ).not.toBeInTheDocument();
      expect(saveMarketingConsent).toHaveBeenCalledTimes(1);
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
    });

    it('keeps the sheet open with a localized error and permits retry when saving marketing consent fails', async () => {
      jest
        .mocked(saveMarketingConsent)
        .mockReturnValueOnce(() =>
          Promise.reject(new Error('AUS write failed')),
        );
      const updatePreference = renderSection(
        'marketing',
        createMockNotificationPreferences({
          marketing: {
            pushNotificationsEnabled: false,
            inAppNotificationsEnabled: false,
          },
        }),
      );

      fireEvent.click(
        screen.getByTestId('marketing-push-notifications-toggle-input'),
      );
      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(
          messages.notificationsSettingsBoxError.message,
        );
      });
      expect(screen.queryByText('AUS write failed')).not.toBeInTheDocument();
      expect(screen.getByTestId('marketing-consent-sheet')).toBeInTheDocument();
      expect(updatePreference).not.toHaveBeenCalled();
      expect(mockTrackEvent).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));
      await waitFor(() => {
        expect(updatePreference).toHaveBeenCalledTimes(1);
        expect(
          screen.queryByTestId('marketing-consent-sheet'),
        ).not.toBeInTheDocument();
      });
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    });

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each(cases)(
      'displays the $section description above the channel toggles',
      ({ section, preferences, description }: (typeof cases)[number]) => {
        renderSection(section, preferences);

        const descriptionElement = screen.getByText(description);
        const pushToggle = screen.getByTestId(
          `${section}-push-notifications-toggle-input`,
        );
        const inAppToggle = screen.getByTestId(
          `${section}-in-app-notifications-toggle-input`,
        );

        expect(descriptionElement.compareDocumentPosition(pushToggle)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        );
        expect(descriptionElement.compareDocumentPosition(inAppToggle)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        );
      },
    );

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each(cases)(
      'writes the $section in-app and push toggles to their own preference fields',
      ({ section, preferences }: (typeof cases)[number]) => {
        const updatePreference = renderSection(section, preferences);

        fireEvent.click(
          screen.getByTestId(`${section}-in-app-notifications-toggle-input`),
        );
        expect(updatePreference).toHaveBeenCalledWith(
          section,
          'inAppNotificationsEnabled',
          false,
        );

        fireEvent.click(
          screen.getByTestId(`${section}-push-notifications-toggle-input`),
        );
        expect(updatePreference).toHaveBeenCalledWith(
          section,
          'pushNotificationsEnabled',
          false,
        );
      },
    );
  });
});
