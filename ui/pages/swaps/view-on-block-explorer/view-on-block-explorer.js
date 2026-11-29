import React, { useContext } from 'react';
import PropTypes from 'prop-types';

import { Box, TextButton, TextButtonSize } from '@metamask/design-system-react';
import { I18nContext } from '../../../contexts/i18n';
import { getURLHostName } from '../../../helpers/utils/util';
import { useAnalytics } from '../../../hooks/useAnalytics';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventLinkType,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';

export default function ViewOnBlockExplorer({
  blockExplorerUrl,
  sensitiveTrackingProperties,
}) {
  const t = useContext(I18nContext);
  const { trackEvent, createEventBuilder } = useAnalytics();
  const blockExplorerHostName = getURLHostName(blockExplorerUrl);

  return (
    <Box className="mt-6">
      <TextButton
        size={TextButtonSize.BodyXs}
        onClick={() => {
          trackEvent(
            createEventBuilder(MetaMetricsEventName.ExternalLinkClicked)
              .addCategory(MetaMetricsEventCategory.Swaps)
              .addSensitiveProperties(sensitiveTrackingProperties)
              .addProperties({
                link_type: MetaMetricsEventLinkType.TransactionBlockExplorer,
                location: 'Swap Transaction',
                url_domain: blockExplorerHostName,
              })
              .build(),
          );
          global.platform.openTab({ url: blockExplorerUrl });
        }}
      >
        {t('viewOnCustomBlockExplorer', [
          t('blockExplorerSwapAction'),
          blockExplorerHostName,
        ])}
      </TextButton>
    </Box>
  );
}

ViewOnBlockExplorer.propTypes = {
  blockExplorerUrl: PropTypes.string.isRequired,
  sensitiveTrackingProperties: PropTypes.object.isRequired,
};
