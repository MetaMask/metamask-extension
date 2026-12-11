import React, { useCallback, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import BigNumber from 'bignumber.js';
import classnames from 'clsx';
import {
  BannerAlert,
  BannerAlertSeverity,
  Button,
  ButtonSize,
  ButtonVariant,
  FontFamily,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  SensitiveText,
  Skeleton,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import {
  DEFAULT_ROUTE,
  MONEY_ACTIVITY_ROUTE,
  MONEY_EARN_ROUTE,
  MONEY_HOW_IT_WORKS_ROUTE,
} from '../../helpers/constants/routes';
import { PopoverPosition } from '../../components/component-library';
import { TooltipText } from '../../components/app/money/tooltip-text';
import { useAppLayout } from '../../contexts/app-layout';
import { useScrollContainerGutterWidth } from '../../contexts/scroll-container';
import { useI18nContext } from '../../hooks/useI18nContext';
import { useMoneyAccountAvailability } from '../../hooks/money/use-money-account-availability';
import { useMoneyAccountLifecycle } from '../../hooks/money/use-money-account-lifecycle';
import { useOpenMoneyFtueOnFirstVisit } from '../../hooks/money/use-open-money-ftue-on-first-visit';
import { useUpgradeMoneyAccount } from '../../hooks/money/use-upgrade-money-account';
import { useMoneyDepositTokens } from '../../hooks/money/use-money-deposit-tokens';
import { useMoneyAccountBalance } from '../../hooks/money/useMoneyAccountBalance';
import { useMoneyVaultState } from '../../hooks/money/useMoneyVaultState';
import { MoneyVaultStatus } from '../../helpers/money/money-vault-state';
import { useMoneyAddDepositToken } from '../../hooks/money/use-money-add-deposit-token';
import { useMoneyAccountInterest } from '../../hooks/money/useMoneyAccountInterest';
import { useMoneyAccountWithdrawal } from '../../hooks/money/useMoneyAccountWithdrawal';
import { useMoneyActivityItems } from '../../hooks/money/use-money-activity-items';
import { useMoneyActivityItemClick } from '../../hooks/money/use-money-activity-item-click';
import { useMoneyAnalytics } from '../../hooks/money/useMoneyAnalytics';
import { useTrackOnce } from '../../hooks/useTrackOnce';
import {
  isMoneyBalanceFunded,
  moneyFormatUsd,
} from '../../helpers/money/format';
import { selectMoneyEarningSectionEnabled } from '../../selectors/money/money-account-feature-flags';
import { getPrivacyMode } from '../../selectors/selectors';
import { reportMoneyError } from '../../helpers/money/report-money-error';
import {
  MONEY_URLS,
  MoneyBottomSheetName,
  MoneyButtonIntent,
  MoneyButtonType,
  MoneyComponentName,
  MoneyOnboardingStepAction,
  MoneyScreenName,
  MoneyTooltipName,
  MoneyTooltipType,
} from './constants/money-events';
import {
  MoneyActivityList,
  MAX_PREVIEW_ITEMS,
} from './components/money-activity-list';
import {
  MoneyCondensedInfoCards,
  type MoneyCondensedInfoCardClick,
} from './components/money-condensed-info-cards';
import { MoneyMoreMenu } from './components/money-more-menu';
import { MoneyPotentialEarnings } from './components/money-potential-earnings';
import { MoneyEarnings } from './components/money-earnings';
import { MoneySectionDivider } from './components/money-section-divider';
import { MoneyActivityFilter } from './utils/money-activity-filters';
import { MoneyTransferSheet } from './components/money-transfer-sheet';

/**
 * Whether Send on Money home opens the "Send funds to" sheet.
 *
 * Off for now: External address and Bank account have not shipped, so the
 * sheet offers a single real destination and Send goes straight to the
 * withdrawal confirmation instead. Flip back to `true` to reinstate the menu
 * once those destinations ship — the sheet itself is left untouched.
 */
const IS_MONEY_TRANSFER_SHEET_ENABLED: boolean = false;

const ACTION_BUTTON_ROW_BUTTON_COUNT = 2;
const ONBOARDING_TOTAL_STEPS = 2;
const MONEY_ONBOARDING_ARTWORK = './images/money-onboarding-stepper-step-1.png';
const FORMATTED_ZERO = moneyFormatUsd(new BigNumber(0));

const formatInterestEarned = (value: string | undefined) => {
  if (value === undefined) {
    return undefined;
  }

  let earnings: BigNumber;
  try {
    earnings = new BigNumber(value);
  } catch {
    return undefined;
  }

  if (earnings.isNaN() || !earnings.isFinite()) {
    return undefined;
  }

  const formatted = moneyFormatUsd(earnings.abs());
  if (formatted === FORMATTED_ZERO) {
    return formatted;
  }
  if (earnings.greaterThan(0)) {
    return `+${formatted}`;
  }
  return earnings.lessThan(0) ? `-${formatted}` : formatted;
};

type ActionButtonProps = {
  icon: IconName;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  testId?: string;
  isWideLayout: boolean;
};

const MoneyActionButton = ({
  icon,
  label,
  onClick,
  disabled,
  testId,
  isWideLayout,
}: ActionButtonProps) => {
  return (
    <Button
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Lg}
      startIconName={icon}
      startIconProps={
        isWideLayout
          ? undefined
          : { size: IconSize.Lg, color: IconColor.IconDefault }
      }
      textProps={isWideLayout ? undefined : { variant: TextVariant.BodySm }}
      isDisabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={classnames(
        'flex-1',
        !isWideLayout &&
          'h-[76px] flex-col gap-y-0.5 rounded-xl px-0 opacity-100',
      )}
    >
      {label}
    </Button>
  );
};

export function MoneyHomePage() {
  const t = useI18nContext();
  const scrollbarGutterWidth = useScrollContainerGutterWidth();
  const navigate = useNavigate();
  const { isWideLayout } = useAppLayout();
  const [isTransferSheetOpen, setIsTransferSheetOpen] = useState(false);
  const { availability, isLoading: isAvailabilityLoading } =
    useMoneyAccountAvailability();
  const {
    isLifecycleUnavailable,
    isReadOnly,
    isLoading: isLifecycleLoading,
  } = useMoneyAccountLifecycle();
  const isMoneyAccountReadOnly = isReadOnly || isLifecycleUnavailable;
  useOpenMoneyFtueOnFirstVisit({
    isAvailable: availability.isAvailable && !isMoneyAccountReadOnly,
    isLoading: isAvailabilityLoading || isLifecycleLoading,
  });
  useUpgradeMoneyAccount();
  const {
    isBalanceFetchError,
    isBalanceLoading,
    lastKnownTotalFiatFormatted,
    refetchBalance,
    tokenTotal,
    totalFiatFormatted,
    totalFiatRaw,
  } = useMoneyAccountBalance({
    enabled: availability.isAvailable,
    includeApy: false,
  });
  const {
    status: vaultStatus,
    apyDecimal,
    apyPercent,
    apyPercentFormatted,
    isLoading: isApyLoading,
    isPositionsError,
    refetchPositions,
  } = useMoneyVaultState({ enabled: availability.isAvailable });
  const isMoneyEarningSectionEnabled = useSelector(
    selectMoneyEarningSectionEnabled,
  );
  const isFunded = isMoneyBalanceFunded(tokenTotal);
  const { last30DaysQuery, sinceInceptionQuery } = useMoneyAccountInterest({
    enabled:
      availability.isAvailable && isMoneyEarningSectionEnabled && isFunded,
  });
  const projectedMonthlyEarnings = useMemo(() => {
    if (totalFiatRaw === undefined || apyDecimal === undefined) {
      return FORMATTED_ZERO;
    }

    const earnings = new BigNumber(totalFiatRaw)
      .times(apyDecimal.toString())
      .dividedBy(12);
    if (earnings.isNaN() || !earnings.isFinite()) {
      return FORMATTED_ZERO;
    }

    const formatted = moneyFormatUsd(earnings);
    return formatted === FORMATTED_ZERO ? formatted : `+${formatted}`;
  }, [apyDecimal, totalFiatRaw]);
  const monthlyEarnings =
    formatInterestEarned(last30DaysQuery.data?.interest_earned_usd) ??
    projectedMonthlyEarnings;
  const lifetimeEarnings = sinceInceptionQuery.isError
    ? undefined
    : formatInterestEarned(sinceInceptionQuery.data?.interest_earned_usd);
  const isMonthlyEarningsLoading =
    last30DaysQuery.isLoading ||
    (formatInterestEarned(last30DaysQuery.data?.interest_earned_usd) ===
      undefined &&
      (isApyLoading || isBalanceLoading));
  const isLifetimeEarningsLoading =
    !sinceInceptionQuery.isError && sinceInceptionQuery.isLoading;
  const { tokens: depositTokens, isNoFeeToken } = useMoneyDepositTokens();
  const privacyMode = useSelector(getPrivacyMode);
  const {
    items: activityItems,
    hasMore: hasMoreActivity,
    isSettling: isActivitySettling,
  } = useMoneyActivityItems({
    fill: { bucket: MoneyActivityFilter.All, count: MAX_PREVIEW_ITEMS },
  });
  const handleActivityItemClick = useMoneyActivityItemClick({
    screenName: MoneyScreenName.MoneyHome,
  });
  const { handleAddToken, initiateDeposit, isDepositLoading } =
    useMoneyAddDepositToken({
      screenName: MoneyScreenName.MoneyHome,
      tokenRowComponentName:
        MoneyComponentName.PotentialEarningsSectionTokenRow,
    });
  const { initiateWithdrawal, isLoading: isWithdrawLoading } =
    useMoneyAccountWithdrawal();
  const {
    trackButtonClicked,
    trackScreenViewed,
    trackSurfaceClicked,
    trackTooltipClicked,
  } = useMoneyAnalytics({
    screenName: MoneyScreenName.MoneyHome,
  });
  const { trackOnboardingEvent } = useMoneyAnalytics({
    screenName: MoneyScreenName.MoneyHome,
    componentName: MoneyComponentName.OnboardingCard,
  });
  const isPageLoading =
    isAvailabilityLoading ||
    isLifecycleLoading ||
    (availability.isAvailable && isBalanceLoading);

  useTrackOnce(!isPageLoading && availability.isAvailable, trackScreenViewed);

  const handleViewAllActivity = useCallback(() => {
    trackSurfaceClicked({
      componentName: MoneyComponentName.ActivitySectionHeader,
      redirectTarget: MoneyScreenName.MoneyActivity,
    });
    navigate(MONEY_ACTIVITY_ROUTE);
  }, [navigate, trackSurfaceClicked]);
  const handleViewAllEarnTokens = useCallback(() => {
    trackSurfaceClicked({
      componentName: MoneyComponentName.PotentialEarningsSectionHeader,
      redirectTarget: MoneyScreenName.MoneyPotentialEarnings,
    });
    navigate(MONEY_EARN_ROUTE);
  }, [navigate, trackSurfaceClicked]);
  const handleHowItWorksHeaderClick = useCallback(() => {
    trackSurfaceClicked({
      componentName: MoneyComponentName.HowItWorksSectionHeader,
      redirectTarget: MoneyScreenName.MoneyHowItWorks,
    });
  }, [trackSurfaceClicked]);
  const handleCondensedInfoCardClick = useCallback(
    (card: MoneyCondensedInfoCardClick) => trackSurfaceClicked(card),
    [trackSurfaceClicked],
  );
  const handleApyTooltipOpen = useCallback(() => {
    trackTooltipClicked({
      tooltipName: MoneyTooltipName.Apy,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.BalanceSummaryApy,
    });
  }, [trackTooltipClicked]);
  const handleMonthlyEarningsTooltipOpen = useCallback(() => {
    trackTooltipClicked({
      tooltipName: MoneyTooltipName.MonthlyEarnings,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.EarningsSection,
    });
  }, [trackTooltipClicked]);
  const handleLifetimeEarningsTooltipOpen = useCallback(() => {
    trackTooltipClicked({
      tooltipName: MoneyTooltipName.LifetimeEarnings,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.EarningsSection,
    });
  }, [trackTooltipClicked]);
  const handleProjectionTooltipOpen = useCallback(() => {
    trackTooltipClicked({
      tooltipName: MoneyTooltipName.EarnOnYourCrypto,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.PotentialEarningsProjectedAmount,
    });
  }, [trackTooltipClicked]);
  const handleAddFundsFromActionRow = useCallback(() => {
    if (isMoneyAccountReadOnly) {
      return;
    }

    trackButtonClicked({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.AddMoney,
      componentName: MoneyComponentName.ActionButtonRow,
      labelKey: 'moneyAdd',
      redirectTarget: MoneyScreenName.MoneyDeposit,
      buttonPosition: 1,
      buttonRowButtonCount: ACTION_BUTTON_ROW_BUTTON_COUNT,
    });
    initiateDeposit({
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.MoneyHome,
        componentName: MoneyComponentName.ActionButtonRow,
      },
    });
  }, [initiateDeposit, isMoneyAccountReadOnly, trackButtonClicked]);
  const handleAddFundsFromFundCard = useCallback(() => {
    if (isMoneyAccountReadOnly) {
      return;
    }

    trackOnboardingEvent({
      step: 1,
      stepTitleKey: 'moneyOnboardingFundTitle',
      totalSteps: ONBOARDING_TOTAL_STEPS,
      stepAction: MoneyOnboardingStepAction.DepositInitiated,
      redirectTarget: MoneyScreenName.MoneyDeposit,
    });
    initiateDeposit({
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.MoneyHome,
        componentName: MoneyComponentName.OnboardingCard,
      },
    });
  }, [initiateDeposit, isMoneyAccountReadOnly, trackOnboardingEvent]);
  const handleLearnMore = useCallback(() => {
    trackButtonClicked({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.LearnMore,
      componentName: MoneyComponentName.WhatYouGetSection,
      labelKey: 'moneyLearnMore',
      redirectTarget: MONEY_URLS.MONEY_LANDING,
    });
    global.platform.openTab({ url: MONEY_URLS.MONEY_LANDING });
  }, [trackButtonClicked]);
  const handleSend = useCallback(() => {
    if (isMoneyAccountReadOnly) {
      return;
    }

    trackButtonClicked({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.TransferMoney,
      componentName: MoneyComponentName.ActionButtonRow,
      labelKey: 'moneySend',
      redirectTarget: IS_MONEY_TRANSFER_SHEET_ENABLED
        ? MoneyBottomSheetName.TransferMoneySheet
        : MoneyScreenName.MoneyTransfer,
      buttonPosition: 2,
      buttonRowButtonCount: ACTION_BUTTON_ROW_BUTTON_COUNT,
    });

    if (IS_MONEY_TRANSFER_SHEET_ENABLED) {
      setIsTransferSheetOpen(true);
      return;
    }

    initiateWithdrawal().catch((error: unknown) => {
      console.error('[MoneyHomePage] Withdrawal initiation failed', error);
    });
  }, [initiateWithdrawal, isMoneyAccountReadOnly, trackButtonClicked]);
  const handleCloseTransferSheet = useCallback(() => {
    setIsTransferSheetOpen(false);
  }, []);

  const header = (
    <header
      className="flex items-center justify-between pb-2 pl-4 pt-4"
      style={{ paddingRight: `calc(1rem - ${scrollbarGutterWidth}px)` }}
    >
      <Text variant={TextVariant.HeadingLg} fontWeight={FontWeight.Bold}>
        {t('money')}
      </Text>
      {isPageLoading ? null : <MoneyMoreMenu />}
    </header>
  );

  if (isPageLoading) {
    return (
      <div className="min-h-full" data-testid="money-home-loading">
        {header}
        <div className="flex flex-col gap-4 p-4">
          <Skeleton className="h-14 w-36 md:h-[75px]" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!availability.isAvailable) {
    return <Navigate to={DEFAULT_ROUTE} replace />;
  }

  const isLastKnownBalance =
    totalFiatFormatted === undefined &&
    lastKnownTotalFiatFormatted !== undefined;
  const showFundedLayout = isFunded || isLastKnownBalance;
  const balanceDisplay =
    totalFiatFormatted ??
    lastKnownTotalFiatFormatted ??
    t('moneyBalanceUnavailable');
  const apyDisplay = apyPercentFormatted;

  const earnOnYourCryptoSection =
    depositTokens.length > 0 ? (
      <>
        <MoneyPotentialEarnings
          tokens={depositTokens}
          apyDecimal={apyDecimal}
          apyPercent={apyPercent}
          isNoFeeToken={isNoFeeToken}
          privacyMode={privacyMode}
          onAddToken={handleAddToken}
          onViewAll={handleViewAllEarnTokens}
          onProjectionTooltipOpen={handleProjectionTooltipOpen}
          isAddDisabled={isMoneyAccountReadOnly || isDepositLoading}
        />
        <MoneySectionDivider />
      </>
    ) : null;
  const activitySection =
    activityItems.length > 0 || isActivitySettling ? (
      <>
        <MoneyActivityList
          items={activityItems}
          privacyMode={privacyMode}
          onViewAll={handleViewAllActivity}
          onItemClick={handleActivityItemClick}
          hasMore={hasMoreActivity}
          isSettling={isActivitySettling}
        />
        <MoneySectionDivider />
      </>
    ) : null;

  return (
    <>
      <div className="min-h-full pb-5" data-testid="money-home-page">
        {header}

        {isReadOnly ? (
          <div className="px-4 pt-2">
            <BannerAlert
              severity={BannerAlertSeverity.Info}
              title={t('moneyMfaReadOnlyBannerTitle')}
              description={t('moneyMfaReadOnlyBannerDescription')}
              data-testid="money-mfa-read-only-banner"
            />
          </div>
        ) : null}

        {isLifecycleUnavailable ? (
          <div className="px-4 pt-2">
            <BannerAlert
              severity={BannerAlertSeverity.Warning}
              title={t('moneyLifecycleUnavailableBannerTitle')}
              description={t('moneyLifecycleUnavailableBannerDescription')}
              data-testid="money-lifecycle-unavailable-banner"
            />
          </div>
        ) : null}

        {isBalanceFetchError ? (
          <div className="px-4 pt-2">
            <BannerAlert
              severity={BannerAlertSeverity.Warning}
              title={t('moneyBalanceUnavailable')}
              description={t('moneyBalanceUnavailableBannerDescription')}
              actionButtonLabel={t('moneyBalanceRetry')}
              actionButtonOnClick={() => {
                if (isPositionsError) {
                  refetchPositions();
                }
                refetchBalance().catch((error) => {
                  reportMoneyError(
                    '[Money Account] Balance retry failed',
                    error,
                    { query: 'fetchBalanceWithFallback' },
                  );
                });
              }}
              data-testid="money-balance-unavailable-banner"
            />
          </div>
        ) : null}

        <div className="mb-5 flex flex-col items-center gap-2 px-4 pt-2 wide-layout:items-start">
          <div className="flex w-full max-w-[784px] flex-col gap-1 wide-layout:max-w-none wide-layout:items-start sm:items-center">
            <SensitiveText
              variant={TextVariant.AmountDisplayLg}
              fontFamily={FontFamily.Hero}
              isHidden={privacyMode}
              data-testid="money-balance"
            >
              {balanceDisplay}
            </SensitiveText>
            {isLastKnownBalance ? (
              <Text
                variant={TextVariant.BodyXs}
                color={TextColor.TextAlternative}
                data-testid="money-home-last-known"
              >
                {t('moneyBalanceLastKnown')}
              </Text>
            ) : null}
            <div className="flex flex-col items-center gap-1">
              <div className="flex h-6 items-center gap-1">
                {isApyLoading && !apyDisplay ? (
                  <Skeleton className="h-4 w-24" />
                ) : (
                  <>
                    {apyDisplay ? (
                      <TooltipText
                        text={t('moneyApy', [apyDisplay])}
                        variant={TextVariant.BodyMd}
                        className="text-success-default"
                        position={PopoverPosition.Auto}
                        popoverStyle={{ maxWidth: 315 }}
                        onOpen={handleApyTooltipOpen}
                        data-testid="money-home-apy"
                      >
                        <div className="flex flex-col gap-4">
                          <Text variant={TextVariant.BodyMd}>
                            {vaultStatus === MoneyVaultStatus.Premium
                              ? t('moneyHomeApyTooltipEarningPremium', [
                                  apyDisplay,
                                ])
                              : t('moneyHomeApyTooltipEarning', [apyDisplay])}
                          </Text>
                          {vaultStatus === MoneyVaultStatus.Upgrading ||
                          vaultStatus === MoneyVaultStatus.Downgrading ? (
                            <Text variant={TextVariant.BodyMd}>
                              {vaultStatus === MoneyVaultStatus.Upgrading
                                ? t('moneyHomeApyTooltipUpgrading')
                                : t('moneyHomeApyTooltipDowngrading')}
                            </Text>
                          ) : null}
                          <Text variant={TextVariant.BodyMd}>
                            {t('moneyHomeApyTooltip')}
                          </Text>
                          <Text variant={TextVariant.BodyMd}>
                            {t('moneyHomeApyTooltipPoweredBy')}
                          </Text>
                        </div>
                      </TooltipText>
                    ) : null}
                    {vaultStatus === MoneyVaultStatus.Premium ? (
                      <Tag data-testid="money-home-premium-tag">
                        {t('moneyApyPremiumTag')}
                      </Tag>
                    ) : null}
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.TextAlternative}
                    >
                      {apyDisplay ? `• ${t('moneyMusd')}` : t('moneyMusd')}
                    </Text>
                  </>
                )}
              </div>
              {vaultStatus === MoneyVaultStatus.Upgrading ||
              vaultStatus === MoneyVaultStatus.Downgrading ? (
                <div
                  className="inline-flex items-center gap-1 rounded-full bg-background-alternative px-2 py-0.5"
                  data-testid="money-home-vault-transition-pill"
                >
                  <Icon
                    name={IconName.Loading}
                    size={IconSize.Xs}
                    color={IconColor.IconAlternative}
                    className="animate-spin"
                  />
                  <Text
                    variant={TextVariant.BodyXs}
                    color={TextColor.TextAlternative}
                  >
                    {vaultStatus === MoneyVaultStatus.Upgrading
                      ? t('moneyApyUpgradingPill')
                      : t('moneyApyDowngradingPill')}
                  </Text>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-2 flex w-full max-w-[389px] gap-2 self-start pt-2 wide-layout:mb-2 wide-layout:max-w-sm wide-layout:self-auto sm:self-center">
            <MoneyActionButton
              icon={IconName.Add}
              label={t('moneyAdd')}
              onClick={handleAddFundsFromActionRow}
              disabled={isMoneyAccountReadOnly || isDepositLoading}
              testId="money-add-button"
              isWideLayout={isWideLayout}
            />
            <MoneyActionButton
              icon={IconName.Arrow2UpRight}
              label={t('moneySend')}
              onClick={handleSend}
              disabled={
                isMoneyAccountReadOnly ||
                (!IS_MONEY_TRANSFER_SHEET_ENABLED && isWithdrawLoading)
              }
              testId="money-send-button"
              isWideLayout={isWideLayout}
            />
          </div>

          {showFundedLayout ? null : (
            <section
              data-testid="money-fund-card"
              className="mt-1 flex w-full max-w-[389px] flex-col gap-4 overflow-hidden rounded-2xl bg-background-muted p-4 wide-layout:max-w-none wide-layout:flex-row"
            >
              <img
                src={MONEY_ONBOARDING_ARTWORK}
                alt=""
                className="h-[185px] w-full rounded-[14px] object-cover wide-layout:h-auto wide-layout:w-56 wide-layout:shrink-0 wide-layout:self-stretch"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-4 wide-layout:items-start wide-layout:justify-center">
                <div>
                  <h2 className="text-s-heading-lg font-bold">
                    {apyDisplay
                      ? t('moneyEarnApyTitle', [apyDisplay])
                      : t('moneyEarnTitle')}
                  </h2>
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                    className="mt-1"
                  >
                    {apyDisplay
                      ? t('moneyFundDescriptionWithApy', [apyDisplay])
                      : t('moneyFundDescription')}
                  </Text>
                </div>
                <Button
                  className="w-full wide-layout:w-auto"
                  isLoading={isDepositLoading}
                  isDisabled={isMoneyAccountReadOnly || isDepositLoading}
                  onClick={handleAddFundsFromFundCard}
                >
                  {t('addFunds')}
                </Button>
              </div>
            </section>
          )}
        </div>

        <div className={`mx-auto w-full ${showFundedLayout ? '' : 'mt-3'}`}>
          {showFundedLayout ? (
            <>
              {isMoneyEarningSectionEnabled ? (
                <>
                  <MoneyEarnings
                    monthlyEarnings={monthlyEarnings}
                    lifetimeEarnings={lifetimeEarnings}
                    isMonthlyLoading={isMonthlyEarningsLoading}
                    isLifetimeLoading={isLifetimeEarningsLoading}
                    privacyMode={privacyMode}
                    onMonthlyTooltipOpen={handleMonthlyEarningsTooltipOpen}
                    onLifetimeTooltipOpen={handleLifetimeEarningsTooltipOpen}
                  />
                  <MoneySectionDivider />
                </>
              ) : null}
              {activitySection}
              {earnOnYourCryptoSection}
              <MoneyCondensedInfoCards
                onCardClick={handleCondensedInfoCardClick}
              />
            </>
          ) : (
            <>
              <section className="px-4 py-3">
                <Link
                  to={MONEY_HOW_IT_WORKS_ROUTE}
                  onClick={handleHowItWorksHeaderClick}
                  className="flex items-center gap-1 text-left text-inherit no-underline"
                  data-testid="money-how-it-works-header"
                >
                  <Text
                    variant={TextVariant.HeadingMd}
                    fontWeight={FontWeight.Bold}
                  >
                    {t('moneyHowItWorks')}
                  </Text>
                  <Icon
                    name={IconName.ArrowRight}
                    size={IconSize.Md}
                    color={IconColor.IconAlternative}
                  />
                </Link>
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                  className="mt-2"
                  data-testid="money-how-it-works-description"
                >
                  {apyDisplay
                    ? t('moneyHowItWorksDescriptionWithApy', [
                        <span key="apy" className="text-success-default">
                          {t('moneyApy', [apyDisplay])}
                        </span>,
                      ])
                    : t('moneyHowItWorksDescription')}
                </Text>
              </section>

              <MoneySectionDivider />
              {activitySection}
              {earnOnYourCryptoSection}

              <section className="px-4 py-3">
                <Text
                  variant={TextVariant.HeadingMd}
                  fontWeight={FontWeight.Bold}
                >
                  {t('moneyBenefits')}
                </Text>
                <ul className="mt-3 flex flex-col gap-3">
                  {[
                    apyDisplay
                      ? t('moneyBenefitAutoEarnWithApy', [
                          <span key="apy" className="text-success-default">
                            {`~${t('moneyApy', [apyDisplay])}`}
                          </span>,
                        ])
                      : t('moneyBenefitAutoEarn'),
                    t('moneyBenefitStablecoin'),
                    t('moneyBenefitLiquidity'),
                    t('moneyBenefitSend'),
                  ].map((benefit, index) => (
                    <li
                      key={
                        typeof benefit === 'string'
                          ? benefit
                          : `benefit-${index}`
                      }
                      className="flex items-start gap-3"
                    >
                      <Icon
                        name={IconName.Check}
                        size={IconSize.Md}
                        color={IconColor.SuccessDefault}
                        className="mt-0.5 shrink-0"
                      />
                      <Text
                        variant={TextVariant.BodyMd}
                        data-testid={
                          index === 0 ? 'money-benefit-auto-earn' : undefined
                        }
                      >
                        {benefit}
                      </Text>
                    </li>
                  ))}
                </ul>
                <Button
                  variant={ButtonVariant.Secondary}
                  className="mt-4 w-full"
                  onClick={handleLearnMore}
                  data-testid="money-learn-more"
                >
                  {t('moneyLearnMore')}
                </Button>
              </section>
            </>
          )}
        </div>
      </div>
      {isTransferSheetOpen ? (
        <MoneyTransferSheet
          isOpen={isTransferSheetOpen}
          onClose={handleCloseTransferSheet}
        />
      ) : null}
    </>
  );
}

export default MoneyHomePage;
