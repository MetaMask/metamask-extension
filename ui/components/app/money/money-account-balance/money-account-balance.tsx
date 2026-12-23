import React from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  BoxAlignItems,
  BoxBackgroundColor,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  SensitiveText,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { PopoverPosition } from '../../../component-library';
import { getPreferences } from '../../../../../shared/lib/selectors/preferences';
import { selectMoneyHomeScreenCardEnabled } from '../../../../selectors/money/money-account-feature-flags';
import { MONEY_HOME_ROUTE } from '../../../../helpers/constants/routes';
import { isMoneyBalanceFunded } from '../../../../helpers/money/format';
import { transitionForward } from '../../../ui/transition';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { useMoneyAccountBalance } from '../../../../hooks/money/useMoneyAccountBalance';
import { useMoneyAccountDeposit } from '../../../../hooks/money/useMoneyAccountDeposit';
import { useMoneyAccountInfo } from '../../../../hooks/money/useMoneyAccountInfo';
import { useMoneyVaultApy } from '../../../../hooks/money/useMoneyVaultApy';
import { useMoneyVaultMigration } from '../../../../hooks/money/useMoneyVaultMigration';
import { useMoneyAnalytics } from '../../../../hooks/money/useMoneyAnalytics';
import { useTrackOnce } from '../../../../hooks/useTrackOnce';
import {
  MoneyButtonIntent,
  MoneyButtonType,
  MoneyComponentName,
  MoneyScreenName,
  MoneyTooltipName,
  MoneyTooltipType,
} from '../../../../pages/money/constants/money-events';
import { TooltipText } from '../tooltip-text';

export const MONEY_ACCOUNT_BALANCE_TEST_ID = 'money-account-balance';
export const MONEY_ACCOUNT_BALANCE_SUMMARY_TEST_ID =
  'money-account-balance-summary';
export const MONEY_ACCOUNT_BALANCE_VALUE_TEST_ID =
  'money-account-balance-value';
export const MONEY_ACCOUNT_BALANCE_LAST_KNOWN_TEST_ID =
  'money-account-balance-last-known';
export const MONEY_ACCOUNT_BALANCE_APY_TEST_ID = 'money-account-balance-apy';
export const MONEY_ACCOUNT_BALANCE_APY_SKELETON_TEST_ID =
  'money-account-balance-apy-skeleton';
export const MONEY_ACCOUNT_BALANCE_SKELETON_TEST_ID =
  'money-account-balance-skeleton';
export const MONEY_ACCOUNT_BALANCE_INFO_TEST_ID = 'money-account-balance-info';
export const MONEY_ACCOUNT_BALANCE_ADD_BUTTON_TEST_ID =
  'money-account-balance-add-button';
export const MONEY_ACCOUNT_BALANCE_ADD_SECTION_TEST_ID =
  'money-account-balance-add-section';

const Balance = ({
  fiatBalance,
  isLoading,
  privacyMode,
  isLastKnown,
}: {
  fiatBalance: string | undefined;
  isLoading: boolean;
  privacyMode: boolean;
  isLastKnown: boolean;
}) => {
  const t = useI18nContext();

  return (
    <>
      {isLoading ? (
        // 24px matches the HeadingMd line-height of the balance text so
        // the row doesn't shift when the figure arrives.
        <Skeleton
          height={24}
          width={100}
          data-testid={MONEY_ACCOUNT_BALANCE_SKELETON_TEST_ID}
        />
      ) : (
        // The last-known caption (16px) is absorbed by the card's bottom
        // padding via -mb-4 so the row keeps its height when it appears.
        <Box
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Start}
          className={isLastKnown ? '-mb-4 shrink-0' : 'shrink-0'}
        >
          <SensitiveText
            variant={TextVariant.HeadingMd}
            isHidden={privacyMode}
            fontWeight={FontWeight.Medium}
            data-testid={MONEY_ACCOUNT_BALANCE_VALUE_TEST_ID}
          >
            {fiatBalance}
          </SensitiveText>

          {isLastKnown ? (
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              className="whitespace-nowrap"
              data-testid={MONEY_ACCOUNT_BALANCE_LAST_KNOWN_TEST_ID}
            >
              {t('moneyBalanceLastKnown')}
            </Text>
          ) : null}
        </Box>
      )}
    </>
  );
};

const Add = ({
  onAddClick,
  isDepositLoading,
  isDisabled,
  moneyAccountEmpty,
}: {
  onAddClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  isDepositLoading: boolean;
  isDisabled: boolean;
  moneyAccountEmpty: boolean;
}) => {
  const t = useI18nContext();

  return (
    <Button
      size={ButtonSize.Md}
      variant={
        // If the user has no balance this is a primary CTA
        moneyAccountEmpty ? ButtonVariant.Primary : ButtonVariant.Secondary
      }
      className="w-full"
      isLoading={isDepositLoading}
      isDisabled={isDisabled || isDepositLoading}
      data-testid={MONEY_ACCOUNT_BALANCE_ADD_BUTTON_TEST_ID}
      onClick={onAddClick}
    >
      {t('moneyAdd')}
    </Button>
  );
};

/**
 * The Money Account balance, or nothing.
 *
 * ## When it renders nothing
 *
 * Three things make this render nothing, and all do so rather than showing a
 * placeholder.
 *
 * **Home card flag off.** `moneyHomeScreenCardEnabled` hides this card on its
 * own, without touching the rest of the Money surface. It cannot show the card
 * when the Money Account feature itself is off.
 *
 * **No Money Account.** `useMoneyAccountInfo` reports the feature flag being
 * off, the account not being upgraded, and the availability gate not having
 * answered yet all as `hasMoneyAccount: false` — so this is a single check, not
 * three, and there is no state in which the surface flashes on and then
 * disappears.
 *
 * **No live balance, no last-known one, and not loading.** A fetch failure
 * before any success. Showing `$0.00` would assert a zero balance that has not
 * been observed.
 *
 * ## Loading shows a skeleton, not nothing
 *
 * While the first fetch is in flight and there is no figure to show, the row
 * renders with a skeleton in the balance slot — the same treatment mobile's
 * `MoneyBalanceCard` uses — rather than popping into existence when the
 * balance arrives.
 *
 * ## The last-known balance is labelled as such
 *
 * When the live balance is unavailable but a last-known figure exists for this
 * account and currency, it is shown with an explicit "last known" label. The
 * figure is the whole point of persisting it, but presenting an old number as
 * the current one is exactly the failure the persistence guard exists to
 * prevent, so it is never shown bare.
 *
 * That last-known value survives navigation within this UI instance only — the
 * redux tree here is not rehydrated on restart, so a reopened extension starts
 * with no fallback until the value is mirrored into controller state.
 *
 * ## APY uses the same vault query as Money Home
 *
 * The card shows the effective APY of the current holdings, not the rate
 * offered by an entitlement or a new deposit. While the rate is loading,
 * a skeleton occupies the APY slot; an unavailable rate is omitted.
 *
 * ## Click targets
 *
 * The label, APY and balance section opens Money Home, by click or from the
 * keyboard. The Add section, the button and the padding around it, starts a
 * deposit. The deposit handler sits on that section rather than the whole card
 * so a drag from the summary into the Add section cannot start a deposit.
 *
 * @returns The balance row, or `null`.
 */
export const MoneyAccountBalance = () => {
  const t = useI18nContext();
  const navigate = useNavigate();
  const { privacyMode } = useSelector(getPreferences);
  const isHomeCardEnabled = useSelector(selectMoneyHomeScreenCardEnabled);
  const { hasMoneyAccount } = useMoneyAccountInfo();
  const isVaultEnabled = isHomeCardEnabled && hasMoneyAccount;
  const {
    tokenTotal,
    totalFiatFormatted,
    lastKnownTotalFiatFormatted,
    isBalanceLoading,
  } = useMoneyAccountBalance({ enabled: isVaultEnabled });
  const { currentVault, isLoading: isVaultMigrationLoading } =
    useMoneyVaultMigration({ enabled: isVaultEnabled });
  const {
    apyPercentFormatted: vaultApyPercentFormatted,
    isApyLoading: isVaultApyLoading,
  } = useMoneyVaultApy({ enabled: isVaultEnabled, vault: currentVault });
  const apyPercentFormatted = isVaultMigrationLoading
    ? undefined
    : vaultApyPercentFormatted;
  const isApyLoading =
    isVaultMigrationLoading ||
    (apyPercentFormatted === undefined && isVaultApyLoading);
  const {
    initiateDeposit,
    isDisabled: isDepositDisabled,
    isLoading: isDepositLoading,
  } = useMoneyAccountDeposit();
  const {
    trackButtonClicked,
    trackSurfaceClicked,
    trackComponentViewed,
    trackTooltipClicked,
  } = useMoneyAnalytics({
    screenName: MoneyScreenName.WalletHome,
    componentName: MoneyComponentName.BalanceCard,
  });

  const fiatBalance = totalFiatFormatted ?? lastKnownTotalFiatFormatted;
  const isLoading = isBalanceLoading && fiatBalance === undefined;
  const isLastKnown = totalFiatFormatted === undefined && !isLoading;
  const showApySkeleton = isApyLoading && !apyPercentFormatted;
  const isVisible =
    isHomeCardEnabled &&
    hasMoneyAccount &&
    (fiatBalance !== undefined || isLoading);
  const moneyAccountEmpty =
    isLoading ||
    (tokenTotal !== undefined && !isMoneyBalanceFunded(tokenTotal));

  useTrackOnce(isVisible, trackComponentViewed);

  if (!isVisible) {
    return null;
  }

  const openMoneyHome = () => {
    trackSurfaceClicked({
      redirectTarget: MoneyScreenName.MoneyHome,
    });
    transitionForward(() => navigate(MONEY_HOME_ROUTE));
  };

  const handleSummaryClick = (event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    openMoneyHome();
  };

  const handleSummaryKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMoneyHome();
    }
  };

  const startDeposit = () => {
    if (isDepositLoading || isDepositDisabled) {
      return;
    }
    trackButtonClicked({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.AddMoney,
      labelKey: 'moneyAdd',
      redirectTarget: MoneyScreenName.MoneyDeposit,
    });
    initiateDeposit({
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.WalletHome,
        componentName: MoneyComponentName.BalanceCard,
      },
    });
  };

  const handleAddClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    startDeposit();
  };

  const handleInfoOpen = () => {
    trackTooltipClicked({
      tooltipName: MoneyTooltipName.MoneyBalance,
      tooltipType: MoneyTooltipType.Info,
    });
  };

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Stretch}
      justifyContent={BoxJustifyContent.Between}
      backgroundColor={BoxBackgroundColor.BackgroundSection}
      className="w-full rounded-2xl"
      data-testid={MONEY_ACCOUNT_BALANCE_TEST_ID}
    >
      <Box
        flexDirection={BoxFlexDirection.Column}
        justifyContent={BoxJustifyContent.Center}
        gap={1}
        padding={4}
        className="min-w-0 flex-1 cursor-pointer rounded-l-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        role="link"
        tabIndex={0}
        onClick={handleSummaryClick}
        onKeyDown={handleSummaryKeyDown}
        data-testid={MONEY_ACCOUNT_BALANCE_SUMMARY_TEST_ID}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          <TooltipText
            text={t('money')}
            position={PopoverPosition.Auto}
            data-testid={MONEY_ACCOUNT_BALANCE_INFO_TEST_ID}
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            onOpen={handleInfoOpen}
            popoverStyle={{
              maxWidth: 315,
              paddingTop: '12px',
              paddingBottom: '16px',
            }}
          >
            <Box flexDirection={BoxFlexDirection.Column} gap={4}>
              <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
                {t('moneyBalanceInfoBody')}
              </Text>
              <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
                {t('moneyBalanceInfoWithdrawals')}
              </Text>
            </Box>
          </TooltipText>

          {showApySkeleton ? (
            // 22px matches the bodyMd line-height of the APY text so the
            // row doesn't shift when the figure arrives.
            <Skeleton
              height={22}
              width={72}
              data-testid={MONEY_ACCOUNT_BALANCE_APY_SKELETON_TEST_ID}
            />
          ) : (
            apyPercentFormatted && (
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                color={TextColor.SuccessDefault}
                data-testid={MONEY_ACCOUNT_BALANCE_APY_TEST_ID}
              >
                {t('moneyApy', [apyPercentFormatted])}
              </Text>
            )
          )}
        </Box>
        <Balance
          fiatBalance={fiatBalance}
          isLoading={isLoading}
          privacyMode={privacyMode}
          isLastKnown={isLastKnown}
        />
      </Box>

      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        padding={4}
        className="cursor-pointer rounded-r-2xl"
        onClick={startDeposit}
        data-testid={MONEY_ACCOUNT_BALANCE_ADD_SECTION_TEST_ID}
      >
        <Add
          moneyAccountEmpty={moneyAccountEmpty}
          onAddClick={handleAddClick}
          isDepositLoading={isDepositLoading}
          isDisabled={isDepositDisabled}
        />
      </Box>
    </Box>
  );
};

export default MoneyAccountBalance;
