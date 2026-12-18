import React, { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { Hex } from 'viem';
import { toHex } from '@metamask/controller-utils';
import {
  Box,
  Text,
  TextVariant,
  AvatarNetwork,
  AvatarNetworkSize,
  AvatarFavicon,
  AvatarFaviconSize,
} from '@metamask/design-system-react';
import { IconName as LegacyIconName } from '../../../../components/component-library';
import { TextColor } from '../../../../helpers/constants/design-system';
import { ConfirmInfoSection } from '../../../../components/app/confirm/info/row/section';
import { ConfirmInfoRow } from '../../../../components/app/confirm/info/row';
import { useConfirmContext } from '../../context/confirm';
import { ConfirmInfoAlertRow } from '../../../../components/app/confirm/info/row/alert-row/alert-row';
import { getNetworkConfigurationsByChainId } from '../../../../../shared/lib/selectors/networks';
import { getSubjectMetadata } from '../../../../selectors';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { useAnalytics } from '../../../../hooks/useAnalytics';
import {
  MetaMetricsEventName,
  MetaMetricsNetworkEventSource,
} from '../../../../../shared/constants/metametrics';
import { trackDappNetworkRequest } from '../../../../helpers/utils/network-management-metrics';
import ZENDESK_URLS from '../../../../helpers/constants/zendesk-url';
import { stripProtocol, toPunycodeURL } from '../../utils/confirm';
import { CHAIN_ID_TO_NETWORK_IMAGE_URL_MAP } from '../../../../../shared/constants/network';
import { stripBidiControlCharacters } from '../../../../../shared/lib/string-utils';
import { RowAlertKey } from '../../../../components/app/confirm/info/row/constants';
import { AddEthereumChainContext } from './types';

export const AddEthereumChain = () => {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext<AddEthereumChainContext>();
  const { requestData, origin } = currentConfirmation;
  const networkConfigurations = useSelector(getNetworkConfigurationsByChainId);
  const networkConfig = networkConfigurations[requestData.chainId as Hex];
  const subjectMetadata = useSelector(getSubjectMetadata);
  const { trackEvent, createEventBuilder } = useAnalytics();
  const didTrackRequest = useRef(false);

  useEffect(() => {
    if (didTrackRequest.current || !requestData?.chainId) {
      return;
    }
    didTrackRequest.current = true;

    let dappHostName = origin;
    try {
      dappHostName = new URL(origin).host;
    } catch {
      dappHostName = origin?.replace(/^https?:\/\//u, '');
    }

    trackDappNetworkRequest(
      { trackEvent, createEventBuilder },
      MetaMetricsEventName.NetworkRequested,
      {
        chainId: toHex(requestData.chainId),
        dappHostName,
        alreadyAdded: Boolean(networkConfig),
        sourceConnectionMethod: MetaMetricsNetworkEventSource.Dapp,
      },
    );
    // The request is shown once when the confirmation opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sanitizedChainName = stripBidiControlCharacters(
    requestData.chainName ?? '',
  );
  const sanitizedNetworkConfigName = networkConfig?.name
    ? stripBidiControlCharacters(networkConfig.name)
    : undefined;

  // Choose Add vs Update from networkConfig, not the sanitized name, so an
  // existing network whose name sanitizes to empty still shows Update.
  const title = networkConfig
    ? t('updateNetworkConfirmationTitle', [
        sanitizedNetworkConfigName || sanitizedChainName,
      ])
    : t('addNetworkConfirmationTitle', [sanitizedChainName]);

  const networkImageUrl =
    CHAIN_ID_TO_NETWORK_IMAGE_URL_MAP[requestData.chainId];

  return (
    <>
      <Box className="mb-4 mt-8 text-center">
        <Text variant={TextVariant.HeadingLg} className="mb-2 text-balance">
          {title}
        </Text>
        <Text className="text-alternative">{t('addNetworkDescription')}</Text>
      </Box>

      <ConfirmInfoSection>
        <ConfirmInfoRow
          label={t('requestFrom')}
          color={TextColor.textAlternative}
        >
          <Box className="flex items-center gap-1">
            <AvatarFavicon
              size={AvatarFaviconSize.Sm}
              src={subjectMetadata[origin]?.iconUrl}
              name={origin}
            />
            <Text>{stripProtocol(origin)}</Text>
          </Box>
        </ConfirmInfoRow>
      </ConfirmInfoSection>

      <ConfirmInfoSection>
        <ConfirmInfoAlertRow
          label={t('network')}
          color={TextColor.textAlternative}
          alertKey={RowAlertKey.ChainName}
          ownerId={currentConfirmation.id}
        >
          <Box className="flex items-center gap-1">
            <AvatarNetwork
              size={AvatarNetworkSize.Xs}
              src={networkImageUrl}
              name={sanitizedChainName}
            />
            <Text>{sanitizedChainName}</Text>
          </Box>
        </ConfirmInfoAlertRow>

        <ConfirmInfoAlertRow
          label="RPC"
          color={TextColor.textAlternative}
          tooltip={t('networkURLDefinition')}
          tooltipIcon={LegacyIconName.Question}
          alertKey={RowAlertKey.RpcUrl}
          ownerId={currentConfirmation.id}
        >
          <Text>
            {stripProtocol(
              toPunycodeURL(requestData.rpcUrl) ?? requestData.rpcUrl,
            )}
          </Text>
        </ConfirmInfoAlertRow>
      </ConfirmInfoSection>

      <Text className="text-center">
        {t('watchOutMessage', [
          <a
            key="securityMessageLinkForNetworks"
            className="text-primary-default"
            href={ZENDESK_URLS.USER_GUIDE_CUSTOM_NETWORKS}
            target="__blank"
            rel="noreferrer"
          >
            {t('securityMessageLinkForNetworks')}
          </a>,
        ])}
      </Text>
    </>
  );
};
