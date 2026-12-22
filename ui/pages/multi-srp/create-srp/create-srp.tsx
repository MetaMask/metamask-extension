import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { AccountWalletType, type AccountWalletId } from '@metamask/account-api';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextAlign,
  TextButton,
  TextButtonSize,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { SECOND } from '../../../../shared/constants/time';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { getErrorMessage } from '../../../../shared/lib/error';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { useMessenger } from '../../../hooks/useMessenger';
import { useDispatch } from '../../../store/hooks';
import { forceUpdateMetamaskState } from '../../../store/actions';
import { getMetaMaskHdKeyrings } from '../../../selectors';
import { getWalletsWithAccounts } from '../../../selectors/multichain-accounts/account-tree';
import { DEFAULT_ROUTE } from '../../../helpers/constants/routes';
import { toast, ToastContent } from '../../../components/ui/toast/toast';
import Spinner from '../../../components/ui/spinner';
import SRPDetailsModal from '../../../components/app/srp-details-modal';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0021): route-isolation backlog
import RecoveryPhraseChips from '../../onboarding-flow/recovery-phrase/recovery-phrase-chips';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0021): route-isolation backlog
import ConfirmSrpModal from '../../onboarding-flow/recovery-phrase/confirm-srp-modal';
import type { CreateSrpRouteMessenger } from './messenger';

const WALLET_CREATED_TOAST_ID = 'new-wallet-created-toast';
const AUTO_HIDE_TOAST_DELAY = 5 * SECOND;
const QUIZ_WORDS_COUNT = 3;
const CREATE_WALLET_SOURCE = 'create_wallet';

type CreateSrpStep = 'creating' | 'error' | 'review' | 'confirm';

const generateQuizWords = (
  secretRecoveryPhrase: string[],
): { index: number; word: string }[] => {
  const randomIndices = new Set<number>();
  const srpLength = secretRecoveryPhrase.length;

  if (srpLength === 0) {
    return [];
  }

  while (randomIndices.size < QUIZ_WORDS_COUNT) {
    const randomIndex = Math.floor(Math.random() * srpLength);
    randomIndices.add(randomIndex);
  }

  return Array.from(randomIndices).map((index) => ({
    index,
    word: secretRecoveryPhrase[index],
  }));
};

export const CreateSrp = () => {
  const t = useI18nContext();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const messenger = useMessenger<CreateSrpRouteMessenger>();
  const { trackEvent, createEventBuilder } = useAnalytics();

  const walletsWithAccounts = useSelector(getWalletsWithAccounts);
  const hdKeyrings = useSelector(getMetaMaskHdKeyrings);

  const [step, setStep] = useState<CreateSrpStep>('creating');
  const [secretRecoveryPhrase, setSecretRecoveryPhrase] = useState('');
  const [keyringId, setKeyringId] = useState('');
  const [phraseRevealed, setPhraseRevealed] = useState(false);
  const [showSrpDetailsModal, setShowSrpDetailsModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [matching, setMatching] = useState(false);
  const [quizWords, setQuizWords] = useState<{ index: number; word: string }[]>(
    [],
  );

  // Prevents duplicate SRP creation on React StrictMode double-effect or rapid retry clicks.
  const isCreatingRef = useRef(false);
  const hasAutoTriggeredRef = useRef(false);

  const splitSecretRecoveryPhrase = useMemo(
    () => (secretRecoveryPhrase ? secretRecoveryPhrase.split(' ') : []),
    [secretRecoveryPhrase],
  );

  const walletName = useMemo(() => {
    if (keyringId) {
      const walletId =
        `${AccountWalletType.Entropy}:${keyringId}` as AccountWalletId;
      const name = walletsWithAccounts?.[walletId]?.metadata?.name;
      if (name) {
        return name;
      }
    }
    return `Wallet ${Math.max(hdKeyrings.length, 1)}`;
  }, [hdKeyrings.length, keyringId, walletsWithAccounts]);

  const showWalletCreatedToastAndNavigateHome = useCallback(() => {
    toast.success(
      <ToastContent
        dataTestId={WALLET_CREATED_TOAST_ID}
        title={t('walletCreatedToast', [walletName])}
      />,
      {
        id: WALLET_CREATED_TOAST_ID,
        duration: AUTO_HIDE_TOAST_DELAY,
      },
    );
    navigate(DEFAULT_ROUTE, { replace: true });
  }, [navigate, t, walletName]);

  const handleCreateWallet = useCallback(async () => {
    if (isCreatingRef.current) {
      return;
    }
    isCreatingRef.current = true;
    setStep('creating');

    try {
      const result = await messenger.call(
        'OnboardingController:createNewSrpWallet',
      );
      await forceUpdateMetamaskState(dispatch);

      trackEvent(
        createEventBuilder(
          MetaMetricsEventName.CreateSecretRecoveryPhraseCompleted,
        )
          .addCategory(MetaMetricsEventCategory.Accounts)
          .build(),
      );

      setSecretRecoveryPhrase(result.secretRecoveryPhrase);
      setKeyringId(result.keyringId);
      setStep('review');
    } catch (error) {
      isCreatingRef.current = false;
      trackEvent(
        createEventBuilder(
          MetaMetricsEventName.CreateSecretRecoveryPhraseFailed,
        )
          .addCategory(MetaMetricsEventCategory.Accounts)
          .addProperties({
            // eslint-disable-next-line @typescript-eslint/naming-convention
            error_message: getErrorMessage(error),
          })
          .build(),
      );
      setStep('error');
    }
  }, [createEventBuilder, dispatch, messenger, trackEvent]);

  useEffect(() => {
    if (hasAutoTriggeredRef.current) {
      return;
    }
    hasAutoTriggeredRef.current = true;
    // eslint-disable-next-line no-void
    void handleCreateWallet();
  }, [handleCreateWallet]);

  const handleRevealPhrase = useCallback(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEventName.OnboardingWalletSecurityPhraseRevealed,
      )
        .addCategory(MetaMetricsEventCategory.Onboarding)
        .addProperties({
          source: CREATE_WALLET_SOURCE,
        })
        .build(),
    );
    setPhraseRevealed(true);
  }, [createEventBuilder, trackEvent]);

  const handleContinueToConfirm = useCallback(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEventName.OnboardingWalletSecurityPhraseWrittenDown,
      )
        .addCategory(MetaMetricsEventCategory.Onboarding)
        .addProperties({
          source: CREATE_WALLET_SOURCE,
        })
        .build(),
    );
    setQuizWords(generateQuizWords(splitSecretRecoveryPhrase));
    setStep('confirm');
  }, [createEventBuilder, splitSecretRecoveryPhrase, trackEvent]);

  const handleRemindLater = useCallback(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEventName.OnboardingWalletSecuritySkipInitiated,
      )
        .addCategory(MetaMetricsEventCategory.Onboarding)
        .addProperties({
          source: CREATE_WALLET_SOURCE,
        })
        .build(),
    );
    trackEvent(
      createEventBuilder(
        MetaMetricsEventName.OnboardingWalletSecuritySkipConfirmed,
      )
        .addCategory(MetaMetricsEventCategory.Onboarding)
        .addProperties({
          source: CREATE_WALLET_SOURCE,
        })
        .build(),
    );
    showWalletCreatedToastAndNavigateHome();
  }, [createEventBuilder, showWalletCreatedToastAndNavigateHome, trackEvent]);

  const handleQuizInput = useCallback(
    (inputValue: { index: number; word: string }[]) => {
      const isNotAnswered = inputValue.some((answer) => !answer.word);
      if (isNotAnswered) {
        return;
      }

      const copySplitSrp = [...splitSecretRecoveryPhrase];
      inputValue.forEach((answer) => {
        copySplitSrp[answer.index] = answer.word;
      });
      setMatching(copySplitSrp.join(' ') === secretRecoveryPhrase);
      setShowConfirmModal(true);
    },
    [secretRecoveryPhrase, splitSecretRecoveryPhrase],
  );

  const handleConfirmedPhrase = useCallback(async () => {
    if (keyringId) {
      await messenger.call(
        'OnboardingController:setSrpBackedUp',
        keyringId,
        true,
      );
      await forceUpdateMetamaskState(dispatch);
    }

    trackEvent(
      createEventBuilder(
        MetaMetricsEventName.OnboardingWalletSecurityPhraseConfirmed,
      )
        .addCategory(MetaMetricsEventCategory.Onboarding)
        .addProperties({
          source: CREATE_WALLET_SOURCE,
        })
        .build(),
    );

    showWalletCreatedToastAndNavigateHome();
  }, [
    createEventBuilder,
    dispatch,
    keyringId,
    messenger,
    showWalletCreatedToastAndNavigateHome,
    trackEvent,
  ]);

  const resetQuizWords = useCallback(() => {
    setQuizWords(generateQuizWords(splitSecretRecoveryPhrase));
  }, [splitSecretRecoveryPhrase]);

  if (step === 'creating') {
    return (
      <Box
        flexDirection={BoxFlexDirection.Column}
        justifyContent={BoxJustifyContent.Center}
        alignItems={BoxAlignItems.Center}
        gap={4}
        className="mx-auto size-full max-w-[490px] p-6"
        data-testid="create-srp-loading"
      >
        <Spinner color="var(--color-primary-default)" />
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          textAlign={TextAlign.Center}
        >
          {t('creatingNewWallet')}
        </Text>
      </Box>
    );
  }

  if (step === 'error') {
    return (
      <Box
        flexDirection={BoxFlexDirection.Column}
        justifyContent={BoxJustifyContent.Center}
        alignItems={BoxAlignItems.Center}
        gap={4}
        className="mx-auto size-full max-w-[490px] p-6"
        data-testid="create-srp-error"
      >
        <Icon
          name={IconName.Danger}
          size={IconSize.Xl}
          color={IconColor.ErrorDefault}
        />
        <Text variant={TextVariant.HeadingMd} textAlign={TextAlign.Center}>
          {t('createNewWalletErrorTitle')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          textAlign={TextAlign.Center}
        >
          {t('createNewWalletErrorDescription')}
        </Text>
        <Box
          flexDirection={BoxFlexDirection.Column}
          gap={3}
          className="mt-4 w-full"
        >
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            className="w-full"
            data-testid="create-srp-retry-button"
            onClick={handleCreateWallet}
          >
            {t('tryAgain')}
          </Button>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            className="w-full"
            data-testid="create-srp-cancel-button"
            onClick={() => navigate(DEFAULT_ROUTE, { replace: true })}
          >
            {t('cancel')}
          </Button>
        </Box>
      </Box>
    );
  }

  if (step === 'confirm') {
    return (
      <Box
        flexDirection={BoxFlexDirection.Column}
        justifyContent={BoxJustifyContent.Start}
        gap={6}
        className="mx-auto size-full max-w-[490px] overflow-y-auto p-4 sm:p-6"
        data-testid="create-srp-confirm"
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
              data-testid="create-srp-confirm-back-button"
              onClick={() => setStep('review')}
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
          <Box>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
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

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      justifyContent={BoxJustifyContent.Between}
      alignItems={BoxAlignItems.Center}
      gap={6}
      className="mx-auto size-full max-w-[490px] overflow-y-auto p-4 sm:p-6"
      data-testid="create-srp-review"
    >
      <Box>
        {showSrpDetailsModal && (
          <SRPDetailsModal onClose={() => setShowSrpDetailsModal(false)} />
        )}
        <Box
          justifyContent={BoxJustifyContent.Start}
          marginBottom={4}
          className="w-full"
        >
          <Text variant={TextVariant.HeadingLg}>
            {t('seedPhraseReviewTitle')}
          </Text>
        </Box>
        <Box>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {t('seedPhraseReviewDetails', [
              <TextButton
                key="seedPhraseReviewDetails"
                onClick={() => setShowSrpDetailsModal(true)}
                className="w-fit hover:bg-transparent active:bg-transparent"
              >
                {t('secretRecoveryPhrase')}
              </TextButton>,
            ])}
          </Text>
        </Box>
        <RecoveryPhraseChips
          secretRecoveryPhrase={splitSecretRecoveryPhrase}
          phraseRevealed={phraseRevealed}
          revealPhrase={handleRevealPhrase}
        />
      </Box>
      <Box className="w-full" flexDirection={BoxFlexDirection.Column} gap={4}>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          data-testid="recovery-phrase-continue"
          className="w-full"
          disabled={!phraseRevealed}
          onClick={handleContinueToConfirm}
        >
          {t('continue')}
        </Button>
        <TextButton
          size={TextButtonSize.BodyMd}
          onClick={handleRemindLater}
          className="w-full hover:bg-transparent active:bg-transparent"
          data-testid="create-srp-remind-later"
        >
          {t('secureWalletRemindLaterButton')}
        </TextButton>
      </Box>
    </Box>
  );
};
