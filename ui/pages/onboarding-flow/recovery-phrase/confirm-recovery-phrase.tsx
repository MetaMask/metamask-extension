import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import PropTypes from 'prop-types';
import {
  Box,
  ButtonIcon,
  ButtonIconSize,
  IconName,
  Text,
  TextVariant,
  TextColor,
  IconColor,
  TextAlign,
  BoxFlexDirection,
  BoxJustifyContent,
  BoxAlignItems,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { setSeedPhraseBackedUp, setSrpBackedUp } from '../../../store/actions';
import { MetaMetricsContext } from '../../../contexts/metametrics';
import { useAnalytics } from '../../../hooks/useAnalytics';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import {
  getHDEntropyIndex,
  getMetaMaskHdKeyrings,
} from '../../../selectors/selectors';
import {
  PREVIOUS_ROUTE,
  ONBOARDING_COMPLETION_ROUTE,
  ONBOARDING_METAMETRICS,
  ONBOARDING_REVEAL_SRP_ROUTE,
  MANAGE_WALLET_RECOVERY_ROUTE,
  SECURITY_AND_PASSWORD_ROUTE,
} from '../../../helpers/constants/routes';
import { TraceName } from '../../../../shared/lib/trace';
import { useIsFirefox } from '../../../hooks/useIsFirefox';
import { useOnboardingSearchParams } from '../hooks/useOnboardingSearchParams';
import { getSeedPhraseBackedUp } from '../../../ducks/metamask/metamask';
import { getIsSrpBackedUp } from '../../../selectors/multi-srp/multi-srp';
import { useDispatch } from '../../../store/hooks';
import { useOnboardingTrace } from '../../../contexts/onboarding-trace';
import ConfirmSrpModal from './confirm-srp-modal';
import RecoveryPhraseChips from './recovery-phrase-chips';

const QUIZ_WORDS_COUNT = 3;

const generateQuizWords = (
  secretRecoveryPhrase: string[],
): { index: number; word: string }[] => {
  const randomIndices = new Set();
  const srpLength = secretRecoveryPhrase.length;

  if (srpLength === 0) {
    return [];
  }

  while (randomIndices.size < QUIZ_WORDS_COUNT) {
    const randomIndex = Math.floor(Math.random() * srpLength);
    randomIndices.add(randomIndex);
  }

  const quizWords = Array.from(randomIndices).map((index) => {
    return {
      index: index as number,
      word: secretRecoveryPhrase[index as number],
    };
  });

  return quizWords;
};

export default function ConfirmRecoveryPhrase({ secretRecoveryPhrase = '' }) {
  const dispatch = useDispatch();

  const navigate = useNavigate();
  const t = useI18nContext();
  const isFirefox = useIsFirefox();
  const {
    isFromReminder,
    isFromSettingsSecurity,
    keyringId,
    previousPage,
    nextRouteQueryString,
  } = useOnboardingSearchParams();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { endJourney } = useOnboardingTrace();
  const { bufferedEndTrace } = useContext(MetaMetricsContext);
  const hdEntropyIndex = useSelector(getHDEntropyIndex);
  const hdKeyrings = useSelector(getMetaMaskHdKeyrings);
  const hasSeedPhraseBackedUp = useSelector(getSeedPhraseBackedUp);
  const isTargetSrpBackedUp = useSelector((state) =>
    keyringId ? getIsSrpBackedUp(state, keyringId) : hasSeedPhraseBackedUp,
  );

  const splitSecretRecoveryPhrase = useMemo(
    () => (secretRecoveryPhrase ? secretRecoveryPhrase.split(' ') : []),
    [secretRecoveryPhrase],
  );

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [matching, setMatching] = useState(false);
  const [quizWords, setQuizWords] = useState(
    generateQuizWords(splitSecretRecoveryPhrase),
  );

  useEffect(() => {
    if (!secretRecoveryPhrase) {
      navigate(
        `${ONBOARDING_REVEAL_SRP_ROUTE}${
          nextRouteQueryString ? `?${nextRouteQueryString}` : ''
        }`,
        { replace: true },
      );
    } else if (isTargetSrpBackedUp) {
      // if user has already done the Secure Wallet flow, we can redirect to the next page
      navigate(
        previousPage ??
          (isFirefox || isFromReminder
            ? ONBOARDING_COMPLETION_ROUTE
            : ONBOARDING_METAMETRICS),
        { replace: true },
      );
    }
  }, [
    navigate,
    secretRecoveryPhrase,
    nextRouteQueryString,
    isTargetSrpBackedUp,
    isFromReminder,
    isFirefox,
    previousPage,
  ]);

  const resetQuizWords = useCallback(() => {
    const newQuizWords = generateQuizWords(splitSecretRecoveryPhrase);
    setQuizWords(newQuizWords);
  }, [splitSecretRecoveryPhrase]);

  const handleQuizInput = useCallback(
    (inputValue: { index: number; word: string }[]) => {
      const isNotAnswered = inputValue.some(
        (answer: { word: string }) => !answer.word,
      );
      if (isNotAnswered) {
        return;
      }

      const copySplitSrp = [...splitSecretRecoveryPhrase];
      inputValue.forEach((answer: { index: number; word: string }) => {
        copySplitSrp[answer.index] = answer.word;
      });
      const nextAnswerSrp = copySplitSrp.join(' ');
      setMatching(nextAnswerSrp === secretRecoveryPhrase);
      setShowConfirmModal(true);
    },
    [secretRecoveryPhrase, splitSecretRecoveryPhrase],
  );

  const handleConfirmedPhrase = useCallback(() => {
    if (keyringId) {
      dispatch(setSrpBackedUp(keyringId, true));
      if (hdKeyrings[0]?.metadata?.id === keyringId) {
        dispatch(setSeedPhraseBackedUp(true));
      }
    } else {
      dispatch(setSeedPhraseBackedUp(true));
    }
    trackEvent(
      createEventBuilder(
        MetaMetricsEventName.OnboardingWalletSecurityPhraseConfirmed,
      )
        .addCategory(MetaMetricsEventCategory.Onboarding)
        .addProperties({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          hd_entropy_index: hdEntropyIndex,
        })
        .build(),
    );
    bufferedEndTrace?.({ name: TraceName.OnboardingNewSrpCreateWallet });
    endJourney({ success: true });

    if (previousPage) {
      navigate(previousPage, { replace: true });
      return;
    }

    if (isFromReminder && isFromSettingsSecurity) {
      navigate(SECURITY_AND_PASSWORD_ROUTE, { replace: true });
      return;
    }

    const nextRoute =
      isFirefox || isFromReminder
        ? ONBOARDING_COMPLETION_ROUTE
        : ONBOARDING_METAMETRICS;

    navigate(
      `${nextRoute}${nextRouteQueryString ? `?${nextRouteQueryString}` : ''}`,
      { replace: true },
    );
  }, [
    dispatch,
    hdEntropyIndex,
    hdKeyrings,
    isFirefox,
    navigate,
    createEventBuilder,
    trackEvent,
    isFromReminder,
    isFromSettingsSecurity,
    keyringId,
    previousPage,
    nextRouteQueryString,
    bufferedEndTrace,
    endJourney,
  ]);

  const onClose = useCallback(() => {
    navigate(MANAGE_WALLET_RECOVERY_ROUTE, { replace: true });
  }, [navigate]);

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      justifyContent={BoxJustifyContent.Start}
      gap={6}
      className="recovery-phrase recovery-phrase__confirm h-full"
      data-testid="confirm-recovery-phrase"
    >
      <Box>
        {showConfirmModal && (
          <ConfirmSrpModal
            isError={!matching}
            onContinue={handleConfirmedPhrase}
            onClose={() => {
              resetQuizWords();
              setShowConfirmModal(false);
            }}
          />
        )}
        {isFromReminder && isFromSettingsSecurity ? (
          <Box
            className="recovery-phrase__header grid w-full"
            alignItems={BoxAlignItems.Center}
            gap={1}
            marginBottom={4}
          >
            <ButtonIcon
              iconName={IconName.ArrowLeft}
              color={IconColor.IconDefault}
              size={ButtonIconSize.Md}
              data-testid="reveal-recovery-phrase-confirm-back-button"
              onClick={() => navigate(PREVIOUS_ROUTE)}
              ariaLabel={t('back')}
            />
            <Text variant={TextVariant.HeadingSm} textAlign={TextAlign.Center}>
              {t('confirmRecoveryPhraseTitleSettings')}
            </Text>
            <ButtonIcon
              iconName={IconName.Close}
              color={IconColor.IconDefault}
              size={ButtonIconSize.Md}
              data-testid="reveal-recovery-phrase-confirm-close-button"
              onClick={onClose}
              ariaLabel={t('close')}
            />
          </Box>
        ) : (
          <>
            <Box
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Start}
              marginBottom={4}
              className="w-full"
            >
              <ButtonIcon
                iconName={IconName.ArrowLeft}
                color={IconColor.IconDefault}
                size={ButtonIconSize.Md}
                data-testid="confirm-recovery-phrase-back-button"
                onClick={() => navigate(PREVIOUS_ROUTE)}
                ariaLabel={t('back')}
              />
            </Box>
            <Box
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Start}
              marginBottom={4}
              className="w-full"
            >
              <Text variant={TextVariant.HeadingLg}>
                {t('confirmRecoveryPhraseTitle')}
              </Text>
            </Box>
          </>
        )}
        <Box>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {t('confirmRecoveryPhraseDetails')}
          </Text>
        </Box>
        {splitSecretRecoveryPhrase.length > 0 && (
          <RecoveryPhraseChips
            secretRecoveryPhrase={splitSecretRecoveryPhrase}
            quizWords={quizWords}
            confirmPhase
            setInputValue={handleQuizInput}
          />
        )}
      </Box>
    </Box>
  );
}

ConfirmRecoveryPhrase.propTypes = {
  secretRecoveryPhrase: PropTypes.string,
};
