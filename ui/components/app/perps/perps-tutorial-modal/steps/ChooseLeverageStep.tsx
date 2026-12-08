import React from 'react';
import { Box, Text, TextVariant } from '@metamask/design-system-react';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import PerpsTutorialAnimation from '../PerpsTutorialAnimation';

const ChooseLeverageStep = () => {
  const t = useI18nContext();

  return (
    <Box
      className="flex flex-1 flex-col items-center px-6 pb-2 pt-4"
      data-testid="perps-tutorial-choose-leverage"
    >
      <Text variant={TextVariant.HeadingLg} className="mb-2 w-full text-left">
        {t('perpsTutorialChooseLeverageTitle')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        className="w-full text-left text-alternative"
      >
        {t('perpsTutorialChooseLeverageDescription')}
      </Text>
      <Box
        className="flex w-full flex-1 items-center justify-center"
        data-testid="perps-tutorial-step-image"
      >
        <PerpsTutorialAnimation artboardName="02_Leverage" />
      </Box>
    </Box>
  );
};

export default ChooseLeverageStep;
