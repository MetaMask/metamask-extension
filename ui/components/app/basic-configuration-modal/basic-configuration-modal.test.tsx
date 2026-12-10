import * as React from 'react';
import { fireEvent } from '@testing-library/react';
import configureStore from '../../../store/store';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import * as Actions from '../../../store/actions';
import {
  hideBasicFunctionalityModal,
  onboardingToggleBasicFunctionalityOff,
} from '../../../ducks/app/app';
import { ONBOARDING_PRIVACY_SETTINGS_ROUTE } from '../../../helpers/constants/routes';
import { BasicConfigurationModal } from './basic-configuration-modal';

const mockTrackEvent = jest.fn();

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

jest.mock('../../../store/actions', () => ({
  // Returning the real action lets the reducer update consent state, so a
  // regression that opts out of marketing fails the state assertion below.
  setDataCollectionForMarketing: jest.fn((value: boolean) => ({
    type: 'SET_DATA_COLLECTION_FOR_MARKETING',
    value,
  })),
  setParticipateInMetaMetrics: jest.fn((value: boolean | null) => ({
    type: 'SET_PARTICIPATE_IN_METAMETRICS',
    value,
  })),
  toggleBasicFunctionality: jest.fn(() => ({
    type: 'MOCK_TOGGLE_BASIC_FUNCTIONALITY',
  })),
  toggleExternalServices: jest.fn(() => ({
    type: 'MOCK_TOGGLE_EXTERNAL_SERVICES',
  })),
}));

jest.mock('../../../ducks/app/app', () => ({
  hideBasicFunctionalityModal: jest.fn(() => ({
    type: 'MOCK_HIDE_BASIC_FUNCTIONALITY_MODAL',
  })),
  onboardingToggleBasicFunctionalityOff: jest.fn(() => ({
    type: 'MOCK_ONBOARDING_TOGGLE_BASIC_FUNCTIONALITY_OFF',
  })),
}));

jest.mock('../../../selectors/multichain/feature-flags', () => ({
  ...jest.requireActual('../../../selectors/multichain/feature-flags'),
  getIsBasicFunctionalityConsolidationEnabled: () => false,
}));

const mockUseLocation = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useLocation: () => mockUseLocation(),
}));

// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
type StateOverrides<T extends boolean> = {
  metamask: {
    useExternalServices: T;
    optedIn?: boolean;
    optedInToMarketing?: boolean;
    marketingConsentDecisionMade?: boolean;
  };
};

const marketingConsentOn = {
  optedIn: true,
  optedInToMarketing: true,
  marketingConsentDecisionMade: true,
} as const;

// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
type ArrangeMocksParams<T extends boolean> = {
  isOnboarding?: boolean;
  stateOverrides?: StateOverrides<T>;
};

// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
type ArrangeMocksReturn<T extends boolean> = {
  store: ReturnType<typeof configureStore>;
  toggleBasicFunctionalityButton: HTMLElement;
  cancelButton: HTMLElement;
  agreementCheckbox: T extends true ? HTMLElement : null;
};

// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
const arrangeMocks = <T extends boolean>({
  isOnboarding = false,
  stateOverrides,
}: ArrangeMocksParams<T> = {}): ArrangeMocksReturn<T> => {
  jest.clearAllMocks();

  (mockUseLocation as jest.Mock).mockReturnValue({
    pathname: isOnboarding
      ? ONBOARDING_PRIVACY_SETTINGS_ROUTE
      : '/any-other-path',
  });

  const store = configureStore({
    ...stateOverrides,
  });
  const { getByTestId, getByRole } = renderWithProvider(
    <BasicConfigurationModal />,
    store,
  );

  const agreementCheckbox = stateOverrides?.metamask.useExternalServices
    ? getByRole('checkbox')
    : null;
  const toggleBasicFunctionalityButton = getByTestId(
    'basic-configuration-modal-toggle-button',
  );
  const cancelButton = getByTestId('basic-configuration-modal-cancel-button');

  return {
    store,
    toggleBasicFunctionalityButton,
    cancelButton,
    agreementCheckbox,
  } as ArrangeMocksReturn<T>;
};

/**
 * Turning Basic Functionality off must not call `setDataCollectionForMarketing`.
 * That action calls `MarketingConsentSyncService:setMarketingConsent` via the
 * messenger, and MarketingConsentSyncService persists the change to
 * Authenticated User Storage.
 *
 * @param store - The store rendered with marketing consent already on.
 */
const expectMarketingConsentUntouched = (
  store: ReturnType<typeof configureStore>,
) => {
  const { metamask } = store.getState();

  expect(Actions.setDataCollectionForMarketing).not.toHaveBeenCalled();
  expect(metamask.optedInToMarketing).toBe(true);
  expect(metamask.marketingConsentDecisionMade).toBe(true);
  expect(metamask.optedIn).toBe(false);
};

describe('BasicConfigurationModal', () => {
  it('should call hideBasicFunctionalityModal when the cancel button is clicked', () => {
    const { cancelButton } = arrangeMocks();

    expect(cancelButton).toBeEnabled();

    fireEvent.click(cancelButton);

    expect(hideBasicFunctionalityModal).toHaveBeenCalledTimes(1);
  });

  describe('during onboarding', () => {
    it('should render the basic configuration modal', async () => {
      const {
        agreementCheckbox,
        cancelButton,
        toggleBasicFunctionalityButton,
      } = arrangeMocks({
        isOnboarding: true,
        stateOverrides: {
          metamask: {
            useExternalServices: true,
          },
        },
      });

      expect(agreementCheckbox).toBeInTheDocument();
      expect(cancelButton).toBeInTheDocument();
      expect(toggleBasicFunctionalityButton).toBeInTheDocument();
    });

    it('turns MetaMetrics off and leaves marketing consent untouched', () => {
      const { agreementCheckbox, store, toggleBasicFunctionalityButton } =
        arrangeMocks({
          isOnboarding: true,
          stateOverrides: {
            metamask: {
              useExternalServices: true,
              ...marketingConsentOn,
            },
          },
        });

      fireEvent.click(agreementCheckbox);

      expect(toggleBasicFunctionalityButton).toBeEnabled();

      fireEvent.click(toggleBasicFunctionalityButton);

      expect(hideBasicFunctionalityModal).toHaveBeenCalledTimes(1);
      expect(onboardingToggleBasicFunctionalityOff).toHaveBeenCalledTimes(1);
      expect(Actions.setParticipateInMetaMetrics).toHaveBeenCalledTimes(1);
      expect(Actions.setParticipateInMetaMetrics).toHaveBeenCalledWith(false);
      expectMarketingConsentUntouched(store);
    });
  });

  describe('outside onboarding', () => {
    it('should render the basic configuration modal', async () => {
      const {
        agreementCheckbox,
        cancelButton,
        toggleBasicFunctionalityButton,
      } = arrangeMocks({
        isOnboarding: false,
        stateOverrides: {
          metamask: {
            useExternalServices: true,
          },
        },
      });

      expect(agreementCheckbox).toBeInTheDocument();
      expect(cancelButton).toBeInTheDocument();
      expect(toggleBasicFunctionalityButton).toBeInTheDocument();
    });

    it('turns MetaMetrics off and leaves marketing consent untouched', () => {
      const { agreementCheckbox, store, toggleBasicFunctionalityButton } =
        arrangeMocks({
          stateOverrides: {
            metamask: {
              useExternalServices: true,
              ...marketingConsentOn,
            },
          },
        });

      fireEvent.click(agreementCheckbox);

      expect(toggleBasicFunctionalityButton).toBeEnabled();

      fireEvent.click(toggleBasicFunctionalityButton);

      expect(hideBasicFunctionalityModal).toHaveBeenCalledTimes(1);
      expect(Actions.setParticipateInMetaMetrics).toHaveBeenCalledTimes(1);
      expect(Actions.setParticipateInMetaMetrics).toHaveBeenCalledWith(false);
      expect(Actions.toggleExternalServices).toHaveBeenCalledTimes(1);
      expect(Actions.toggleExternalServices).toHaveBeenCalledWith(false);
      expectMarketingConsentUntouched(store);
    });

    it('should call the appropriate actions when the turn on button is clicked', () => {
      const { toggleBasicFunctionalityButton } = arrangeMocks({
        stateOverrides: {
          metamask: {
            useExternalServices: false,
          },
        },
      });

      expect(toggleBasicFunctionalityButton).toBeEnabled();

      fireEvent.click(toggleBasicFunctionalityButton);

      expect(hideBasicFunctionalityModal).toHaveBeenCalledTimes(1);
      expect(Actions.setParticipateInMetaMetrics).toHaveBeenCalledTimes(0);
      expect(Actions.setDataCollectionForMarketing).toHaveBeenCalledTimes(0);
      expect(Actions.toggleExternalServices).toHaveBeenCalledTimes(1);
      expect(Actions.toggleExternalServices).toHaveBeenCalledWith(true);
    });
  });
});
