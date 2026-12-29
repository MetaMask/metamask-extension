import { Text, TextColor, TextVariant } from '@metamask/design-system-react';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import React, { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MetaMetricsEventLocation } from '../../../../../../shared/constants/metametrics';
import { hasTransactionType } from '../../../../../../shared/lib/transactions.utils';
import { getConfirmationTransactionType } from '../../../utils/confirm';
import {
  Box,
  ButtonIcon,
  ButtonIconSize,
  IconName,
} from '../../../../../components/component-library';
import {
  AlignItems,
  BackgroundColor,
  Display,
  FlexDirection,
  IconColor,
  JustifyContent,
} from '../../../../../helpers/constants/design-system';
import {
  SHIELD_PLAN_ROUTE,
  TRANSACTION_SHIELD_ROUTE,
} from '../../../../../helpers/constants/routes';
import { getIsMetaMaskShieldFeatureEnabled } from '../../../../../../shared/lib/environment';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { useConfirmContext } from '../../../context/confirm';
import { PAY_TRANSACTION_TYPES } from '../../../constants/pay';
import { SEND_TRANSACTION_TYPES } from '../../../constants/send';
import { useConfirmActions } from '../../../hooks/useConfirmActions';
import { useHasInsufficientBalance } from '../../../hooks/useHasInsufficientBalance';
import { useShieldConfirm } from '../../../hooks/transactions/useShieldConfirm';
import { useIsMoneyAccountPerpsNavigation } from '../../../hooks/pay/useIsMoneyAccountPerpsNavigation';
import { AdvancedDetailsButton } from './advanced-details-button';

export const WalletInitiatedHeader = () => {
  const t = useI18nContext();
  const { onCancel } = useConfirmActions();
  const { handleShieldSubscriptionApprovalTransactionRejected } =
    useShieldConfirm();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { hasInsufficientBalance, isNativeBalanceKnown } =
    useHasInsufficientBalance();
  const navigate = useNavigate();
  const isMoneyAccountPerpsDeposit = useIsMoneyAccountPerpsNavigation();

  const confirmationType = getConfirmationTransactionType(currentConfirmation);

  const isSendTransaction =
    confirmationType && SEND_TRANSACTION_TYPES.includes(confirmationType);

  const handleBackButtonClick = useCallback(() => {
    if (
      confirmationType === TransactionType.shieldSubscriptionApprove &&
      currentConfirmation
    ) {
      handleShieldSubscriptionApprovalTransactionRejected(
        currentConfirmation,
        isNativeBalanceKnown &&
          !currentConfirmation.isGasFeeSponsored &&
          hasInsufficientBalance,
      );
      onCancel({ location: MetaMetricsEventLocation.Confirmation });
      navigate(
        getIsMetaMaskShieldFeatureEnabled()
          ? SHIELD_PLAN_ROUTE
          : TRANSACTION_SHIELD_ROUTE,
      );
      return;
    }

    if (hasTransactionType(currentConfirmation, PAY_TRANSACTION_TYPES)) {
      onCancel({
        location: MetaMetricsEventLocation.Confirmation,
        navigateBackToPreviousPage: true,
      });
      return;
    }

    const isNativeSend = confirmationType === TransactionType.simpleSend;
    const isERC20TokenSend =
      confirmationType === TransactionType.tokenMethodTransfer;
    const isNFTTokenSend =
      confirmationType === TransactionType.tokenMethodTransferFrom ||
      confirmationType === TransactionType.tokenMethodSafeTransferFrom;

    if (isNativeSend || isERC20TokenSend || isNFTTokenSend) {
      onCancel({
        location: MetaMetricsEventLocation.Confirmation,
        navigateBackForSend: true,
      });
    }
  }, [
    confirmationType,
    currentConfirmation,
    hasInsufficientBalance,
    handleShieldSubscriptionApprovalTransactionRejected,
    isNativeBalanceKnown,
    navigate,
    onCancel,
  ]);

  const getHeaderTitle = () => {
    if (isSendTransaction) {
      return null;
    }
    if (confirmationType === TransactionType.shieldSubscriptionApprove) {
      return t('shieldConfirmMembership');
    }
    if (confirmationType === TransactionType.moneyAccountDeposit) {
      return t('moneyAccountDepositHeader');
    }
    if (confirmationType === TransactionType.moneyAccountWithdraw) {
      return t('send');
    }
    if (confirmationType === TransactionType.musdClaim) {
      return null;
    }
    if (confirmationType === TransactionType.perpsDeposit) {
      return isMoneyAccountPerpsDeposit
        ? t('sendToPerps')
        : t('perpsDepositFundsTitle');
    }
    if (confirmationType === TransactionType.perpsWithdraw) {
      return t('perpsWithdrawFundsTitle');
    }
    return t('review');
  };

  const headerTitle = getHeaderTitle();

  return (
    <Box
      alignItems={AlignItems.center}
      backgroundColor={BackgroundColor.backgroundDefault}
      display={Display.Flex}
      flexDirection={FlexDirection.Row}
      justifyContent={JustifyContent.spaceBetween}
      paddingInline={3}
      paddingTop={4}
      paddingBottom={4}
      style={{ zIndex: 2 }}
    >
      <ButtonIcon
        iconName={IconName.ArrowLeft}
        ariaLabel={t('back')}
        size={ButtonIconSize.Md}
        onClick={handleBackButtonClick}
        data-testid="wallet-initiated-header-back-button"
        color={IconColor.iconDefault}
      />
      {headerTitle && (
        <Text
          variant={TextVariant.HeadingSm}
          color={TextColor.Inherit}
          data-testid="wallet-initiated-header-title"
        >
          {headerTitle}
        </Text>
      )}
      <AdvancedDetailsButton />
    </Box>
  );
};
