import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  PRODUCT_TYPES,
  type Subscription,
} from '@metamask/subscription-controller';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  ActiveSubscriptionStatuses,
  PausedSubscriptionStatuses,
} from '../../../../../shared/constants/subscriptions';
import { getIsMetaMaskShieldFeatureEnabled } from '../../../../../shared/lib/environment';
import {
  getIsShieldSubscriptionActive,
  getIsShieldSubscriptionPaused,
} from '../../../../../shared/lib/shield';
import { useUserSubscriptions } from '../../../../hooks/subscription/useSubscription';
import { getUseExternalServices } from '../../../../selectors';
import { useConfirmContext } from '../../context/confirm';
import { isSignatureTransactionType } from '../../utils';
import { isCorrectDeveloperTransactionType } from '../../../../../shared/lib/confirmation.utils';

export const COVERAGE_LABEL = {
  plus: 'transactionProtection',
  shield: 'transactionShield',
} as const;

export type CoverageLabel =
  (typeof COVERAGE_LABEL)[keyof typeof COVERAGE_LABEL];

function findMoneyAccountPlusSubscription(
  subscriptions: Subscription[] | undefined,
): Subscription | undefined {
  return subscriptions?.find((subscription) =>
    subscription.products.some(
      ({ name }) => name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
    ),
  );
}

export const useEnableShieldCoverageChecks = () => {
  const { subscriptions } = useUserSubscriptions();
  // Coverage checks use security alerts, phishing detection, and transaction
  // simulations. Those run only when basic functionality is enabled.
  const isBasicFunctionalityEnabled = useSelector(getUseExternalServices);

  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const isSignature = isSignatureTransactionType(currentConfirmation);
  const isTransactionConfirmation = isCorrectDeveloperTransactionType(
    currentConfirmation?.type,
  );
  const isShieldApprovalTx =
    currentConfirmation?.type === TransactionType.shieldSubscriptionApprove;

  const isShieldSubscriptionActive = useMemo(() => {
    return getIsShieldSubscriptionActive(subscriptions);
  }, [subscriptions]);

  const isShieldSubscriptionPaused = useMemo(() => {
    return getIsShieldSubscriptionPaused(subscriptions);
  }, [subscriptions]);

  const plusCoverage = useMemo(() => {
    if (!getIsMetaMaskShieldFeatureEnabled()) {
      return null;
    }
    const plusSubscription = findMoneyAccountPlusSubscription(subscriptions);
    if (!plusSubscription) {
      return null;
    }
    if (ActiveSubscriptionStatuses.includes(plusSubscription.status)) {
      return { isActive: true, isPaused: false };
    }
    if (PausedSubscriptionStatuses.includes(plusSubscription.status)) {
      return { isActive: false, isPaused: true };
    }
    return null;
  }, [subscriptions]);

  const isEnabled =
    isBasicFunctionalityEnabled &&
    (plusCoverage ? plusCoverage.isActive : isShieldSubscriptionActive);
  const isPaused = plusCoverage
    ? plusCoverage.isPaused && isBasicFunctionalityEnabled
    : isShieldSubscriptionPaused;
  const coverageLabel = plusCoverage
    ? COVERAGE_LABEL.plus
    : COVERAGE_LABEL.shield;

  const isShowCoverageIndicator =
    (isEnabled || isPaused) &&
    (isSignature || isTransactionConfirmation) &&
    !isShieldApprovalTx; // TODO: we don't show the shield footer coverage indicator for shield approval transactions atm, remove this once ruleengine update to cover shield subscription transaction

  return {
    isEnabled,
    isPaused,
    isShowCoverageIndicator,
    coverageLabel,
  };
};
