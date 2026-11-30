import React from 'react';
import { Box, Text, TextVariant } from '@metamask/design-system-react';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import PerpsTutorialAnimation from '../PerpsTutorialAnimation';

const GoLongShortStep = () => {
  const t = useI18nContext();

  return (
    <Box
      className="flex flex-1 flex-col items-center px-6 pb-2 pt-4"
      data-testid="perps-tutorial-go-long-short"
    >
      <Text variant={TextVariant.HeadingLg} className="mb-2 w-full text-left">
        {t('perpsTutorialGoLongShortTitle')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        className="mb-1 w-full text-left text-alternative"
      >
        {t('perpsTutorialGoLongShortDescription')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        className="w-full text-left text-alternative"
      >
        {t('perpsTutorialGoLongShortSubtitle')}
      </Text>
      <Box
        className="flex w-full flex-1 items-center justify-center"
        data-testid="perps-tutorial-step-image"
      >
        <PerpsTutorialAnimation artboardName="01_Short_Long" />
      </Box>
    </Box>
  );
};

export default GoLongShortStep;
