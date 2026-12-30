import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  FontFamily,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useFormatters } from '../../../../hooks/useFormatters';
import { useI18nContext } from '../../../../hooks/useI18nContext';

type PerpsCompactBalanceActionsProps = {
  totalBalance: number;
  availableBalance: number;
  privacyMode: boolean;
  isAddFundsLoading: boolean;
  onAddFunds: () => void;
  onWithdraw: () => void;
};

/**
 * The total balance with the available balance beside it in smaller text, and
 * actions underneath. Withdraw is hidden when the account holds nothing.
 *
 * @param props - The component props.
 * @param props.totalBalance - Total account value.
 * @param props.availableBalance - Amount available to trade or withdraw.
 * @param props.privacyMode - Whether amounts are masked.
 * @param props.isAddFundsLoading - Whether Add funds is loading.
 * @param props.onAddFunds - Called when Add funds is pressed.
 * @param props.onWithdraw - Called when Withdraw is pressed.
 */
export const PerpsCompactBalanceActions = ({
  totalBalance,
  availableBalance,
  privacyMode,
  isAddFundsLoading,
  onAddFunds,
  onWithdraw,
}: PerpsCompactBalanceActionsProps) => {
  const t = useI18nContext();
  const { formatCurrency } = useFormatters();

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      gap={2}
      className="sm:max-w-sm w-full"
      data-testid="perps-compact-balance-actions"
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Baseline}
        gap={2}
        className="w-full min-w-0"
      >
        <SensitiveText
          variant={TextVariant.DisplayMd}
          fontFamily={FontFamily.Hero}
          isHidden={privacyMode}
          length={SensitiveTextLength.Medium}
          className="min-w-0 truncate md:text-s-display-md md:leading-s-display-md md:font-bold md:tracking-s-display-md"
          data-testid="perps-compact-balance-actions-total"
        >
          {formatCurrency(totalBalance, 'USD')}
        </SensitiveText>
        <Box
          flexDirection={BoxFlexDirection.Row}
          gap={1}
          className="min-w-0"
          data-testid="perps-compact-balance-actions-available"
        >
          <SensitiveText
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            isHidden={privacyMode}
            length={SensitiveTextLength.Short}
            className="min-w-0 truncate"
            data-testid="perps-compact-balance-actions-available-value"
          >
            {formatCurrency(availableBalance, 'USD')}
          </SensitiveText>
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {t('perpsAvailable').toLowerCase()}
          </Text>
        </Box>
      </Box>
      <Box
        flexDirection={BoxFlexDirection.Row}
        gap={3}
        className="w-full"
        data-testid="perps-compact-balance-actions-buttons"
      >
        {totalBalance > 0 && (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            className="w-full sm:w-auto"
            onClick={onWithdraw}
            data-testid="perps-balance-actions-withdraw"
          >
            {t('perpsWithdraw')}
          </Button>
        )}
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Sm}
          className="w-full sm:w-auto"
          isLoading={isAddFundsLoading}
          onClick={onAddFunds}
          disabled={isAddFundsLoading}
          data-testid="perps-balance-actions-add-funds"
        >
          {t('perpsAddFunds')}
        </Button>
      </Box>
    </Box>
  );
};
