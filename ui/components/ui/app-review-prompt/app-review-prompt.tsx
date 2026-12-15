import React, { useCallback, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Icon, IconName, IconSize } from '@metamask/design-system-react';
import {
  AppReviewPromptOutcome,
  type EligibleReviewPrompt,
} from '@metamask-previews/app-review-controller';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { getIsUnlocked } from '../../../ducks/metamask/base-selectors';
import { getSeedPhraseBackedUp } from '../../../ducks/metamask/metamask';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { useAppReview } from '../../../hooks/useAppReview';
import { useI18nContext } from '../../../hooks/useI18nContext';
import {
  getConsentDecisionMade,
  getOptedIn,
  getUseExternalServices,
} from '../../../selectors';
import {
  selectIsShieldEndingToastVisible,
  selectIsShieldPausedToastVisible,
  selectShowStorageErrorToast,
} from '../../app/toast-master/selectors';
import { ToastContent, type ToastWithClose, toast } from '../toast/toast';

const TOAST_ID = 'app-review-prompt';
const INTERACTION_TYPE_PROPERTY = 'interaction_type';

export function AppReviewPrompt() {
  const t = useI18nContext();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const {
    claimPromptSlot,
    releasePromptSlot,
    recordPromptShown,
    recordPromptOutcome,
    subscribeToStateChange,
  } = useAppReview();

  const isUnlocked = useSelector(getIsUnlocked);
  const isBasicFunctionalityEnabled = useSelector(getUseExternalServices);
  const isOptedIn = useSelector(getOptedIn);
  const consentDecisionMade = useSelector(getConsentDecisionMade);
  const isMetaMetricsEnabled = consentDecisionMade && isOptedIn;

  const isStorageErrorActive = useSelector(selectShowStorageErrorToast);
  const isShieldPausedActive = useSelector(selectIsShieldPausedToastVisible);
  const isShieldEndingActive = useSelector(selectIsShieldEndingToastVisible);
  const isSrpBackedUp = useSelector(getSeedPhraseBackedUp);
  const onboardingDate = useSelector(
    (state: { metamask?: { onboardingDate?: number } }) =>
      state.metamask?.onboardingDate ?? null,
  );

  const shownToastIdRef = useRef<string | null>(null);

  const trackPromptEvent = useCallback(
    (
      eventName: MetaMetricsEventName,
      prompt: EligibleReviewPrompt,
      extraProperties: Record<string, string> = {},
    ) => {
      if (!isMetaMetricsEnabled) {
        return;
      }

      trackEvent(
        createEventBuilder(eventName)
          .addCategory(MetaMetricsEventCategory.Feedback)
          .addProperties({
            trigger: prompt.trigger,
            store: prompt.store,
            ...extraProperties,
          })
          .build(),
      );
    },
    [createEventBuilder, isMetaMetricsEnabled, trackEvent],
  );

  const handleRateClick = useCallback(
    async (prompt: EligibleReviewPrompt) => {
      if (!shownToastIdRef.current) {
        return;
      }

      shownToastIdRef.current = null;
      toast.dismiss(TOAST_ID);

      await recordPromptOutcome(AppReviewPromptOutcome.Rated);
      trackPromptEvent(MetaMetricsEventName.AppReviewPromptInteracted, prompt, {
        [INTERACTION_TYPE_PROPERTY]: AppReviewPromptOutcome.Rated,
      });

      global.platform.openTab({
        url: prompt.reviewUrl,
      });
    },
    [recordPromptOutcome, trackPromptEvent],
  );

  const handleDismiss = useCallback(
    async (prompt: EligibleReviewPrompt) => {
      if (!shownToastIdRef.current) {
        return;
      }

      shownToastIdRef.current = null;
      toast.dismiss(TOAST_ID);

      await recordPromptOutcome(AppReviewPromptOutcome.Dismissed);
      trackPromptEvent(MetaMetricsEventName.AppReviewPromptInteracted, prompt, {
        [INTERACTION_TYPE_PROPERTY]: AppReviewPromptOutcome.Dismissed,
      });
    },
    [recordPromptOutcome, trackPromptEvent],
  );

  useEffect(() => {
    const hasBlockingToast =
      isStorageErrorActive || isShieldPausedActive || isShieldEndingActive;

    // UI gates: unlock / SRP / basic functionality / higher-priority toasts.
    // If a gate fails after the toast is already open, hide it without
    // recording an outcome so eligibility can recover when the gate clears.
    if (
      !isUnlocked ||
      !isBasicFunctionalityEnabled ||
      !isSrpBackedUp ||
      hasBlockingToast
    ) {
      if (shownToastIdRef.current) {
        toast.dismiss(shownToastIdRef.current);
        shownToastIdRef.current = null;
        releasePromptSlot();
      }
      return undefined;
    }

    if (shownToastIdRef.current) {
      return undefined;
    }

    let isCancelled = false;
    let unsubscribe: (() => Promise<void>) | undefined;

    const tryShowPrompt = async () => {
      const prompt = await claimPromptSlot(onboardingDate);

      if (!prompt) {
        return;
      }

      if (shownToastIdRef.current) {
        return;
      }

      if (isCancelled) {
        releasePromptSlot();
        return;
      }

      shownToastIdRef.current = TOAST_ID;

      // Mark in-session display immediately so SurveyToast mutual exclusion
      // takes effect without consuming pendingTrigger until Rate or Dismiss.
      recordPromptShown();
      trackPromptEvent(MetaMetricsEventName.AppReviewPromptViewed, prompt);

      toast.success(
        <ToastContent
          dataTestId={TOAST_ID}
          title={t('appReviewPromptTitle')}
          description={t('appReviewPromptDescription')}
          actionText={t('appReviewPromptAction', [prompt.storeDisplayName])}
          onActionClick={() => handleRateClick(prompt)}
        />,
        {
          id: TOAST_ID,
          duration: Infinity,
          icon: (
            <Icon
              className="self-start"
              name={IconName.Star}
              size={IconSize.Lg}
            />
          ),
          onClose: () => {
            handleDismiss(prompt);
          },
        } as ToastWithClose,
      );
    };

    const start = async () => {
      // Subscribe before the initial check so a pending trigger recorded while
      // the user is already on Home (e.g. a tx confirming after navigating back)
      // triggers an immediate re-evaluation.
      const unsub = await subscribeToStateChange((state) => {
        if (state?.pendingTrigger && !isCancelled && !shownToastIdRef.current) {
          tryShowPrompt();
        }
      });

      if (isCancelled) {
        await unsub();
        return;
      }
      unsubscribe = unsub;

      await tryShowPrompt();
    };

    start();

    return () => {
      isCancelled = true;
      unsubscribe?.();
    };
  }, [
    claimPromptSlot,
    handleDismiss,
    handleRateClick,
    isBasicFunctionalityEnabled,
    isShieldEndingActive,
    isShieldPausedActive,
    isSrpBackedUp,
    isStorageErrorActive,
    isUnlocked,
    onboardingDate,
    recordPromptShown,
    releasePromptSlot,
    subscribeToStateChange,
    t,
    trackPromptEvent,
  ]);

  useEffect(() => {
    return () => {
      if (shownToastIdRef.current) {
        toast.dismiss(shownToastIdRef.current);
        shownToastIdRef.current = null;
        releasePromptSlot();
      }
    };
  }, [releasePromptSlot]);

  return null;
}
