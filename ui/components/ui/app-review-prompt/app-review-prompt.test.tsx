import React, { StrictMode } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import {
  AppReviewPromptOutcome,
  AppReviewTrigger,
} from '@metamask-previews/app-review-controller';
import configureStore from '../../../store/store';
import { AppReviewStore } from '../../../../shared/constants/app-review';
import { toast } from '../toast/toast';
import { AppReviewPrompt } from './app-review-prompt';

const mockClaimPromptSlot = jest.fn();
const mockReleasePromptSlot = jest.fn();
const mockRecordPromptShown = jest.fn();
const mockRecordPromptOutcome = jest.fn();
const mockSubscribeToStateChange = jest.fn();
const mockUnsubscribe = jest.fn();
const mockTrackEvent = jest.fn();
const interactionTypeProperty = 'interaction_type';

jest.mock('../../../hooks/useAppReview', () => ({
  useAppReview: () => ({
    claimPromptSlot: mockClaimPromptSlot,
    releasePromptSlot: mockReleasePromptSlot,
    recordPromptShown: mockRecordPromptShown,
    recordPromptOutcome: mockRecordPromptOutcome,
    subscribeToStateChange: mockSubscribeToStateChange,
  }),
}));

jest.mock('../../../hooks/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: (name: string) => ({
      addCategory: () => ({
        addProperties: (props: Record<string, unknown>) => ({
          build: () => ({ name, props }),
        }),
      }),
    }),
  }),
}));

jest.mock('../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string, args?: string[]) =>
    args ? `${key}:${args.join(',')}` : key,
}));

jest.mock('../toast/toast', () => ({
  ToastContent: jest.fn(() => null),
  toast: {
    success: jest.fn(),
    dismiss: jest.fn(),
  },
}));

jest.mock('../../app/toast-master/selectors', () => {
  const actual = jest.requireActual('../../app/toast-master/selectors');
  return {
    ...actual,
    selectIsShieldPausedToastVisible: () => false,
    selectIsShieldEndingToastVisible: () => false,
  };
});

jest.mock('../../../selectors', () => ({
  getConsentDecisionMade: () => true,
  getOptedIn: () => true,
  getUseExternalServices: () => true,
}));

describe('AppReviewPrompt', () => {
  const createState = (overrides = {}) => ({
    metamask: {
      isUnlocked: true,
      useExternalServices: true,
      analytics: {
        optedIn: true,
        consentDecisionMade: true,
      },
      seedPhraseBackedUp: true,
      onboardingDate: 1_000_000,
      ...overrides,
    },
    appState: {
      showStorageErrorToast: false,
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUnsubscribe.mockResolvedValue(undefined);
    mockSubscribeToStateChange.mockResolvedValue(mockUnsubscribe);
    global.platform = {
      openTab: jest.fn(),
    } as unknown as typeof global.platform;
  });

  it('fetches eligible prompt, marks shown on display, and records outcome on Rate', async () => {
    const prompt = {
      trigger: AppReviewTrigger.SwapConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot.mockResolvedValue(prompt);

    const store = configureStore(createState());
    render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    expect(mockClaimPromptSlot).toHaveBeenCalledWith(1_000_000);
    expect(mockRecordPromptShown).toHaveBeenCalledTimes(1);
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'App Review Prompt Viewed',
      }),
    );

    const [toastElement] = (toast.success as jest.Mock).mock.calls[0];
    await toastElement.props.onActionClick();

    expect(mockRecordPromptShown).toHaveBeenCalledTimes(1);
    expect(mockRecordPromptOutcome).toHaveBeenCalledWith(
      AppReviewPromptOutcome.Rated,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'App Review Prompt Interacted',
        props: expect.objectContaining({
          [interactionTypeProperty]: AppReviewPromptOutcome.Rated,
        }),
      }),
    );
    expect(global.platform.openTab).toHaveBeenCalledWith({
      url: prompt.reviewUrl,
    });
  });

  it('ignores duplicate rapid Rate clicks', async () => {
    const prompt = {
      trigger: AppReviewTrigger.SwapConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot.mockResolvedValue(prompt);

    const store = configureStore(createState());
    render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    const [toastElement] = (toast.success as jest.Mock).mock.calls[0];
    await Promise.all([
      toastElement.props.onActionClick(),
      toastElement.props.onActionClick(),
    ]);

    expect(mockRecordPromptOutcome).toHaveBeenCalledTimes(1);
    expect(global.platform.openTab).toHaveBeenCalledTimes(1);
  });

  it('records outcome on dismiss', async () => {
    const prompt = {
      trigger: AppReviewTrigger.SwapConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot.mockResolvedValue(prompt);

    const store = configureStore(createState());
    render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    const toastOptions = (toast.success as jest.Mock).mock.calls[0][1] as {
      onClose: () => Promise<void>;
    };
    await toastOptions.onClose();

    expect(mockRecordPromptShown).toHaveBeenCalledTimes(1);
    expect(mockRecordPromptOutcome).toHaveBeenCalledWith(
      AppReviewPromptOutcome.Dismissed,
    );
  });

  it('shows toast once under StrictMode and marks shown once', async () => {
    const prompt = {
      trigger: AppReviewTrigger.SendConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot.mockResolvedValue(prompt);

    const store = configureStore(createState());
    render(
      <StrictMode>
        <Provider store={store}>
          <AppReviewPrompt />
        </Provider>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    expect(mockRecordPromptShown).toHaveBeenCalledTimes(1);
    expect(mockRecordPromptOutcome).not.toHaveBeenCalled();
  });

  it('does not show toast when SRP is not backed up', async () => {
    const store = configureStore(createState({ seedPhraseBackedUp: false }));
    render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(mockClaimPromptSlot).not.toHaveBeenCalled();
    });
    expect(mockRecordPromptShown).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('dismisses an open toast when a higher-priority toast becomes active', async () => {
    const prompt = {
      trigger: AppReviewTrigger.SwapConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot.mockResolvedValue(prompt);

    const store = configureStore(
      createState({
        completedOnboarding: true,
        storageWriteErrorType: null,
      }),
    );
    render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      store.dispatch({
        type: 'UPDATE_METAMASK_STATE',
        value: {
          storageWriteErrorType: 'default',
        },
      });
    });

    await waitFor(() => {
      expect(toast.dismiss).toHaveBeenCalledWith('app-review-prompt');
    });
    expect(mockRecordPromptOutcome).not.toHaveBeenCalled();
  });

  it('re-checks eligibility and shows toast when pendingTrigger arrives while already on Home', async () => {
    let stateChangeListener:
      | ((state: {
          pendingTrigger: {
            trigger: AppReviewTrigger;
            createdAt: number;
          } | null;
        }) => void)
      | undefined;

    mockSubscribeToStateChange.mockImplementation(async (listener) => {
      stateChangeListener = listener;
      return mockUnsubscribe;
    });

    const prompt = {
      trigger: AppReviewTrigger.SendConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(prompt);

    const store = configureStore(createState());
    const { unmount } = render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(mockClaimPromptSlot).toHaveBeenCalledTimes(1);
    });
    expect(toast.success).not.toHaveBeenCalled();

    await act(async () => {
      stateChangeListener?.({
        pendingTrigger: {
          trigger: AppReviewTrigger.SendConfirmed,
          createdAt: Date.now(),
        },
      });
    });

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });
    expect(mockRecordPromptShown).toHaveBeenCalledTimes(1);

    unmount();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(mockReleasePromptSlot).toHaveBeenCalledTimes(1);
  });

  it('dismisses the shown toast and releases the prompt slot on unmount', async () => {
    const prompt = {
      trigger: AppReviewTrigger.SendConfirmed,
      store: AppReviewStore.ChromeWebStore,
      storeDisplayName: 'Chrome Web Store',
      reviewUrl: 'https://chromewebstore.google.com/reviews',
    };

    mockClaimPromptSlot.mockResolvedValue(prompt);

    const store = configureStore(createState());
    const { unmount } = render(
      <Provider store={store}>
        <AppReviewPrompt />
      </Provider>,
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    unmount();

    expect(toast.dismiss).toHaveBeenCalledWith('app-review-prompt');
    expect(mockReleasePromptSlot).toHaveBeenCalledTimes(1);
    expect(mockRecordPromptOutcome).not.toHaveBeenCalled();
  });
});
