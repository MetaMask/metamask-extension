import { useQuery } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import type {
  PerpsBenefitUsage,
  SubscriptionBenefitsResponse,
} from '@metamask/subscription-controller';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { getUseExternalServices } from '../../selectors';
import { selectIsSignedIn } from '../../selectors/identity/authentication';
import {
  getHasAnyMoneyAccountPlusEntitlement,
  getHasMoneyAccountPlusHubMembership,
  getSubscriptionByProduct,
} from '../../selectors/subscription/subscription';
import { PRODUCT_TYPES } from '@metamask/subscription-controller';
import { submitRequestToBackground } from '../../store/background-connection';

export const PERPS_SUBSCRIPTION_BENEFITS_QUERY_KEY = [
  'money-account-plus',
  'perps-benefits',
] as const;

export const getPerpsSubscriptionBenefitsQueryKey = (
  subscription?: {
    id: string;
    status: string;
    currentPeriodEnd: string;
  },
) =>
  [
    ...PERPS_SUBSCRIPTION_BENEFITS_QUERY_KEY,
    subscription?.id,
    subscription?.status,
    subscription?.currentPeriodEnd,
  ] as const;

type PerpsSubscriptionBenefits = {
  perps: PerpsBenefitUsage;
  benefitPeriodEnd?: string | null;
};

type UsePerpsSubscriptionBenefitsResult = {
  benefits: PerpsSubscriptionBenefits | undefined;
  isLoading: boolean;
  hasError: boolean;
  refetch: () => Promise<unknown>;
};

/**
 * Loads the current Money Account Plus perps allowance for the order screen.
 *
 * @returns The perps allowance and benefit period end date.
 */
export function usePerpsSubscriptionBenefits(): UsePerpsSubscriptionBenefitsResult {
  const isExternalServicesEnabled = useSelector(getUseExternalServices);
  const isSignedIn = useSelector(selectIsSignedIn);
  const isUnlocked = useSelector(getIsUnlocked);
  const hasMembership = useSelector(getHasMoneyAccountPlusHubMembership);
  const hasEntitlement = useSelector(getHasAnyMoneyAccountPlusEntitlement);
  const subscription = useSelector((state) =>
    getSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
  );
  const canFetch =
    isExternalServicesEnabled &&
    isSignedIn &&
    isUnlocked &&
    (hasMembership || hasEntitlement);

  const { data, isPending, isFetching, isError, refetch } =
    useQuery<SubscriptionBenefitsResponse>({
      queryKey: getPerpsSubscriptionBenefitsQueryKey(subscription),
      queryFn: () =>
        submitRequestToBackground<SubscriptionBenefitsResponse>(
          'messengerCall',
          ['SubscriptionController:getBenefits', []],
        ),
      enabled: canFetch,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    });

  return {
    benefits: data?.eligible
      ? {
          perps: data.products.perps,
          benefitPeriodEnd: data.benefitPeriodEnd,
        }
      : undefined,
    isLoading: canFetch && (isPending || isFetching),
    hasError: canFetch && isError,
    refetch: async () => {
      await refetch();
    },
  };
}
