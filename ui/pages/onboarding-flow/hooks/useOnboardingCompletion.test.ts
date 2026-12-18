import { act, waitFor } from '@testing-library/react';
import { describe, it } from '@jest/globals';
import { initialState as initialRewardsMoneyState } from '#ui/ducks/rewards-money';
import { FirstTimeFlowType } from '../../../../shared/constants/onboarding';
import { MetaMetricsEventName } from '../../../../shared/constants/metametrics';
import {
  DEFAULT_ROUTE,
  DEEP_LINK_ROUTE,
} from '../../../helpers/constants/routes';
import {
  type DeferredDeepLinkRoute,
  DeferredDeepLinkRouteType,
} from '../../../../shared/lib/deep-links/types';
import * as deepLinkUtils from '../../../../shared/lib/deep-links/utils';
import {
  INVALID,
  MISSING,
  VALID,
} from '../../../../shared/lib/deep-links/verify';
import * as useSidePanelEnabledHook from '../../../hooks/useSidePanelEnabled';
import { setBackgroundConnection } from '../../../store/background-connection';
import { renderHookWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { useOnboardingCompletion } from './useOnboardingCompletion';

const mockTrackEvent = jest.fn().mockResolvedValue(undefined);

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

const mockUseNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
  };
});

jest.mock('webextension-polyfill', () => ({
  tabs: {
    query: jest.fn(),
  },
  sidePanel: {
    open: jest.fn(),
    onClosed: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
    },
  },
}));

Object.assign(globalThis, {
  chrome: jest.requireMock('webextension-polyfill'),
});

jest.mock('../../../../shared/lib/deep-links/utils');
jest.mock('../../../hooks/useSidePanelEnabled');

const mockGetIsBasicFunctionalityConsolidationEnabledInBuild = jest.fn(
  () => false,
);
jest.mock('../../../../shared/lib/environment', () => ({
  ...jest.requireActual('../../../../shared/lib/environment'),
  getIsBasicFunctionalityConsolidationEnabledInBuild: () =>
    mockGetIsBasicFunctionalityConsolidationEnabledInBuild(),
}));

const mockRemoveDeferredDeepLink = jest.fn().mockResolvedValue(undefined);
const mockSetIsBackupAndSyncFeatureEnabled = jest
  .fn()
  .mockResolvedValue(undefined);
const mockToggleExternalServices = jest.fn().mockResolvedValue(undefined);
const mockToggleBasicFunctionality = jest.fn().mockResolvedValue(undefined);
const mockSetPreference = jest.fn().mockResolvedValue(undefined);
const mockSetUseMultiAccountBalanceChecker = jest
  .fn()
  .mockResolvedValue(undefined);
const mockSetUseTokenDetection = jest.fn().mockResolvedValue(undefined);
const mockSetUseCurrencyRateCheck = jest.fn().mockResolvedValue(undefined);
const mockSetUseAddressBarEnsResolution = jest
  .fn()
  .mockResolvedValue(undefined);
const mockSetUsePhishDetect = jest.fn().mockResolvedValue(undefined);
const mockSetOpenSeaEnabled = jest.fn().mockResolvedValue(undefined);
const mockSetUseNftDetection = jest.fn().mockResolvedValue(undefined);
const mockSetUseSafeChainsListValidation = jest
  .fn()
  .mockResolvedValue(undefined);
const mockSetHasSeenOnboardingCompletionPage = jest
  .fn()
  .mockResolvedValue(undefined);
const mockCompleteOnboarding = jest.fn().mockResolvedValue(true);
const messengerCallMock = jest.fn(
  (actionType: string, args: unknown[] = []) => {
    switch (actionType) {
      case 'AppStateController:removeDeferredDeepLink':
        return mockRemoveDeferredDeepLink(...args);
      case 'UserStorageController:setIsBackupAndSyncFeatureEnabled':
        return mockSetIsBackupAndSyncFeatureEnabled(...args);
      case 'LegacyBackgroundApiService:toggleExternalServices':
        return mockToggleExternalServices(...args);
      case 'PreferencesController:toggleBasicFunctionality':
        return mockToggleBasicFunctionality(...args);
      case 'PreferencesController:setPreference':
        return mockSetPreference(...args);
      case 'PreferencesController:setUseMultiAccountBalanceChecker':
        return mockSetUseMultiAccountBalanceChecker(...args);
      case 'PreferencesController:setUseTokenDetection':
        return mockSetUseTokenDetection(...args);
      case 'PreferencesController:setUseCurrencyRateCheck':
        return mockSetUseCurrencyRateCheck(...args);
      case 'PreferencesController:setUseAddressBarEnsResolution':
        return mockSetUseAddressBarEnsResolution(...args);
      case 'PreferencesController:setUsePhishDetect':
        return mockSetUsePhishDetect(...args);
      case 'PreferencesController:setOpenSeaEnabled':
        return mockSetOpenSeaEnabled(...args);
      case 'PreferencesController:setUseNftDetection':
        return mockSetUseNftDetection(...args);
      case 'PreferencesController:setUseSafeChainsListValidation':
        return mockSetUseSafeChainsListValidation(...args);
      case 'OnboardingController:setHasSeenOnboardingCompletionPage':
        return mockSetHasSeenOnboardingCompletionPage(...args);
      case 'OnboardingController:completeOnboarding':
        return mockCompleteOnboarding(...args);
      default:
        return Promise.resolve(undefined);
    }
  },
);

describe('useOnboardingCompletion', () => {
  const mockState = {
    metamask: {
      internalAccounts: {
        accounts: {
          accountId: {
            address: '0x0000000000000000000000000000000000000000',
            metadata: {
              keyring: {
                type: 'HD Key Tree',
                accounts: ['0x0000000000000000000000000000000000000000'],
              },
            },
          },
        },
        selectedAccount: 'accountId',
      },
      keyrings: [
        {
          type: 'HD Key Tree',
          accounts: ['0x0000000000000000000000000000000000000000'],
        },
      ],
      firstTimeFlowType: FirstTimeFlowType.create,
      seedPhraseBackedUp: true,
      isInitialized: true,
      isUnlocked: true,
      completedOnboarding: false,
      hasSeenOnboardingCompletionPage: false,
      deferredDeepLink: null,
      useTokenDetection: true,
      useCurrencyRateCheck: true,
      useAddressBarEnsResolution: true,
      usePhishDetect: true,
      openSeaEnabled: true,
      useNftDetection: true,
      useSafeChainsListValidation: true,
    },
    appState: {
      externalServicesOnboardingToggleState: true,
      backupAndSyncOnboardingToggleState: true,
    },
  };

  let windowOpenSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetIsBasicFunctionalityConsolidationEnabledInBuild.mockReturnValue(
      false,
    );
    mockUseNavigate.mockClear();
    setBackgroundConnection({
      getStatePatches: jest.fn().mockResolvedValue([]),
      messengerCall: messengerCallMock,
    } as never);
    (useSidePanelEnabledHook.useSidePanelEnabled as jest.Mock).mockReturnValue(
      false,
    );
    (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue(
      null,
    );
    windowOpenSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
  });

  afterEach(() => {
    windowOpenSpy.mockRestore();
  });

  it('marks the onboarding completion page as seen', async () => {
    const { result } = renderHookWithProvider(
      () => useOnboardingCompletion(),
      mockState,
    );

    act(() => {
      result.current.markCompletionPageSeen();
    });

    await waitFor(() => {
      expect(mockSetHasSeenOnboardingCompletionPage).toHaveBeenCalledWith(true);
    });
  });

  it('does not mark the onboarding completion page as seen when already seen', () => {
    const { result } = renderHookWithProvider(() => useOnboardingCompletion(), {
      ...mockState,
      metamask: {
        ...mockState.metamask,
        hasSeenOnboardingCompletionPage: true,
      },
    });

    act(() => {
      result.current.markCompletionPageSeen();
    });

    expect(mockSetHasSeenOnboardingCompletionPage).not.toHaveBeenCalled();
  });

  it('navigates to the default route on completion', async () => {
    const { result } = renderHookWithProvider(
      () => useOnboardingCompletion(),
      mockState,
    );

    await act(async () => {
      await result.current.completeOnboarding();
    });

    await waitFor(() => {
      expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
    });
  });

  it.each([
    [false, false],
    [true, false],
    [true, true],
  ])(
    'resumes the intended destination (side panel: %s, auto-complete: %s)',
    async (sidePanelEnabled, autoComplete) => {
      jest
        .mocked(useSidePanelEnabledHook.useSidePanelEnabled)
        .mockReturnValue(sidePanelEnabled);
      const browserMock = jest.requireMock('webextension-polyfill');
      browserMock.tabs.query.mockResolvedValue([{ windowId: 1, id: 1 }]);
      const route = '/settings/privacy?a=v#metametrics';
      const { result, store } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          appState: { ...mockState.appState, onboardingRedirect: route },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding(autoComplete);
      });

      expect(mockUseNavigate).toHaveBeenCalledWith(route, { replace: true });
      expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
      expect(store.getState().appState.onboardingRedirect).toBeNull();
    },
  );

  it('does not complete onboarding while the wallet is locked', async () => {
    const { result } = renderHookWithProvider(() => useOnboardingCompletion(), {
      ...mockState,
      metamask: {
        ...mockState.metamask,
        isUnlocked: false,
      },
    });

    await act(async () => {
      await result.current.completeOnboarding();
    });

    expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    expect(mockUseNavigate).not.toHaveBeenCalled();
  });

  it('sets the consolidated Basic Functionality cohort marker when the build flag is enabled', async () => {
    mockGetIsBasicFunctionalityConsolidationEnabledInBuild.mockReturnValue(
      true,
    );
    const { result } = renderHookWithProvider(
      () => useOnboardingCompletion(),
      mockState,
    );

    await act(async () => {
      await result.current.completeOnboarding();
    });

    await waitFor(() => {
      expect(mockSetPreference).toHaveBeenCalledWith(
        'isBasicFunctionalityConsolidatedEnabled',
        true,
      );
      expect(mockToggleBasicFunctionality).toHaveBeenCalledWith(true);
    });
    expect(mockSetUseMultiAccountBalanceChecker).not.toHaveBeenCalled();
  });

  it('forces Basic Functionality on for social-login users when consolidation is enabled', async () => {
    mockGetIsBasicFunctionalityConsolidationEnabledInBuild.mockReturnValue(
      true,
    );
    const { result } = renderHookWithProvider(() => useOnboardingCompletion(), {
      ...mockState,
      metamask: {
        ...mockState.metamask,
        firstTimeFlowType: FirstTimeFlowType.socialCreate,
      },
      appState: {
        ...mockState.appState,
        externalServicesOnboardingToggleState: false,
      },
    });

    await act(async () => {
      await result.current.completeOnboarding();
    });

    await waitFor(() => {
      expect(mockToggleBasicFunctionality).toHaveBeenCalledWith(true);
    });
    expect(mockToggleExternalServices).not.toHaveBeenCalled();
    expect(mockSetUseMultiAccountBalanceChecker).not.toHaveBeenCalled();
  });

  it('uses toggleExternalServices when the Basic Functionality build flag is disabled', async () => {
    const { result } = renderHookWithProvider(
      () => useOnboardingCompletion(),
      mockState,
    );

    await act(async () => {
      await result.current.completeOnboarding();
    });

    await waitFor(() => {
      expect(mockToggleExternalServices).toHaveBeenCalledWith(true, {
        useTokenDetection: true,
        useCurrencyRateCheck: true,
        usePhishDetect: true,
        useAddressBarEnsResolution: true,
        openSeaEnabled: true,
        useNftDetection: true,
        useSafeChainsListValidation: true,
      });
    });
    expect(mockSetPreference).not.toHaveBeenCalled();
    expect(mockSetUseMultiAccountBalanceChecker).not.toHaveBeenCalled();
  });

  describe('onboarding privacy choices', () => {
    it('applies every preference the user turned off in the same toggleExternalServices write', async () => {
      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            useCurrencyRateCheck: false,
            useAddressBarEnsResolution: false,
            usePhishDetect: false,
            openSeaEnabled: false,
            useNftDetection: false,
            useSafeChainsListValidation: false,
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockToggleExternalServices).toHaveBeenCalledWith(true, {
          useTokenDetection: true,
          useCurrencyRateCheck: false,
          usePhishDetect: false,
          useAddressBarEnsResolution: false,
          openSeaEnabled: false,
          useNftDetection: false,
          useSafeChainsListValidation: false,
        });
      });
      expect(mockSetUseCurrencyRateCheck).not.toHaveBeenCalled();
      expect(mockSetUseAddressBarEnsResolution).not.toHaveBeenCalled();
      expect(mockSetUsePhishDetect).not.toHaveBeenCalled();
      expect(mockSetOpenSeaEnabled).not.toHaveBeenCalled();
      expect(mockSetUseNftDetection).not.toHaveBeenCalled();
      expect(mockSetUseSafeChainsListValidation).not.toHaveBeenCalled();
      expect(mockSetUseTokenDetection).not.toHaveBeenCalled();
    });

    it('does not follow that write with individual preference restores', async () => {
      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            useCurrencyRateCheck: false,
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockToggleExternalServices).toHaveBeenCalledWith(true, {
          useTokenDetection: true,
          useCurrencyRateCheck: false,
          usePhishDetect: true,
          useAddressBarEnsResolution: true,
          openSeaEnabled: true,
          useNftDetection: true,
          useSafeChainsListValidation: true,
        });
      });
      expect(mockSetUseCurrencyRateCheck).not.toHaveBeenCalled();
      expect(mockSetUseTokenDetection).not.toHaveBeenCalled();
    });

    it('does not pass owned preferences when Basic Functionality is turned off', async () => {
      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            useCurrencyRateCheck: false,
            usePhishDetect: false,
          },
          appState: {
            ...mockState.appState,
            externalServicesOnboardingToggleState: false,
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockToggleExternalServices).toHaveBeenCalledWith(false);
      });
      expect(mockSetUseCurrencyRateCheck).not.toHaveBeenCalled();
      expect(mockSetUsePhishDetect).not.toHaveBeenCalled();
    });

    it('leaves the consolidated path to own them', async () => {
      mockGetIsBasicFunctionalityConsolidationEnabledInBuild.mockReturnValue(
        true,
      );
      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            useCurrencyRateCheck: false,
            usePhishDetect: false,
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockToggleBasicFunctionality).toHaveBeenCalledWith(true);
      });
      expect(mockSetUseCurrencyRateCheck).not.toHaveBeenCalled();
      expect(mockSetUsePhishDetect).not.toHaveBeenCalled();
    });
  });

  it('allows retrying completion after a failed attempt', async () => {
    mockCompleteOnboarding
      .mockRejectedValueOnce(new Error('completion failed'))
      .mockResolvedValueOnce(true);

    const route = '/settings/privacy?a=v#metametrics';
    const { result, store } = renderHookWithProvider(
      () => useOnboardingCompletion(),
      {
        ...mockState,
        appState: { ...mockState.appState, onboardingRedirect: route },
      },
    );

    await act(async () => {
      await expect(result.current.completeOnboarding()).rejects.toThrow(
        'completion failed',
      );
    });
    expect(store.getState().appState.onboardingRedirect).toBe(route);

    await act(async () => {
      await result.current.completeOnboarding();
    });

    await waitFor(() => {
      expect(mockCompleteOnboarding).toHaveBeenCalledTimes(2);
      expect(mockUseNavigate).toHaveBeenCalledWith(route, { replace: true });
      expect(store.getState().appState.onboardingRedirect).toBeNull();
    });
  });

  describe('Backup & Sync onboarding intent', () => {
    it('disables the backup & sync main feature on completion when the onboarding flag is off', async () => {
      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          appState: {
            ...mockState.appState,
            backupAndSyncOnboardingToggleState: false,
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockSetIsBackupAndSyncFeatureEnabled).toHaveBeenCalledWith(
          'main',
          false,
        );
      });
      expect(mockSetIsBackupAndSyncFeatureEnabled).toHaveBeenCalledTimes(1);
    });

    it('does not call the backup & sync controller on completion when the onboarding flag is on (default)', async () => {
      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        mockState,
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
      });
      expect(mockSetIsBackupAndSyncFeatureEnabled).not.toHaveBeenCalled();
    });
  });

  describe('Deferred Deep Link - Side Panel Enabled', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      mockUseNavigate.mockClear();
      (
        useSidePanelEnabledHook.useSidePanelEnabled as jest.Mock
      ).mockReturnValue(true);
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue(
        null,
      );
    });

    it('opens side panel and redirects to external URL with _self target when deferred deep link has Redirect type', async () => {
      const externalUrl = 'https://external-app.com/callback';
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Redirect,
        url: externalUrl,
        signature: VALID,
      });

      const mockAssign = jest.fn();
      Object.defineProperty(window, 'location', {
        value: {
          assign: mockAssign,
        },
        writable: true,
      });

      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl:
                'https://example.com/deferred?redirectTo=https://external-app.com/callback',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).toHaveBeenCalledWith({
          windowId: 1,
        });
        expect(mockAssign).toHaveBeenCalledWith(externalUrl);
        expect(mockRemoveDeferredDeepLink).toHaveBeenCalled();
      });
    });

    it('enables side panel as default and navigates home when auto-completing without a user gesture', async () => {
      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        mockState,
      );

      await act(async () => {
        await result.current.completeOnboarding(true);
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
        expect(mockSetPreference).toHaveBeenCalledWith(
          'useSidePanelAsDefault',
          true,
        );
        expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
      });
    });

    it('uses popup redirect handling when auto-completing with a Redirect deferred deep link', async () => {
      const externalUrl = 'https://external-app.com/callback';
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Redirect,
        url: externalUrl,
        signature: VALID,
      });

      const mockAssign = jest.fn();
      Object.defineProperty(window, 'location', {
        value: {
          assign: mockAssign,
        },
        writable: true,
      });

      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://link.metamask.io/buy',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding(true);
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
        expect(mockAssign).not.toHaveBeenCalled();
        expect(windowOpenSpy).toHaveBeenCalledWith(externalUrl, '_blank');
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
        expect(mockRemoveDeferredDeepLink).toHaveBeenCalled();
        expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
      });
    });

    it('falls through to popup completion when opening the side panel fails', async () => {
      const browserMock = jest.requireMock('webextension-polyfill');
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockRejectedValue(
        new Error(
          '`sidePanel.open()` may only be called in response to a user gesture.',
        ),
      );

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        mockState,
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockSetPreference).not.toHaveBeenCalledWith(
          'useSidePanelAsDefault',
          true,
        );
        expect(mockCompleteOnboarding).toHaveBeenCalled();
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
      });
      consoleErrorSpy.mockRestore();
    });

    it('falls through to popup completion when no active tabs are found', async () => {
      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([]);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        mockState,
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
        expect(mockCompleteOnboarding).toHaveBeenCalled();
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
      });
    });

    it('skips side panel opening when deferred deep link with Navigate type is present', async () => {
      const testRoute = '/home';
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Navigate,
        route: testRoute,
        signature: VALID,
      });

      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://example.com/deferred?path=/home',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
        expect(mockUseNavigate).toHaveBeenCalledWith(testRoute);
        expect(mockRemoveDeferredDeepLink).toHaveBeenCalled();
      });
    });

    it('opens side panel when deferred deep link route result is null', async () => {
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue(
        null,
      );

      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now() - 2 * 60 * 60 * 1000,
              originalUrl: 'https://example.com/deferred',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).toHaveBeenCalledWith({
          windowId: 1,
        });
        expect(mockUseNavigate).not.toHaveBeenCalled();
      });
    });

    it('skips side panel opening and navigates to interstitial page for Interstitial type (unsigned/invalid signature)', async () => {
      const urlPathAndQuery = '/swap?amount=100';
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Interstitial,
        urlPathAndQuery,
        signature: INVALID,
      });
      (deepLinkUtils.buildInterstitialRoute as jest.Mock).mockReturnValue(
        `${DEEP_LINK_ROUTE}?u=%2Fswap%3Famount%3D100`,
      );

      const browserMock = jest.requireMock('webextension-polyfill');
      (browserMock.tabs.query as jest.Mock).mockResolvedValue([
        { windowId: 1, id: 1 },
      ]);
      (browserMock.sidePanel.open as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://link.metamask.io/swap?amount=100',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
        expect(deepLinkUtils.buildInterstitialRoute).toHaveBeenCalledWith(
          urlPathAndQuery,
        );
        expect(mockUseNavigate).toHaveBeenCalledWith(
          `${DEEP_LINK_ROUTE}?u=%2Fswap%3Famount%3D100`,
        );
        expect(mockRemoveDeferredDeepLink).toHaveBeenCalled();
      });
    });
  });

  describe('Deferred Deep Link - Side Panel Disabled', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      mockUseNavigate.mockClear();
      (
        useSidePanelEnabledHook.useSidePanelEnabled as jest.Mock
      ).mockReturnValue(false);
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue(
        null,
      );
    });

    it('redirects to external URL with _blank target when deferred deep link has Redirect type and side panel is disabled', async () => {
      const externalUrl = 'https://external-app.com/callback';
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Redirect,
        url: externalUrl,
        signature: VALID,
      });

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://link.metamask.io/buy',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(windowOpenSpy).toHaveBeenCalledWith(externalUrl, '_blank');
        expect(mockRemoveDeferredDeepLink).toHaveBeenCalled();
      });
    });

    it('navigates to internal route when deferred deep link has Navigate type and side panel is disabled', async () => {
      const testRoute = '/swap';
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Navigate,
        route: testRoute,
        signature: VALID,
      });

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://link.metamask.io/swap',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockUseNavigate).toHaveBeenCalledWith(testRoute);
        expect(mockRemoveDeferredDeepLink).toHaveBeenCalled();
      });
    });

    it('waits for deep link tracking before navigating', async () => {
      let resolveTrackEvent: () => void = () => undefined;
      mockTrackEvent.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveTrackEvent = resolve;
        }),
      );
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Navigate,
        route: '/swap',
        signature: VALID,
      });

      const { result, store } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            completedOnboarding: true,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://link.metamask.io/swap?ref=abc123',
            },
          },
        },
      );

      let completionPromise!: Promise<void>;
      act(() => {
        completionPromise = result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      });
      expect(store.getState().rewardsMoney.pendingReferralCode).toBe('ABC123');
      const [event] = mockTrackEvent.mock.calls[0];
      expect(event.name).toBe('Deep Link Used');
      expect(event.properties.referral_code).toBe('ABC123');
      expect(mockUseNavigate).not.toHaveBeenCalled();

      await act(async () => {
        resolveTrackEvent();
        await completionPromise;
      });

      expect(mockUseNavigate).toHaveBeenCalledWith('/swap');
    });

    it('leaves a deferred QR referral on the route instead of opening an invite', async () => {
      const route = '/rewards?ref=ABC123';
      jest.mocked(deepLinkUtils.getDeferredDeepLinkRoute).mockResolvedValue({
        type: DeferredDeepLinkRouteType.Navigate,
        route,
        referralTarget: 'route',
        signature: VALID,
      });
      const { result, store } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now(),
              originalUrl: 'https://link.metamask.io/rewards?ref=abc123',
            },
          },
        },
      );

      await act(async () => result.current.completeOnboarding());

      expect(mockUseNavigate).toHaveBeenCalledWith(route);
      expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
    });

    it('navigates to DEFAULT_ROUTE when deferred deep link result is null and side panel is disabled', async () => {
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue(
        null,
      );

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: {
              createdAt: Date.now() - 2 * 60 * 60 * 1000,
              originalUrl: 'https://link.metamask.io/swap',
            },
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
      });
    });

    it('navigates to DEFAULT_ROUTE when no deferred deep link is available and side panel is disabled', async () => {
      (deepLinkUtils.getDeferredDeepLinkRoute as jest.Mock).mockResolvedValue(
        null,
      );

      const { result } = renderHookWithProvider(
        () => useOnboardingCompletion(),
        {
          ...mockState,
          metamask: {
            ...mockState.metamask,
            deferredDeepLink: null,
          },
        },
      );

      await act(async () => {
        await result.current.completeOnboarding();
      });

      await waitFor(() => {
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE);
      });
    });
  });

  describe.each([
    [false, false],
    [true, false],
    [true, true],
  ])(
    'Direct link after install (side panel: %s, auto-complete: %s)',
    (sidePanelEnabled, autoComplete) => {
      it.each(['', '?ref=???', '?ref=def456'])(
        'preserves the direct referral when the deferred link has query "%s"',
        async (referralQuery) => {
          jest
            .mocked(useSidePanelEnabledHook.useSidePanelEnabled)
            .mockReturnValue(sidePanelEnabled);
          jest
            .mocked(deepLinkUtils.getDeferredDeepLinkRoute)
            .mockResolvedValue({
              type: DeferredDeepLinkRouteType.Navigate,
              route: '/swap',
              signature: VALID,
            });
          const browserMock = jest.requireMock('webextension-polyfill');
          browserMock.tabs.query.mockResolvedValue([{ windowId: 1, id: 1 }]);
          const directRoute = '/settings/privacy';

          const { result, store } = renderHookWithProvider(
            () => useOnboardingCompletion(),
            {
              ...mockState,
              appState: {
                ...mockState.appState,
                onboardingRedirect: directRoute,
              },
              rewardsMoney: {
                ...initialRewardsMoneyState,
                pendingReferralCode: 'ABC123',
              },
              metamask: {
                ...mockState.metamask,
                deferredDeepLink: {
                  createdAt: Date.now(),
                  originalUrl: `https://link.metamask.io/swap${referralQuery}`,
                },
              },
            },
          );

          await act(async () => {
            await result.current.completeOnboarding(autoComplete);
          });

          expect(store.getState().rewardsMoney.pendingReferralCode).toBe(
            'ABC123',
          );
          expect(mockUseNavigate).toHaveBeenCalledWith(directRoute, {
            replace: true,
          });
        },
      );

      it.each([
        {
          type: DeferredDeepLinkRouteType.Navigate,
          route: '/swap',
          signature: VALID,
        },
        {
          type: DeferredDeepLinkRouteType.Redirect,
          url: 'https://example.com/callback',
          signature: VALID,
        },
        {
          type: DeferredDeepLinkRouteType.Interstitial,
          urlPathAndQuery: '/swap?amount=100',
          signature: INVALID,
        },
      ] satisfies NonNullable<DeferredDeepLinkRoute>[])(
        'resumes the direct destination and retains deferred attribution for $type',
        async (deferredRoute) => {
          jest
            .mocked(useSidePanelEnabledHook.useSidePanelEnabled)
            .mockReturnValue(sidePanelEnabled);
          jest
            .mocked(deepLinkUtils.getDeferredDeepLinkRoute)
            .mockResolvedValue(deferredRoute);
          const browserMock = jest.requireMock('webextension-polyfill');
          browserMock.tabs.query.mockResolvedValue([{ windowId: 1, id: 1 }]);
          const directRoute = '/settings/privacy?a=v#metametrics';

          const { result, store } = renderHookWithProvider(
            () => useOnboardingCompletion(),
            {
              ...mockState,
              appState: {
                ...mockState.appState,
                onboardingRedirect: directRoute,
              },
              metamask: {
                ...mockState.metamask,
                deferredDeepLink: {
                  createdAt: Date.now(),
                  originalUrl:
                    'https://link.metamask.io/swap?attributionId=install-123&utm_source=campaign&ref=INSTALL',
                },
              },
            },
          );

          await act(async () => {
            await result.current.completeOnboarding(autoComplete);
          });

          expect(mockUseNavigate).toHaveBeenCalledTimes(1);
          expect(mockUseNavigate).toHaveBeenCalledWith(directRoute, {
            replace: true,
          });
          expect(windowOpenSpy).not.toHaveBeenCalled();
          expect(deepLinkUtils.buildInterstitialRoute).not.toHaveBeenCalled();
          expect(browserMock.sidePanel.open).not.toHaveBeenCalled();
          expect(mockRemoveDeferredDeepLink).toHaveBeenCalledTimes(1);
          expect(store.getState().appState.onboardingRedirect).toBeNull();
          expect(store.getState().rewardsMoney.pendingReferralCode).toBeNull();
          const deferredEvents = mockTrackEvent.mock.calls.filter(
            ([event]) => event.name === MetaMetricsEventName.DeepLinkUsed,
          );
          expect(deferredEvents).toHaveLength(1);
          expect(deferredEvents[0][0]).toEqual(
            expect.objectContaining({
              properties: expect.objectContaining({
                route: '/swap',
                signature: deferredRoute.signature,
                // eslint-disable-next-line @typescript-eslint/naming-convention -- analytics properties
                attribution_id: 'install-123',
                // eslint-disable-next-line @typescript-eslint/naming-convention -- analytics properties
                utm_source: 'campaign',
              }),
            }),
          );
        },
      );
    },
  );
});
