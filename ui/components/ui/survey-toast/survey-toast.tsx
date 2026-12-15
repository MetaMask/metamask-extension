import React, { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { Icon, IconName, IconSize } from '@metamask/design-system-react';
import { AppReviewBlocker } from '@metamask-previews/app-review-controller';
import { AppReviewCompetingPrompt } from '../../../../shared/constants/app-review';
import fetchWithCache from '../../../../shared/lib/fetch-with-cache';
import { DAY } from '../../../../shared/constants/time';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { useAppReview } from '../../../hooks/useAppReview';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import {
  getLastViewedUserSurvey,
  getUseExternalServices,
  getAnalyticsId,
  getConsentDecisionMade,
  getOptedIn,
} from '../../../selectors';
import { getIsUnlocked } from '../../../ducks/metamask/base-selectors';
import { ACCOUNTS_API_BASE_URL } from '../../../../shared/constants/accounts';
import { setLastViewedUserSurvey } from '../../../store/actions';
import { ToastContent, type ToastWithClose, toast } from '../toast/toast';
import { useDispatch } from '../../../store/hooks';

type Survey = {
  url: string;
  description: string;
  content?: string;
  cta: string;
  id: number;
};

const toastIdPrefix = 'survey-toast';
const getToastId = (surveyId: number) => `${toastIdPrefix}-${surveyId}`;
const surveyQueryKey = 'survey-toast';

export function SurveyToast() {
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const {
    claimCompetingPromptSlot,
    releaseCompetingPromptSlot,
    recordCompetingPromptShown,
    recordBlocker,
  } = useAppReview();
  const lastViewedUserSurvey = useSelector(getLastViewedUserSurvey);
  const isOptedIn = useSelector(getOptedIn);
  const consentDecisionMade = useSelector(getConsentDecisionMade);
  const basicFunctionality = useSelector(getUseExternalServices);
  const isUnlocked = useSelector(getIsUnlocked);
  const analyticsId = useSelector(getAnalyticsId);
  const isMetaMetricsEnabled = consentDecisionMade && isOptedIn;
  const shownToastIdRef = useRef<string | null>(null);

  const surveyUrl = `${ACCOUNTS_API_BASE_URL}/v1/users/${analyticsId}/surveys`;

  const canFetchSurvey =
    isUnlocked &&
    basicFunctionality &&
    Boolean(analyticsId) &&
    isMetaMetricsEnabled;

  const { data } = useQuery<Survey | null>({
    queryKey: [surveyQueryKey, analyticsId],
    enabled: canFetchSurvey,
    staleTime: process.env.IN_TEST ? 0 : DAY,
    queryFn: async ({ signal }) => {
      try {
        const response = await fetchWithCache({
          url: surveyUrl,
          fetchOptions: {
            method: 'GET',
            headers: {
              'x-metamask-clientproduct': 'metamask-extension',
            },
            signal,
          },
          functionName: 'fetchSurveys',
          cacheOptions: { cacheRefreshTime: process.env.IN_TEST ? 0 : DAY },
        });

        const _survey = response?.surveys as Survey;

        if (
          !_survey ||
          Object.keys(_survey).length === 0 ||
          _survey.id <= lastViewedUserSurvey
        ) {
          return null;
        }

        return _survey;
      } catch (error: unknown) {
        if (error instanceof Error && error.name !== 'AbortError') {
          console.error('Failed to fetch survey:', analyticsId, error);
        }
        throw error;
      }
    },
  });

  const survey = canFetchSurvey ? data : undefined;

  const trackAction = useCallback(
    (response: 'accept' | 'deny' | 'viewed') => {
      if (!isMetaMetricsEnabled || !survey) {
        return;
      }

      trackEvent(
        createEventBuilder(MetaMetricsEventName.SurveyToast)
          .addCategory(MetaMetricsEventCategory.Feedback)
          .addProperties({
            response,
            survey: survey.id,
          })
          .build(),
      );
    },
    [createEventBuilder, isMetaMetricsEnabled, survey, trackEvent],
  );

  const dismissSurvey = useCallback(
    (response: 'accept' | 'deny') => {
      if (!survey) {
        return;
      }

      dispatch(setLastViewedUserSurvey(survey.id));
      queryClient.invalidateQueries({
        queryKey: [surveyQueryKey, analyticsId],
      });
      trackAction(response);
      recordBlocker(AppReviewBlocker.CompetingPromptResponded);
      toast.dismiss(getToastId(survey.id));
    },
    [analyticsId, dispatch, queryClient, recordBlocker, survey, trackAction],
  );

  const handleActionClick = useCallback(() => {
    if (!survey) {
      return;
    }

    global.platform.openTab({
      url: survey.url,
    });
    dismissSurvey('accept');
  }, [dismissSurvey, survey]);

  useEffect(() => {
    if (!survey || survey.id <= lastViewedUserSurvey) {
      if (shownToastIdRef.current) {
        toast.dismiss(shownToastIdRef.current);
        shownToastIdRef.current = null;
      }
      return undefined;
    }

    let isCancelled = false;

    const showSurveyIfAllowed = async () => {
      const id = getToastId(survey.id);
      // Same survey already visible: skip re-show so effect dependency churn
      // (survey object identity, trackAction, etc.) does not emit duplicate
      // 'viewed' events or call recordCompetingPromptShown again.
      if (shownToastIdRef.current === id) {
        return;
      }

      const allowed = await claimCompetingPromptSlot(
        AppReviewCompetingPrompt.SurveyToast,
      );
      if (!allowed) {
        return;
      }

      // Re-check after the await: a concurrent show may have rendered this
      // survey already. Keep the slot (same owner) and skip a duplicate show.
      if (shownToastIdRef.current === id) {
        return;
      }

      if (isCancelled) {
        releaseCompetingPromptSlot(AppReviewCompetingPrompt.SurveyToast);
        return;
      }

      if (shownToastIdRef.current && shownToastIdRef.current !== id) {
        toast.dismiss(shownToastIdRef.current);
      }
      shownToastIdRef.current = id;

      trackAction('viewed');
      recordCompetingPromptShown(AppReviewCompetingPrompt.SurveyToast);

      toast.success(
        <ToastContent
          dataTestId={toastIdPrefix}
          title={survey.description}
          description={survey.content}
          actionText={survey.cta}
          onActionClick={handleActionClick}
        />,
        {
          id,
          duration: Infinity,
          icon: (
            <Icon
              className="self-start"
              name={IconName.Feedback}
              size={IconSize.Lg}
            />
          ),
          onClose: () => dismissSurvey('deny'),
        } as ToastWithClose,
      );
    };

    showSurveyIfAllowed();

    return () => {
      isCancelled = true;
    };
  }, [
    claimCompetingPromptSlot,
    dismissSurvey,
    handleActionClick,
    lastViewedUserSurvey,
    recordCompetingPromptShown,
    releaseCompetingPromptSlot,
    survey,
    trackAction,
  ]);

  useEffect(() => {
    return () => {
      if (shownToastIdRef.current) {
        toast.dismiss(shownToastIdRef.current);
        shownToastIdRef.current = null;
        releaseCompetingPromptSlot(AppReviewCompetingPrompt.SurveyToast);
      }
    };
  }, [releaseCompetingPromptSlot]);

  return null;
}
