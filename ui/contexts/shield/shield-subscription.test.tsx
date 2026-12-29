import { it } from '@jest/globals';
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { render, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import * as redux from 'react-redux';
import * as useSubscription from '../../hooks/subscription/useSubscription';
import * as useSubscriptionMetrics from '../../hooks/shield/metrics/useSubscriptionMetrics';
import * as selectors from '../../selectors';
import * as authSelectors from '../../selectors/identity/authentication';
import * as subscriptionSelectors from '../../selectors/subscription';
import { selectProSubscriptionEnabled } from '../../selectors/money/money-account-feature-flags';
import usePolling from '../../hooks/usePolling';
import * as metamaskBaseSelectors from '../../ducks/metamask/base-selectors';
import * as environment from '../../../shared/lib/environment';
import { useDispatch } from '../../store/hooks';

import {
  ShieldSubscriptionProvider,
  useShieldSubscriptionContext,
  resetEvaluatedShieldCohortsForTesting,
} from './shield-subscription';

jest.mock('../../store/hooks', () => ({
  useDispatch: jest.fn(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../../hooks/subscription/useSubscription');
jest.mock('../../hooks/shield/metrics/useSubscriptionMetrics');
jest.mock('../../hooks/usePolling', () => jest.fn());
jest.mock('./subscriptionsPollingActions', () => ({
  subscriptionsStartPolling: jest.fn(),
  subscriptionsStopPolling: jest.fn(),
}));
jest.mock('../../store/actions', () => ({
  assignUserToCohort: jest.fn(),
  setPendingShieldCohort: jest.fn(),
  setShowShieldEntryModalOnce: jest.fn(),
}));

const mockUseAppDispatch = jest.mocked(useDispatch);
const mockUseSelector = jest.mocked(redux.useSelector);

describe('ShieldSubscriptionProvider', () => {
  const mockDispatch = jest.fn();
  const mockGetSubscriptionEligibility = jest.fn();
  const mockCaptureShieldEligibilityCohortEvent = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    resetEvaluatedShieldCohortsForTesting();

    mockUseAppDispatch.mockReturnValue(mockDispatch);
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectors.getUseExternalServices) {
        return true;
      }
      if (selector === metamaskBaseSelectors.getIsUnlocked) {
        return true;
      }
      if (selector === authSelectors.selectIsSignedIn) {
        return true;
      }
      if (selector === subscriptionSelectors.getIsActiveShieldSubscription) {
        return false;
      }
      if (selector === subscriptionSelectors.getHasShieldEntryModalShownOnce) {
        return false;
      }
      return false;
    });

    // Mock environment
    jest
      .spyOn(environment, 'getIsMetaMaskShieldFeatureEnabled')
      .mockReturnValue(true);

    // Mock hooks
    jest.spyOn(useSubscription, 'useSubscriptionEligibility').mockReturnValue({
      getSubscriptionEligibility: mockGetSubscriptionEligibility,
    });

    jest
      .spyOn(useSubscriptionMetrics, 'useSubscriptionMetrics')
      .mockReturnValue({
        captureShieldEligibilityCohortEvent:
          mockCaptureShieldEligibilityCohortEvent,
      } as unknown as ReturnType<
        typeof useSubscriptionMetrics.useSubscriptionMetrics
      >);
  });

  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])(
    'polls with Shield %s and Money acquisition %s',
    (isShieldEnabled, isProEnabled) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(isShieldEnabled);
      const select = mockUseSelector.getMockImplementation();
      mockUseSelector.mockImplementation((selector) =>
        selector === selectProSubscriptionEnabled
          ? isProEnabled
          : select?.(selector),
      );

      render(<ShieldSubscriptionProvider>Child</ShieldSubscriptionProvider>);

      expect(usePolling).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: true }),
      );
    },
  );

  it.each([
    ['Basic Functionality is off', selectors.getUseExternalServices],
    ['the wallet is locked', metamaskBaseSelectors.getIsUnlocked],
    ['the user is signed out', authSelectors.selectIsSignedIn],
  ])('does not poll when %s', (_condition, disabledSelector) => {
    const select = mockUseSelector.getMockImplementation();
    mockUseSelector.mockImplementation((selector) =>
      selector === disabledSelector ? false : select?.(selector),
    );

    render(<ShieldSubscriptionProvider>Child</ShieldSubscriptionProvider>);

    expect(usePolling).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('renders children correctly', () => {
    const { getByTestId } = render(
      <ShieldSubscriptionProvider>
        <div data-testid="child">Child Component</div>
      </ShieldSubscriptionProvider>,
    );

    expect(getByTestId('child')).toBeInTheDocument();
  });

  it('provides context with evaluateCohortEligibility function', () => {
    const TestConsumer = () => {
      const { evaluateCohortEligibility } = useShieldSubscriptionContext();
      return (
        <div data-testid="consumer">
          {typeof evaluateCohortEligibility === 'function' ? 'function' : 'not'}
        </div>
      );
    };

    const { getByTestId } = render(
      <ShieldSubscriptionProvider>
        <TestConsumer />
      </ShieldSubscriptionProvider>,
    );

    expect(getByTestId('consumer')).toHaveTextContent('function');
  });

  describe('Memoization', () => {
    it('provides stable evaluateCohortEligibility callback across re-renders', () => {
      const callbacks: ((cohort: string) => Promise<void>)[] = [];

      const TestConsumer = () => {
        const { evaluateCohortEligibility } = useShieldSubscriptionContext();
        const renderCount = useRef(0);

        useEffect(() => {
          callbacks.push(evaluateCohortEligibility);
          renderCount.current += 1;
        });

        return <div data-testid="consumer">Consumer</div>;
      };

      const { rerender } = render(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      // Force re-render
      rerender(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      // The callback should be the same reference across renders
      expect(callbacks.length).toBeGreaterThanOrEqual(2);
      expect(callbacks[0]).toBe(callbacks[1]);
    });

    it('provides stable context value object across re-renders', () => {
      const contexts: {
        evaluateCohortEligibility: (cohort: string) => Promise<void>;
      }[] = [];

      const TestConsumer = () => {
        const context = useShieldSubscriptionContext();

        useEffect(() => {
          contexts.push(context);
        });

        return <div data-testid="consumer">Consumer</div>;
      };

      const { rerender } = render(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      // Force re-render
      rerender(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      // The context object should be the same reference across renders
      expect(contexts.length).toBeGreaterThanOrEqual(2);
      expect(contexts[0]).toBe(contexts[1]);
    });
  });

  describe('evaluateCohortEligibility', () => {
    it('is available during the commit phase (not deferred to useEffect)', async () => {
      mockGetSubscriptionEligibility.mockResolvedValue({
        canSubscribe: true,
        canViewEntryModal: true,
        cohorts: [],
        assignedCohort: null,
        hasAssignedCohortExpired: false,
        modalType: 'entry',
      });

      const TestConsumer = () => {
        const { evaluateCohortEligibility } = useShieldSubscriptionContext();
        useLayoutEffect(() => {
          evaluateCohortEligibility('wallet_home');
        }, [evaluateCohortEligibility]);
        return <div data-testid="consumer">Consumer</div>;
      };

      render(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      await waitFor(() => {
        expect(mockGetSubscriptionEligibility).toHaveBeenCalled();
      });
    });

    it('can be called successfully', async () => {
      mockGetSubscriptionEligibility.mockResolvedValue({
        canSubscribe: true,
        canViewEntryModal: true,
        cohorts: [],
        assignedCohort: null,
        hasAssignedCohortExpired: false,
        modalType: 'entry',
      });

      const evaluateFnRef: {
        current: ((cohort: string) => Promise<void>) | null;
      } = { current: null };

      const TestConsumer = () => {
        const { evaluateCohortEligibility } = useShieldSubscriptionContext();
        evaluateFnRef.current = evaluateCohortEligibility;
        return <div data-testid="consumer">Consumer</div>;
      };

      render(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      await evaluateFnRef.current?.('wallet_home');

      await waitFor(() => {
        expect(mockGetSubscriptionEligibility).toHaveBeenCalled();
      });
    });

    it('accesses current values even with stable callback', async () => {
      let isBasicFunctionalityEnabled = false;

      mockUseSelector.mockImplementation((selector) => {
        if (selector === selectors.getUseExternalServices) {
          return isBasicFunctionalityEnabled;
        }
        if (selector === metamaskBaseSelectors.getIsUnlocked) {
          return true;
        }
        if (selector === authSelectors.selectIsSignedIn) {
          return true;
        }
        if (selector === subscriptionSelectors.getIsActiveShieldSubscription) {
          return false;
        }
        if (
          selector === subscriptionSelectors.getHasShieldEntryModalShownOnce
        ) {
          return false;
        }
        return false;
      });

      mockGetSubscriptionEligibility.mockResolvedValue({
        canSubscribe: true,
        canViewEntryModal: true,
        cohorts: [],
        assignedCohort: null,
        hasAssignedCohortExpired: false,
        modalType: 'entry',
      });

      const evaluateFnRef: {
        current: ((cohort: string) => Promise<void>) | null;
      } = { current: null };

      const TestConsumer = () => {
        const { evaluateCohortEligibility } = useShieldSubscriptionContext();
        evaluateFnRef.current = evaluateCohortEligibility;
        return <div data-testid="consumer">Consumer</div>;
      };

      const { rerender } = render(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      await evaluateFnRef.current?.('wallet_home');

      await waitFor(() => {
        expect(mockGetSubscriptionEligibility).not.toHaveBeenCalled();
      });

      isBasicFunctionalityEnabled = true;

      rerender(
        <ShieldSubscriptionProvider>
          <TestConsumer />
        </ShieldSubscriptionProvider>,
      );

      await evaluateFnRef.current?.('wallet_home');

      await waitFor(
        () => {
          expect(mockGetSubscriptionEligibility).toHaveBeenCalled();
        },
        { timeout: 3000 },
      );
    });
  });
});
