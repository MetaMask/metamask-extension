import React, { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { act, renderHook } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import log from 'loglevel';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import { I18nContext } from '../../contexts/i18n';
import * as BackgroundConnection from '../../store/background-connection';
import { useMarketingOptOut } from './useMarketingOptOut';

const mockEnsurePreferences = jest.fn();
const mockMarkMarketingChannelsOff = jest.fn();
const mockRefetchPreferences = jest.fn();
const mockListNotifications = jest.fn();
const mockMessengerCall = jest.fn();

jest.mock(
  '../../contexts/metamask-notifications/metamask-notifications',
  () => ({
    useMetamaskNotificationsContext: () => ({
      listNotifications: mockListNotifications,
    }),
  }),
);

jest.mock('./useNotificationPreferences', () => ({
  useNotificationPreferences: () => ({
    ensurePreferences: mockEnsurePreferences,
    markMarketingChannelsOff: mockMarkMarketingChannelsOff,
    refetchPreferences: mockRefetchPreferences,
  }),
}));

const mockStore = configureMockStore([thunk]);

const flattenArgs = (value: unknown): unknown[] =>
  Array.isArray(value) ? value.flatMap(flattenArgs) : [value];

const backgroundConnectionMock = new Proxy(
  {},
  {
    get: (_target, method) => {
      if (method === 'messengerCall') {
        return mockMessengerCall;
      }
      if (method === 'getState') {
        return jest.fn((cb) => cb(null, {}));
      }
      return jest.fn((...args) => {
        const callback = args[args.length - 1];
        if (typeof callback === 'function') {
          callback(null, undefined);
        }
        return Promise.resolve(undefined);
      });
    },
  },
);

const renderOptOutHook = (onOptedOut = jest.fn()) => {
  const store = mockStore({
    metamask: {
      isSignedIn: true,
      marketingConsentDecisionMade: true,
      optedInToMarketing: true,
    },
  });
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <Provider store={store}>
      <I18nContext.Provider
        value={(key: string) =>
          (messages as Record<string, { message?: string }>)[key]?.message ??
          key
        }
      >
        {children}
      </I18nContext.Provider>
    </Provider>
  );

  return renderHook(() => useMarketingOptOut({ onOptedOut }), { wrapper });
};

describe('useMarketingOptOut', () => {
  let submitRequestToBackgroundSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(log, 'error').mockImplementation(() => undefined);
    submitRequestToBackgroundSpy = jest.spyOn(
      BackgroundConnection,
      'submitRequestToBackground',
    );
    BackgroundConnection.setBackgroundConnection(
      backgroundConnectionMock as never,
    );
    mockMessengerCall.mockImplementation(
      (_method: string, _args: unknown[], cb?: (err: unknown) => void) => {
        if (typeof cb === 'function') {
          cb(null);
        }
        return Promise.resolve(undefined);
      },
    );
    mockEnsurePreferences.mockResolvedValue({
      marketing: {
        pushNotificationsEnabled: true,
        inAppNotificationsEnabled: false,
      },
    });
    mockRefetchPreferences.mockResolvedValue({});
  });

  afterEach(() => {
    submitRequestToBackgroundSpy.mockRestore();
    jest.restoreAllMocks();
  });

  it('saves opt-out consent via MarketingConsentSyncService without calling OAuth consent APIs', async () => {
    const onOptedOut = jest.fn();
    const { result } = renderOptOutHook(onOptedOut);

    await act(async () => {
      const opened = await result.current.requestOptOut();
      expect(opened).toBe(true);
    });

    expect(result.current.sheetProps.isOpen).toBe(true);

    await act(async () => {
      await result.current.sheetProps.onConfirm();
    });

    expect(submitRequestToBackgroundSpy).toHaveBeenCalledWith('messengerCall', [
      'MarketingConsentSyncService:setMarketingConsent',
      [false],
    ]);
    const backgroundArgs = submitRequestToBackgroundSpy.mock.calls.flatMap(
      (call) => flattenArgs(call),
    );
    expect(backgroundArgs).not.toContain('OAuthService:setMarketingConsent');
    expect(backgroundArgs).not.toContain('OAuthService:getMarketingConsent');
    expect(mockMarkMarketingChannelsOff).toHaveBeenCalledTimes(1);
    expect(mockRefetchPreferences).toHaveBeenCalledTimes(1);
    expect(mockListNotifications).toHaveBeenCalledTimes(1);
    expect(onOptedOut).toHaveBeenCalledTimes(1);
    expect(result.current.sheetProps.isOpen).toBe(false);
    expect(result.current.sheetProps.error).toBeNull();
  });

  it('surfaces a localized error without rolling back consent when saving opt-out fails', async () => {
    mockMessengerCall.mockImplementationOnce(
      (_method: string, _args: unknown[], cb?: (err: unknown) => void) => {
        const error = new Error('AUS unavailable');
        if (typeof cb === 'function') {
          cb(error);
          return undefined;
        }
        return Promise.reject(error);
      },
    );

    const onOptedOut = jest.fn();
    const { result } = renderOptOutHook(onOptedOut);

    await act(async () => {
      await result.current.requestOptOut();
    });

    await act(async () => {
      await result.current.sheetProps.onConfirm();
    });

    expect(result.current.sheetProps.isOpen).toBe(true);
    expect(result.current.sheetProps.error).toBe(
      messages.notificationsSettingsBoxError.message,
    );
    expect(mockMarkMarketingChannelsOff).not.toHaveBeenCalled();
    expect(onOptedOut).not.toHaveBeenCalled();
    expect(submitRequestToBackgroundSpy).not.toHaveBeenCalledWith(
      'messengerCall',
      ['MarketingConsentSyncService:setMarketingConsent', [true]],
    );
  });
});
