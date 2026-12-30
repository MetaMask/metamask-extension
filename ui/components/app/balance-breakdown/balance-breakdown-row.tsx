import React, { useCallback, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'clsx';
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
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  SensitiveText,
  SensitiveTextLength,
  Skeleton,
  Tag,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { hasBalanceSliceValue } from '../../../../shared/lib/balance-breakdown/constants';
import type {
  BalanceSliceData,
  BalanceSliceKey,
} from '../../../../shared/lib/balance-breakdown/types';
import { getPreferences } from '../../../../shared/lib/selectors/preferences';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useFormatters } from '../../../hooks/useFormatters';
import { useMoneyAccountDeposit } from '../../../hooks/money/useMoneyAccountDeposit';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import {
  MoneyButtonIntent,
  MoneyButtonType,
  MoneyComponentName,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import { MoneyGeoBlockModal } from './money-geo-block-modal';

export const BALANCE_BREAKDOWN_ROW_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-row-${key}`;
export const BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-percentage-${key}`;
export const BALANCE_BREAKDOWN_VALUE_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-value-${key}`;
export const BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID = (key: BalanceSliceKey) =>
  `balance-breakdown-row-button-${key}`;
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

  const handleClick = () => {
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
        componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
      },
    });
  };

  return (
    <Button
      size={ButtonSize.Sm}
      variant={ButtonVariant.Primary}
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

type FormatNumber = ReturnType<typeof useFormatters>['formatNumber'];

/**
 * The share of the total a ready slice represents.
 *
 * @param slice - The slice.
 * @param formatNumber - The number formatter.
 * @returns The label, or `null` when the slice has no complete share (for
 * example a partial subtotal).
 */
const getPercentageLabel = (
  slice: BalanceSliceData,
  formatNumber: FormatNumber,
): string | null => {
  if (slice.status !== 'ready') {
    return null;
  }
  if (
    slice.percentOfTotal <= 0 ||
    slice.percentOfTotal >= ALLOCATION_THRESHOLD
  ) {
    return formatNumber(slice.percentOfTotal, ALLOCATION_FORMAT);
  }
  return `<${formatNumber(ALLOCATION_THRESHOLD, ALLOCATION_FORMAT)}`;
};

type BalanceBreakdownErrorModalProps = {
  sliceKey: BalanceSliceKey;
  label: string;
  onClose: () => void;
};

const BalanceBreakdownErrorModal = ({
  sliceKey,
  label,
  onClose,
}: BalanceBreakdownErrorModalProps) => {
  const t = useI18nContext();

  return (
    <Modal
      isOpen
      onClose={onClose}
      data-testid={BALANCE_BREAKDOWN_ERROR_MODAL_TEST_ID(sliceKey)}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader
          onClose={onClose}
          closeButtonProps={{ ariaLabel: t('close') }}
        >
          {t('balanceBreakdownErrorTitle')}
        </ModalHeader>
        <ModalBody>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {t('balanceBreakdownErrorDescription', [label])}
          </Text>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

type BalanceBreakdownRowLabelProps = {
  slice: BalanceSliceData;
  label: string;
  percentageLabel: string | null;
  apyLabel: string | undefined;
  privacyMode: boolean;
};

/**
 * The product name, its share of the total and, for Money, the APY.
 *
 * @param props - The component props.
 * @param props.slice - The product slice.
 * @param props.label - The product name.
 * @param props.percentageLabel - The share of the total, if there is one.
 * @param props.apyLabel - The APY text, if there is one.
 * @param props.privacyMode - Whether balances are hidden.
 * @returns The label area.
 */
const BalanceBreakdownRowLabel = ({
  slice,
  label,
  percentageLabel,
  apyLabel,
  privacyMode,
}: BalanceBreakdownRowLabelProps) => {
  const isMoneyRow = slice.key === 'money';

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={2}
      className="pointer-events-none min-w-0 flex-1"
      aria-hidden="true"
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
  );
};

export type BalanceBreakdownRowProps = {
  slice: BalanceSliceData;
  userCurrency: string;
  shouldAnimate?: boolean;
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
 * @param props.shouldAnimate - Whether to animate the row entering.
 * @param props.onClick - Opens the product.
 * @returns The row.
 */
export const BalanceBreakdownRow = ({
  slice,
  userCurrency,
  shouldAnimate = false,
  onClick,
}: BalanceBreakdownRowProps) => {
  const t = useI18nContext();
  const { privacyMode } = useSelector(getPreferences);
  const { formatCurrencyWithMinThreshold, formatNumber } = useFormatters();
  const [isErrorModalOpen, setIsErrorModalOpen] = useState(false);
  const [isGeoBlockModalOpen, setIsGeoBlockModalOpen] = useState(false);

  const label = t(SLICE_LABEL_KEYS[slice.key]);
  const isLoading = slice.status === 'loading';
  const hasError = slice.status === 'error';
  const isMoneyRow = slice.key === 'money';
  const isGeoIneligible = slice.isGeoIneligible === true;

  if (!hasError && isErrorModalOpen) {
    setIsErrorModalOpen(false);
  }

  // A subtotal is displayable, but not a complete allocation percentage.
  const percentageLabel = getPercentageLabel(slice, formatNumber);
  // A failed, unavailable, or loading balance has no displayable value.
  const displayValue = hasBalanceSliceValue[slice.status]
    ? formatCurrencyWithMinThreshold(slice.valueFiat, userCurrency)
    : '—';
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

  const handleErrorClick = useCallback(() => {
    setIsErrorModalOpen(true);
  }, []);
  const handleErrorModalClose = useCallback(() => {
    setIsErrorModalOpen(false);
  }, []);
  const handleGeoBlockModalClose = useCallback(() => {
    setIsGeoBlockModalOpen(false);
  }, []);

  const handleRowClick = useCallback(() => {
    if (isGeoIneligible) {
      setIsGeoBlockModalOpen(true);
    } else {
      onClick();
    }
  }, [isGeoIneligible, onClick]);

  return (
    <>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        gap={2}
        className={classNames(
          'relative min-h-10 w-full px-4 hover:bg-hover wide-layout:px-6',
          shouldAnimate
            ? 'motion-safe:animate-[balance-row-enter_320ms_cubic-bezier(0.34,1.56,0.64,1)_both]'
            : '',
        )}
        data-testid={BALANCE_BREAKDOWN_ROW_TEST_ID(slice.key)}
      >
        <button
          type="button"
          className="absolute inset-0 w-full cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2"
          aria-label={rowAccessibilityLabel}
          onClick={handleRowClick}
          data-testid={BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID(slice.key)}
        />
        <BalanceBreakdownRowLabel
          slice={slice}
          label={label}
          percentageLabel={percentageLabel}
          apyLabel={apyLabel}
          privacyMode={privacyMode}
        />
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          {(isMoneyRow && !isGeoIneligible) || hasError ? (
            // Positioned so the controls sit above the row button.
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={2}
              className="relative"
            >
              {isMoneyRow && !isGeoIneligible ? <MoneyAddButton /> : null}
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
            </Box>
          ) : null}
          <Box aria-hidden="true" className="pointer-events-none">
            <Skeleton
              hideChildren={isLoading}
              data-testid={BALANCE_BREAKDOWN_SKELETON_TEST_ID(slice.key)}
            >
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
            </Skeleton>
          </Box>
        </Box>
      </Box>
      {hasError && isErrorModalOpen ? (
        <BalanceBreakdownErrorModal
          sliceKey={slice.key}
          label={label}
          onClose={handleErrorModalClose}
        />
      ) : null}
      {isGeoIneligible && isGeoBlockModalOpen ? (
        <MoneyGeoBlockModal onClose={handleGeoBlockModalClose} />
      ) : null}
    </>
  );
};

export default BalanceBreakdownRow;
