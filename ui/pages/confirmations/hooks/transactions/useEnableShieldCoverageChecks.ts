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
import { ActiveSubscriptionStatuses } from '../../../../../shared/constants/subscriptions';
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

export const COVERAGE_TYPE = {
  plus: 'plus',
  shield: 'shield',
} as const;

export type CoverageType = (typeof COVERAGE_TYPE)[keyof typeof COVERAGE_TYPE];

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

  // Only an active Plus subscription takes over coverage. A paused Plus
  // subscription falls back to the Shield state, because the paused alert
  // copy and route only exist for Shield.
  const isPlusSubscriptionActive = useMemo(() => {
    if (!getIsMetaMaskShieldFeatureEnabled()) {
      return false;
    }
    const plusSubscription = findMoneyAccountPlusSubscription(subscriptions);
    return Boolean(
      plusSubscription &&
      ActiveSubscriptionStatuses.includes(plusSubscription.status),
    );
  }, [subscriptions]);

  const isEnabled =
    isBasicFunctionalityEnabled &&
    (isPlusSubscriptionActive || isShieldSubscriptionActive);
  const isPaused = isPlusSubscriptionActive
    ? false
    : isShieldSubscriptionPaused;
  const coverage: CoverageType = isPlusSubscriptionActive
    ? COVERAGE_TYPE.plus
    : COVERAGE_TYPE.shield;

  const isShowCoverageIndicator =
    (isEnabled || isPaused) &&
    (isSignature || isTransactionConfirmation) &&
    !isShieldApprovalTx; // TODO: we don't show the shield footer coverage indicator for shield approval transactions atm, remove this once ruleengine update to cover shield subscription transaction

  return {
    isEnabled,
    isPaused,
    isShowCoverageIndicator,
    coverage,
  };
};
