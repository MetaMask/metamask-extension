import React from 'react';
import { Box, Text, TextVariant } from '@metamask/design-system-react';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import PerpsTutorialAnimation from '../PerpsTutorialAnimation';

const WatchLiquidationStep = () => {
  const t = useI18nContext();

  return (
    <Box
      className="flex flex-1 flex-col items-center px-6 pb-2 pt-4"
      data-testid="perps-tutorial-watch-liquidation"
    >
      <Text variant={TextVariant.HeadingLg} className="mb-2 w-full text-left">
        {t('perpsTutorialWatchLiquidationTitle')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        className="w-full text-left text-alternative"
      >
        {t('perpsTutorialWatchLiquidationDescription')}
      </Text>
      <Box
        className="flex w-full flex-1 items-center justify-center"
        data-testid="perps-tutorial-step-image"
      >
        <PerpsTutorialAnimation artboardName="03_Liquidation" />
      </Box>
    </Box>
  );
};

export default WatchLiquidationStep;
