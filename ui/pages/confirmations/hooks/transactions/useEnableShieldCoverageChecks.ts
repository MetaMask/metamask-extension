import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  getIsMoneyAccountPlusSubscriptionActive,
  getIsShieldSubscriptionActive,
  getIsShieldSubscriptionPaused,
} from '../../../../../shared/lib/shield';
import { useUserSubscriptions } from '../../../../hooks/subscription/useSubscription';
import { getUseExternalServices } from '../../../../selectors';
import { getRemoteFeatureFlags } from '../../../../../shared/lib/selectors/remote-feature-flags';
import { useConfirmContext } from '../../context/confirm';
import { isSignatureTransactionType } from '../../utils';
import { isCorrectDeveloperTransactionType } from '../../../../../shared/lib/confirmation.utils';

export const COVERAGE_TYPE = {
  plus: 'plus',
  shield: 'shield',
} as const;

export type CoverageType = (typeof COVERAGE_TYPE)[keyof typeof COVERAGE_TYPE];

export const useEnableShieldCoverageChecks = () => {
  const { subscriptions } = useUserSubscriptions();
  // Coverage checks use security alerts, phishing detection, and transaction
  // simulations. Those run only when basic functionality is enabled.
  const isBasicFunctionalityEnabled = useSelector(getUseExternalServices);
  const remoteFeatureFlags = useSelector(getRemoteFeatureFlags);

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

  const isPlusSubscriptionActive = useMemo(() => {
    return getIsMoneyAccountPlusSubscriptionActive(
      subscriptions,
      remoteFeatureFlags,
    );
  }, [subscriptions, remoteFeatureFlags]);

  // An active Plus subscription takes over coverage only when basic
  // functionality is enabled. Otherwise the Shield state applies, so a paused
  // Shield subscription still shows its paused indicator.
  const isPlusCoverageActive =
    isBasicFunctionalityEnabled && isPlusSubscriptionActive;

  const isEnabled =
    isBasicFunctionalityEnabled &&
    (isPlusSubscriptionActive || isShieldSubscriptionActive);
  // A paused Plus subscription falls back to the Shield state, because the
  // paused alert copy and route only exist for Shield.
  const isPaused = isPlusCoverageActive ? false : isShieldSubscriptionPaused;
  const coverage: CoverageType = isPlusCoverageActive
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
