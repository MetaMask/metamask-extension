import React from 'react';
import { it as jestIt } from '@jest/globals';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { useSelector } from 'react-redux';

import {
  selectRewardsModalOpen,
  selectRewardsDeeplinkUrl,
  selectCandidateSubscriptionId,
} from '../../../../ducks/rewards/selectors';
import { setPendingReferralCode } from '../../../../ducks/rewards-money';
import {
  setRewardsModalOpen,
  setRewardsDeeplinkUrl,
} from '../../../../ducks/rewards';
import { ThemeType } from '../../../../../shared/constants/preferences';
import { getHardwareWalletType } from '../../../../../shared/lib/selectors/keyring';
import type { MetaMaskReduxState } from '../../../../store/store';
import { useDispatch, useAppSelector } from '../../../../store/hooks';
import RewardsModal from './RewardsModal';

jest.mock('../../../../store/hooks', () => ({
  useDispatch: jest.fn(),
  useAppSelector: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../hooks/useTheme', () => ({
  useTheme: jest.fn(() => 'light'),
}));

jest.mock('../../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string) => key,
}));

jest.mock('./OnboardingMainStep', () => () => (
  <div data-testid="onboarding-main-step">Main Step</div>
));

jest.mock('../RewardsErrorToast', () => () => (
  <div data-testid="rewards-error-toast">Toast</div>
));

jest.mock('../RewardsQRCode', () => () => (
  <div data-testid="rewards-qr">QR Code</div>
));

const mockedUseSelector = useSelector as jest.Mock;
const mockedUseAppDispatch = useDispatch as jest.Mock;
const mockedUseAppSelector = useAppSelector as jest.Mock;

function setupSelectors({
  isOpen = true,
  deeplinkUrl = null as string | null,
  candidateSubscriptionId = null as string | null,
  rewardActiveAccountSubscriptionId = null as string | null,
  hardwareWalletType = null,
} = {}) {
  mockedUseSelector.mockImplementation(
    (selector: (state: MetaMaskReduxState) => unknown): unknown => {
      if (selector === selectRewardsModalOpen) {
        return isOpen;
      }
      if (selector === selectRewardsDeeplinkUrl) {
        return deeplinkUrl;
      }
      if (selector === selectCandidateSubscriptionId) {
        return candidateSubscriptionId;
      }
      if (selector === getHardwareWalletType) {
        return hardwareWalletType;
      }
      return undefined;
    },
  );

  mockedUseAppSelector.mockImplementation(
    (selector: (state: MetaMaskReduxState) => unknown): unknown =>
      selector({
        metamask: {
          rewardsActiveAccount: rewardActiveAccountSubscriptionId
            ? { subscriptionId: rewardActiveAccountSubscriptionId }
            : undefined,
        },
      } as MetaMaskReduxState),
  );
}

describe('RewardsModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the single onboarding page when not yet opted in', () => {
    setupSelectors({ isOpen: true, candidateSubscriptionId: null });
    mockedUseAppDispatch.mockReturnValue(jest.fn());

    render(<RewardsModal />);

    expect(
      screen.getByTestId('parent-selector-rewards-page'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('rewards-modal-header')).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-main-step')).toBeInTheDocument();
    expect(screen.getByTestId('rewards-error-toast')).toBeInTheDocument();
    expect(screen.queryByTestId('rewards-qr')).not.toBeInTheDocument();
  });

  it('renders the QR code once a valid candidate subscription id resolves', () => {
    setupSelectors({
      isOpen: true,
      candidateSubscriptionId: 'valid-subscription-id',
    });
    mockedUseAppDispatch.mockReturnValue(jest.fn());

    render(<RewardsModal />);

    expect(screen.getByTestId('rewards-qr')).toBeInTheDocument();
    expect(
      screen.queryByTestId('onboarding-main-step'),
    ).not.toBeInTheDocument();
  });

  (['error', 'pending', 'retry'] as const).forEach((id) => {
    it(`still renders the main step when candidateSubscriptionId is "${id}"`, () => {
      setupSelectors({ isOpen: true, candidateSubscriptionId: id });
      mockedUseAppDispatch.mockReturnValue(jest.fn());

      render(<RewardsModal />);

      expect(screen.getByTestId('onboarding-main-step')).toBeInTheDocument();
      expect(screen.queryByTestId('rewards-qr')).not.toBeInTheDocument();
    });
  });

  jestIt.each([null, 'subscribed'])(
    'returns the referral only when closing native onboarding (subscription: %s)',
    (candidateSubscriptionId) => {
      setupSelectors({
        candidateSubscriptionId,
        deeplinkUrl: 'https://link.metamask.io/rewards?ref=ABC123',
      });
      const dispatchMock = jest.fn();
      mockedUseAppDispatch.mockReturnValue(dispatchMock);

      render(<RewardsModal />);

      const header = screen.getByTestId('rewards-modal-header');
      const closeButton = header.querySelector('[aria-label]');
      expect(closeButton).toBeInTheDocument();
      fireEvent.click(closeButton as Element);

      expect(dispatchMock).toHaveBeenCalledWith(setRewardsModalOpen(false));
      expect(dispatchMock).toHaveBeenCalledWith(setRewardsDeeplinkUrl(null));
      if (candidateSubscriptionId) {
        expect(dispatchMock).not.toHaveBeenCalledWith(
          setPendingReferralCode('ABC123'),
        );
      } else {
        expect(dispatchMock).toHaveBeenCalledWith(
          setPendingReferralCode('ABC123'),
        );
      }
    },
  );

  it('sets header theme attribute based on useTheme: light', () => {
    setupSelectors({ isOpen: true });
    mockedUseAppDispatch.mockReturnValue(jest.fn());

    render(<RewardsModal />);

    expect(screen.getByTestId('rewards-modal-header')).toHaveAttribute(
      'data-theme',
      ThemeType.light,
    );
  });

  it('sets header theme attribute based on useTheme: dark', () => {
    const { useTheme } = jest.requireMock('../../../../hooks/useTheme');
    useTheme.mockReturnValue('dark');

    setupSelectors({ isOpen: true });
    mockedUseAppDispatch.mockReturnValue(jest.fn());

    render(<RewardsModal />);

    expect(screen.getByTestId('rewards-modal-header')).toHaveAttribute(
      'data-theme',
      ThemeType.dark,
    );
  });
});
