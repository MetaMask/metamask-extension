import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { useSelector } from 'react-redux';
import type { SubscriptionBenefitsResponse } from '@metamask/subscription-controller';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { getUseExternalServices } from '../../selectors';
import { selectIsSignedIn } from '../../selectors/identity/authentication';
import {
  getHasAnyMoneyAccountPlusEntitlement,
  getHasMoneyAccountPlusHubMembership,
} from '../../selectors/subscription/subscription';
import { submitRequestToBackground } from '../../store/background-connection';
import { usePerpsSubscriptionBenefits } from './usePerpsSubscriptionBenefits';

jest.mock('../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn(),
}));
jest.mock('react-redux', () => ({ useSelector: jest.fn() }));

const benefitsResponse: SubscriptionBenefitsResponse = {
  eligible: true,
  benefitPeriodEnd: '2027-01-01T00:00:00.000Z',
  billingPeriodId: 'period-1',
  products: {
    swaps: {
      feeBips: '0',
      remainingMicroUsd: 1_000_000_000,
      exhausted: false,
    },
    perps: {
      builderFeeBips: '0',
      capMicroUsd: 1_000_000_000,
      consumedMicroUsd: 250_000_000,
      remainingMicroUsd: 750_000_000,
      exhausted: false,
    },
    predict: {
      builderCode: 'free',
      remainingTxCount: 10,
      exhausted: false,
    },
  },
};

const mockSubmitRequestToBackground = jest.mocked(submitRequestToBackground);
const mockUseSelector = jest.mocked(useSelector);

let queryClient: QueryClient;

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client: queryClient }, children);

function mockMemberAccess() {
  const selectorValues = new Map<unknown, unknown>([
    [getUseExternalServices, true],
    [selectIsSignedIn, true],
    [getIsUnlocked, true],
    [getHasMoneyAccountPlusHubMembership, true],
    [getHasAnyMoneyAccountPlusEntitlement, false],
  ]);
  mockUseSelector.mockImplementation(
    (selector) => selectorValues.get(selector),
  );
}

describe('usePerpsSubscriptionBenefits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient();
    mockMemberAccess();
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('loads the perps allowance and reset date', async () => {
    mockSubmitRequestToBackground.mockResolvedValue(benefitsResponse);

    const { result } = renderHook(() => usePerpsSubscriptionBenefits(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
      'messengerCall',
      ['SubscriptionController:getBenefits', []],
    );
    expect(result.current).toEqual({
      benefits: {
        perps: benefitsResponse.products.perps,
        benefitPeriodEnd: benefitsResponse.benefitPeriodEnd,
      },
      isLoading: false,
      hasError: false,
      refetch: expect.any(Function),
    });
  });

  it('reports an error when benefits cannot be loaded', async () => {
    mockSubmitRequestToBackground.mockRejectedValue(new Error('network error'));

    const { result } = renderHook(() => usePerpsSubscriptionBenefits(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current).toEqual({
      benefits: undefined,
      isLoading: false,
      hasError: true,
      refetch: expect.any(Function),
    });
  });
});
