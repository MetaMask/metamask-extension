import React, { useCallback } from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIcon,
  ButtonIconSize,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react';

import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { useNavigateSendPage } from '../../../hooks/send/useNavigateSendPage';
import { transitionBack } from '../../../../../components/ui/transition';

export const Header = () => {
  const t = useI18nContext();
  const { goToPreviousPage } = useNavigateSendPage();

  const handleBack = useCallback(() => {
    transitionBack(goToPreviousPage);
  }, [goToPreviousPage]);

  return (
    <Box
      alignItems={BoxAlignItems.Center}
      className="send-header__wrapper"
      flexDirection={BoxFlexDirection.Row}
      justifyContent={BoxJustifyContent.Center}
    >
      <ButtonIcon
        ariaLabel="go to previous page"
        className="send-header__previous-btn"
        iconName={IconName.ArrowLeft}
        onClick={handleBack}
        size={ButtonIconSize.Md}
        type="button"
      />
      <Text variant={TextVariant.HeadingSm}>{t('send')}</Text>
    </Box>
  );
};
