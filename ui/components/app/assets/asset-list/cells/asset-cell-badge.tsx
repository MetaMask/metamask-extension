import React from 'react';
import { useSelector } from 'react-redux';
import { CaipAssetType } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { BackgroundColor } from '../../../../../helpers/constants/design-system';
import {
  AvatarNetwork,
  AvatarNetworkSize,
  AvatarToken,
  BadgeWrapper,
} from '../../../../component-library';
import { getNativeCurrencyForChain } from '../../../../../selectors';
import { useImageForChainId } from '../../../../../hooks/useImageForChainId';
import { getChainIdToNativeTokenImageUrlMap } from '../../../../../selectors/config-registry/config-registry';
import { getNetworkConfigurationsByChainId } from '../../../../../../shared/lib/selectors/networks';
import {
  getAssetImageUrl,
  isEvmChainId,
} from '../../../../../../shared/lib/asset-utils';

type AssetCellBadgeProps = {
  chainId: `0x${string}` | `${string}:${string}`;
  isNative?: boolean;
  tokenImage: string;
  symbol: string;
  assetId?: CaipAssetType | Hex;
  networkBadgeTestId?: string;
};

export const getAvatarTokenSrc = (
  opts: Pick<
    AssetCellBadgeProps,
    'chainId' | 'isNative' | 'tokenImage' | 'assetId'
  > & {
    /**
     * Chain ID to native token image URL map; defaults to the static map,
     * pass the config-registry-aware map to honor registry native assets.
     */
    nativeTokenImageUrls?: Record<string, string>;
  },
): string => {
  try {
    const isEvm = isEvmChainId(opts.chainId);
    if (opts.isNative) {
      const registryImage = opts.nativeTokenImageUrls?.[opts.chainId];
      if (registryImage) {
        return registryImage;
      }
      if (isEvm) {
        return getNativeCurrencyForChain(opts.chainId) ?? opts.tokenImage ?? '';
      }
    }

    // Fall back to the static CDN icon for any asset (including non-EVM natives
    // like BTC) when the API/search payload omits an image URL.
    if (!opts.tokenImage && opts.assetId) {
      return getAssetImageUrl(opts.assetId, opts.chainId) ?? '';
    }

    return opts.tokenImage;
  } catch (error) {
    console.error('getAvatarTokenSrc - failed to get avatar token src', error);
  }

  return opts.tokenImage;
};

export const AssetCellBadge = React.memo(
  ({
    chainId,
    isNative,
    tokenImage,
    symbol,
    assetId,
    networkBadgeTestId,
  }: AssetCellBadgeProps) => {
    const allNetworks = useSelector(getNetworkConfigurationsByChainId);
    const nativeTokenImageUrls = useSelector(
      getChainIdToNativeTokenImageUrlMap,
    );

    const avatarTokenSrc = getAvatarTokenSrc({
      chainId,
      isNative,
      tokenImage,
      assetId,
      nativeTokenImageUrls,
    });
    const badgeWrapperSrc = useImageForChainId(chainId);

    return (
      <BadgeWrapper
        badge={
          <AvatarNetwork
            size={AvatarNetworkSize.Xs}
            name={allNetworks?.[chainId as Hex]?.name}
            src={badgeWrapperSrc}
            backgroundColor={BackgroundColor.backgroundSection}
            borderWidth={2}
          />
        }
        badgeContainerProps={{
          'data-testid': networkBadgeTestId,
        }}
        marginRight={4}
        style={{ alignSelf: 'center' }}
      >
        <AvatarToken
          name={symbol}
          backgroundColor={BackgroundColor.backgroundSection}
          src={avatarTokenSrc}
        />
      </BadgeWrapper>
    );
  },
  (prevProps, nextProps) =>
    prevProps.chainId === nextProps.chainId &&
    prevProps.isNative === nextProps.isNative &&
    prevProps.tokenImage === nextProps.tokenImage &&
    prevProps.symbol === nextProps.symbol &&
    prevProps.assetId === nextProps.assetId &&
    prevProps.networkBadgeTestId === nextProps.networkBadgeTestId,
);
