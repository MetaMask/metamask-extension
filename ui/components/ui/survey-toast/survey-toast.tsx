import React, { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { Icon, IconName, IconSize } from '@metamask/design-system-react';
import fetchWithCache from '../../../../shared/lib/fetch-with-cache';
import { DAY } from '../../../../shared/constants/time';
import { useAnalytics } from '../../../hooks/useAnalytics';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import {
  getLastViewedUserSurvey,
  getAnalyticsId,
  getConsentDecisionMade,
  getOptedIn,
} from '../../../selectors';
import { getIsUnlocked } from '../../../ducks/metamask/base-selectors';
import { ACCOUNTS_API_BASE_URL } from '../../../../shared/constants/accounts';
import { setLastViewedUserSurvey } from '../../../store/actions';
import { ToastContent, type ToastWithClose, toast } from '../toast/toast';
import { useDispatch } from '../../../store/hooks';
import type { BasicFunctionalityToken } from '../../../../shared/lib/basic-functionality-token';
import { getBasicFunctionalityTokenSelector } from '../../../selectors/basic-functionality-token';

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

// The survey endpoint is a MetaMask-hosted external service.
export const fetchSurveys = async (
  _token: BasicFunctionalityToken,
  url: string,
  signal: AbortSignal,
) =>
  fetchWithCache({
    url,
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

export function SurveyToast() {
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const lastViewedUserSurvey = useSelector(getLastViewedUserSurvey);
  const isOptedIn = useSelector(getOptedIn);
  const consentDecisionMade = useSelector(getConsentDecisionMade);
  const basicFunctionalityToken = useSelector(
    getBasicFunctionalityTokenSelector,
  );
  const isUnlocked = useSelector(getIsUnlocked);
  const analyticsId = useSelector(getAnalyticsId);
  const isMetaMetricsEnabled = consentDecisionMade && isOptedIn;
  const shownToastIdRef = useRef<string | null>(null);

  const surveyUrl = `${ACCOUNTS_API_BASE_URL}/v1/users/${analyticsId}/surveys`;

  const canFetchSurvey =
    isUnlocked &&
    basicFunctionalityToken !== undefined &&
    Boolean(analyticsId) &&
    isMetaMetricsEnabled;

  const { data } = useQuery<Survey | null>({
    queryKey: [surveyQueryKey, analyticsId],
    enabled: canFetchSurvey,
    staleTime: process.env.IN_TEST ? 0 : DAY,
    queryFn: async ({ signal }) => {
      try {
        if (!basicFunctionalityToken) {
          return null;
        }
        const response = await fetchSurveys(
          basicFunctionalityToken,
          surveyUrl,
          signal,
        );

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
    (response: 'accept' | 'deny') => {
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
      toast.dismiss(getToastId(survey.id));
    },
    [analyticsId, dispatch, queryClient, survey, trackAction],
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
      return;
    }

    const id = getToastId(survey.id);
    if (shownToastIdRef.current && shownToastIdRef.current !== id) {
      toast.dismiss(shownToastIdRef.current);
    }
    shownToastIdRef.current = id;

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
  }, [dismissSurvey, handleActionClick, lastViewedUserSurvey, survey]);

  useEffect(() => {
    return () => {
      if (shownToastIdRef.current) {
        toast.dismiss(shownToastIdRef.current);
      }
    };
  }, []);

  return null;
}
