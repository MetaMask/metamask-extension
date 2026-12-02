import React, { useCallback, useState } from 'react';
import { useSelector } from 'react-redux';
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
  FontWeight,
  IconColor,
  IconName,
  SensitiveText,
  SensitiveTextLength,
  Skeleton,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import {
  hasBalanceSliceValue,
  type BalanceSliceData,
  type BalanceSliceKey,
} from '../../../../shared/lib/balance-breakdown';
import { getPreferences } from '../../../../shared/lib/selectors/preferences';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useFormatters } from '../../../hooks/useFormatters';
import { useMoneyAccountDeposit } from '../../../hooks/money/useMoneyAccountDeposit';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import {
  MoneyButtonIntent,
  MoneyButtonType,
  MoneyComponentName,
  MoneyFtueEntryPoint,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalOverlay,
} from '../../component-library';

export const BALANCE_BREAKDOWN_ROW_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-row-${key}`;
export const BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-percentage-${key}`;
export const BALANCE_BREAKDOWN_VALUE_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-value-${key}`;
export const BALANCE_BREAKDOWN_SKELETON_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-skeleton-${key}`;
export const BALANCE_BREAKDOWN_ERROR_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-error-${key}`;
export const BALANCE_BREAKDOWN_ERROR_MODAL_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-error-modal-${key}`;
export const BALANCE_BREAKDOWN_APY_TEST_ID = 'balance-breakdown-apy';
export const BALANCE_BREAKDOWN_APY_SKELETON_TEST_ID =
  'balance-breakdown-apy-skeleton';
export const BALANCE_BREAKDOWN_MONEY_ADD_TEST_ID =
  'balance-breakdown-money-add';

const SLICE_LABEL_KEYS: Record<BalanceSliceKey, string> = {
  money: 'money',
  tokens: 'tokens',
  perps: 'perps',
  predict: 'predictions',
  defi: 'defi',
};

const ALLOCATION_THRESHOLD = 0.01;
const ALLOCATION_FORMAT: Intl.NumberFormatOptions = {
  style: 'percent',
  maximumFractionDigits: 0,
};

const MoneyAddButton = () => {
  const t = useI18nContext();
  const {
    initiateDeposit,
    isDisabled: isDepositDisabled,
    isLoading: isDepositLoading,
  } = useMoneyAccountDeposit();
  const { trackButtonClicked } = useMoneyAnalytics({
    screenName: MoneyScreenName.WalletHome,
    componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
  });

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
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
        entryPoint: MoneyFtueEntryPoint.WalletHome,
        componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
      },
    });
  };

  return (
    <Button
      size={ButtonSize.Sm}
      variant={ButtonVariant.Secondary}
      className="shrink-0 px-4"
      isLoading={isDepositLoading}
      isDisabled={isDepositDisabled || isDepositLoading}
      onClick={handleClick}
      data-testid={BALANCE_BREAKDOWN_MONEY_ADD_TEST_ID}
    >
      {t('moneyAdd')}
    </Button>
  );
};

export type BalanceBreakdownRowProps = {
  slice: BalanceSliceData;
  userCurrency: string;
  onClick: () => void;
};

/**
 * One product row under the wallet overview: the product, its share of the
 * total and its balance. The Money row also carries the APY and an Add
 * button. A failed balance shows a warning that explains the dash.
 *
 * @param props - The row props.
 * @param props.slice - The product slice.
 * @param props.userCurrency - The user's display currency.
 * @param props.onClick - Opens the product.
 * @returns The row.
 */
export const BalanceBreakdownRow = ({
  slice,
  userCurrency,
  onClick,
}: BalanceBreakdownRowProps) => {
  const t = useI18nContext();
  const { privacyMode } = useSelector(getPreferences);
  const { formatCurrency, formatNumber } = useFormatters();
  const [isErrorModalOpen, setIsErrorModalOpen] = useState(false);

  const label = t(SLICE_LABEL_KEYS[slice.key]);
  const isLoading = slice.status === 'loading';
  const hasError = slice.status === 'error';
  const isMoneyRow = slice.key === 'money';

  let percentageLabel: string | null = null;
  // A subtotal is displayable, but not a complete allocation percentage.
  if (slice.status === 'ready') {
    if (slice.percentOfTotal === 0) {
      percentageLabel = formatNumber(0, ALLOCATION_FORMAT);
    } else if (slice.percentOfTotal < ALLOCATION_THRESHOLD) {
      percentageLabel = `<${formatNumber(ALLOCATION_THRESHOLD, ALLOCATION_FORMAT)}`;
    } else {
      percentageLabel = formatNumber(slice.percentOfTotal, ALLOCATION_FORMAT);
    }
  }

  const formattedValue = formatCurrency(slice.valueFiat, userCurrency);
  const zeroValue = formatCurrency(0, userCurrency);
  let displayValue = formattedValue;
  if (slice.status === 'error' || slice.status === 'ineligible') {
    displayValue = '—';
  } else if (slice.valueFiat > 0 && formattedValue === zeroValue) {
    displayValue = `<${formattedValue}`;
  }
  const valueColor =
    hasBalanceSliceValue[slice.status] && slice.valueFiat === 0
      ? TextColor.TextAlternative
      : TextColor.TextDefault;

  const apyLabel =
    slice.apyPercent === undefined
      ? undefined
      : t('moneyApy', [
          `${formatNumber(slice.apyPercent, { maximumFractionDigits: 1 })}%`,
        ]);

  const errorAccessibilityLabel = t('balanceBreakdownErrorAccessibilityLabel');
  const rowAccessibilityLabel = [
    label,
    !privacyMode && hasBalanceSliceValue[slice.status]
      ? displayValue
      : undefined,
    privacyMode ? undefined : percentageLabel,
    privacyMode ? undefined : apyLabel,
    hasError ? errorAccessibilityLabel : undefined,
  ]
    .filter(Boolean)
    .join(', ');

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick();
    }
  };

  const handleErrorClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      setIsErrorModalOpen(true);
    },
    [],
  );
  const handleErrorModalClose = useCallback(() => {
    setIsErrorModalOpen(false);
  }, []);

  const balanceText = (
    <SensitiveText
      variant={TextVariant.BodyMd}
      color={valueColor}
      isHidden={privacyMode}
      length={SensitiveTextLength.Medium}
      className={
        hasError
          ? undefined
          : 'underline decoration-dotted decoration-[8%] underline-offset-[32%]'
      }
      data-testid={BALANCE_BREAKDOWN_VALUE_TEST_ID(slice.key)}
    >
      {displayValue}
    </SensitiveText>
  );

  return (
    <>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        gap={2}
        className="min-h-10 w-full cursor-pointer rounded-lg hover:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        role="button"
        tabIndex={0}
        aria-label={rowAccessibilityLabel}
        onClick={onClick}
        onKeyDown={handleKeyDown}
        data-testid={BALANCE_BREAKDOWN_ROW_TEST_ID(slice.key)}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
          className="min-w-0 flex-1"
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
            className="min-w-0 shrink"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
              className="shrink-0"
            >
              {label}
            </Text>
            {percentageLabel ? (
              <>
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                >
                  •
                </Text>
                <SensitiveText
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                  isHidden={privacyMode}
                  length={SensitiveTextLength.Short}
                  className="shrink truncate"
                  data-testid={BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID(slice.key)}
                >
                  {percentageLabel}
                </SensitiveText>
              </>
            ) : null}
          </Box>
          {isMoneyRow && slice.apyLoading ? (
            <Skeleton
              height={20}
              width={60}
              className="shrink-0"
              data-testid={BALANCE_BREAKDOWN_APY_SKELETON_TEST_ID}
            />
          ) : null}
          {isMoneyRow && !slice.apyLoading && apyLabel ? (
            <Tag
              className="shrink-0 self-center py-0.5"
              data-testid={BALANCE_BREAKDOWN_APY_TEST_ID}
            >
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                color={TextColor.SuccessDefault}
              >
                {apyLabel}
              </Text>
            </Tag>
          ) : null}
        </Box>
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          {isMoneyRow ? <MoneyAddButton /> : null}
          {hasError ? (
            <ButtonIcon
              iconName={IconName.Danger}
              iconProps={{ color: IconColor.IconAlternative }}
              size={ButtonIconSize.Sm}
              ariaLabel={errorAccessibilityLabel}
              onClick={handleErrorClick}
              data-testid={BALANCE_BREAKDOWN_ERROR_TEST_ID(slice.key)}
            />
          ) : null}
          <Skeleton
            hideChildren={isLoading}
            data-testid={BALANCE_BREAKDOWN_SKELETON_TEST_ID(slice.key)}
          >
            {balanceText}
          </Skeleton>
        </Box>
      </Box>
      {hasError && isErrorModalOpen ? (
        <Modal
          isOpen
          onClose={handleErrorModalClose}
          data-testid={BALANCE_BREAKDOWN_ERROR_MODAL_TEST_ID(slice.key)}
        >
          <ModalOverlay />
          <ModalContent>
            <ModalHeader onClose={handleErrorModalClose}>
              {t('balanceBreakdownErrorTitle')}
            </ModalHeader>
            <ModalBody>
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {t('balanceBreakdownErrorDescription', [label])}
              </Text>
            </ModalBody>
          </ModalContent>
        </Modal>
      ) : null}
    </>
  );
};

export default BalanceBreakdownRow;
