import React from 'react';
import { Box, Text, TextVariant } from '@metamask/design-system-react';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { getEnvironmentType } from '../../../../../../shared/lib/environment-type';
import { ENVIRONMENT_TYPE_POPUP } from '../../../../../../shared/constants/app';

const WhatArePerpsStep = () => {
  const t = useI18nContext();
  const isPopup = getEnvironmentType() === ENVIRONMENT_TYPE_POPUP;

  return (
    <Box
      className="flex flex-1 flex-col items-center px-6 pb-2 pt-4"
      data-testid="perps-tutorial-what-are-perps"
    >
      <Text variant={TextVariant.HeadingLg} className="mb-2 w-full text-left">
        {t('perpsTutorialWhatArePerpsTitle')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        className="w-full text-left text-alternative"
      >
        {t('perpsTutorialWhatArePerpsDescription')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        className="mt-2 w-full text-left text-alternative"
      >
        {t('perpsTutorialWhatArePerpsSubtitle')}
      </Text>

      <Box
        data-testid="perps-tutorial-step-image"
        style={{
          height: isPopup ? 180 : 280,
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <img
          src="./images/perps-character.png"
          alt=""
          style={{
            width: isPopup ? 180 : 280,
            height: isPopup ? 180 : 280,
            objectFit: 'contain',
          }}
        />
      </Box>
    </Box>
  );
};

export default WhatArePerpsStep;
