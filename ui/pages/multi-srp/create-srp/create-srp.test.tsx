import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import mockState from '../../../../test/data/mock-state.json';
import { enLocale as messages } from '../../../../test/lib/i18n-helpers';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { MetaMetricsEventName } from '../../../../shared/constants/metametrics';
import { DEFAULT_ROUTE } from '../../../helpers/constants/routes';
import { toast } from '../../../components/ui/toast/toast';
import { CreateSrp } from './create-srp';

const mockUseNavigate = jest.fn();
const mockTrackEvent = jest.fn();
const mockMessengerCall = jest.fn();
const mockForceUpdateMetamaskState = jest.fn().mockResolvedValue(undefined);

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockUseNavigate,
}));

jest.mock('../../../hooks/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: (name: string) => {
      const event: {
        name: string;
        category?: string;
        properties?: Record<string, unknown>;
      } = { name };
      const builder = {
        addCategory: (category: string) => {
          event.category = category;
          return builder;
        },
        addProperties: (properties: Record<string, unknown>) => {
          event.properties = { ...event.properties, ...properties };
          return builder;
        },
        build: () => event,
      };
      return builder;
    },
  }),
}));

jest.mock('../../../hooks/useMessenger', () => ({
  useMessenger: () => ({
    call: mockMessengerCall,
  }),
}));

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
  forceUpdateMetamaskState: (...args: unknown[]) =>
    mockForceUpdateMetamaskState(...args),
}));

jest.mock('../../../components/ui/toast/toast', () => ({
  toast: {
    success: jest.fn(),
  },
  ToastContent: ({ title }: { title: string }) => <div>{title}</div>,
}));

const MOCK_SRP =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';
const MOCK_KEYRING_ID = '01NEWKEYRINGID000000000099';

const createStore = () =>
  configureMockStore([thunk])({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      accountTree: {
        ...mockState.metamask.accountTree,
        wallets: {
          ...mockState.metamask.accountTree.wallets,
          [`entropy:${MOCK_KEYRING_ID}`]: {
            id: `entropy:${MOCK_KEYRING_ID}`,
            type: 'entropy',
            groups: {},
            metadata: {
              name: 'Wallet 2',
              entropy: { id: MOCK_KEYRING_ID },
            },
          },
        },
      },
    },
  });

describe('CreateSrp', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMessengerCall.mockImplementation((action: string) => {
      if (action === 'OnboardingController:createNewSrpWallet') {
        return Promise.resolve({
          secretRecoveryPhrase: MOCK_SRP,
          keyringId: MOCK_KEYRING_ID,
        });
      }
      return Promise.resolve(undefined);
    });
  });

  it('creates a new SRP wallet, emits completed event (not Wallet Created), and transitions directly to review without password prompt', async () => {
    renderWithProvider(<CreateSrp />, createStore());

    expect(screen.getByTestId('create-srp-loading')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('create-srp-review')).toBeInTheDocument();
    });

    expect(mockMessengerCall).toHaveBeenCalledTimes(1);
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'OnboardingController:createNewSrpWallet',
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.CreateSecretRecoveryPhraseCompleted,
      }),
    );
    expect(mockTrackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.WalletCreated,
      }),
    );
  });

  it('shows error state with retry when wallet creation fails and emits failed event with error_message', async () => {
    mockMessengerCall.mockRejectedValueOnce(new Error('Vault locked'));

    renderWithProvider(<CreateSrp />, createStore());

    await waitFor(() => {
      expect(screen.getByTestId('create-srp-error')).toBeInTheDocument();
    });

    expect(
      screen.getByText(messages.createNewWalletErrorTitle.message),
    ).toBeInTheDocument();
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.CreateSecretRecoveryPhraseFailed,
        properties: {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          error_message: 'Vault locked',
        },
      }),
    );

    fireEvent.click(screen.getByTestId('create-srp-retry-button'));

    await waitFor(() => {
      expect(screen.getByTestId('create-srp-review')).toBeInTheDocument();
    });
  });

  it('handles Remind me later by emitting skip events with source create_wallet, keeping SRP unbacked up, showing toast, and navigating home', async () => {
    renderWithProvider(<CreateSrp />, createStore());

    await waitFor(() => {
      expect(screen.getByTestId('create-srp-review')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('create-srp-remind-later'));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.OnboardingWalletSecuritySkipInitiated,
        properties: { source: 'create_wallet' },
      }),
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.OnboardingWalletSecuritySkipConfirmed,
        properties: { source: 'create_wallet' },
      }),
    );
    expect(mockMessengerCall).not.toHaveBeenCalledWith(
      'OnboardingController:setSrpBackedUp',
      expect.anything(),
      expect.anything(),
    );
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, {
      replace: true,
    });
  });

  it('completes the 2-step manual backup flow, marks SRP backed up, emits events with source create_wallet, shows toast, and navigates home', async () => {
    renderWithProvider(<CreateSrp />, createStore());

    await waitFor(() => {
      expect(screen.getByTestId('create-srp-review')).toBeInTheDocument();
    });

    const continueButton = screen.getByTestId('recovery-phrase-continue');
    expect(continueButton).toBeDisabled();

    fireEvent.click(screen.getByTestId('recovery-phrase-reveal'));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.OnboardingWalletSecurityPhraseRevealed,
        properties: { source: 'create_wallet' },
      }),
    );
    expect(continueButton).toBeEnabled();

    fireEvent.click(continueButton);

    expect(screen.getByTestId('create-srp-confirm')).toBeInTheDocument();

    const chipsContainer = screen.getByTestId('recovery-phrase-chips');
    const quizWordsAttr =
      chipsContainer.getAttribute('data-quiz-words') ?? '[]';
    const quizWords = JSON.parse(quizWordsAttr) as {
      index: number;
      word: string;
    }[];
    const sortedQuizWords = [...quizWords].sort((a, b) => a.index - b.index);

    sortedQuizWords.forEach(({ index }) => {
      fireEvent.click(
        screen.getByTestId(`recovery-phrase-quiz-unanswered-${index}`),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('confirm-srp-modal')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('confirm-srp-modal-button'));

    await waitFor(() => {
      expect(mockMessengerCall).toHaveBeenCalledWith(
        'OnboardingController:setSrpBackedUp',
        MOCK_KEYRING_ID,
        true,
      );
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.OnboardingWalletSecurityPhraseConfirmed,
        properties: { source: 'create_wallet' },
      }),
    );
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, {
      replace: true,
    });
  });
});
