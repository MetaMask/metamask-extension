import { Token } from '@metamask/assets-controllers';
import { NetworkConfiguration } from '@metamask/network-controller';
import { CaipAssetType, isCaipChainId } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { MetaMetricsEventCategory } from '../../../../shared/constants/metametrics';
import { AssetType } from '../../../../shared/constants/transaction';
import { getNetworkConfigurationsByChainId } from '../../../../shared/lib/selectors/networks';
import { isEqualCaseInsensitive } from '../../../../shared/lib/string-utils';
import { getAssetImageUrl } from '../../../../shared/lib/asset-utils';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { getURLHostName } from '../../../helpers/utils/util';
import { getFungibleAssetBlockExplorerLink } from '../../../helpers/utils/multichain/blockExplorer';
import { getTokenList, selectERC20TokensByChain } from '../../../selectors';
import { getAllMultichainNetworkConfigurations } from '../../../selectors/multichain/networks';
import { getInternalAccountBySelectedAccountGroupAndCaip } from '../../../selectors/multichain-accounts/account-tree';
import { HideTokenConfirmationModal } from '../../../components/app/modals/hide-token-confirmation-modal/hide-token-confirmation-modal';
import { resolveTokenDisplayName } from '../utils/resolve-token-display-name';
import AssetOptions from './asset-options';
import AssetPage from './asset-page';

type TokenWithAssetId = Token & {
  assetId?: string;
};

const TokenAsset = ({
  token,
  chainId,
}: {
  token: TokenWithAssetId;
  chainId: Hex;
}) => {
  const { address: hexOrCaipAddress, assetId, symbol, isERC721, image } = token;

  // TODO: refactor AssetPage to be CAIP compliant by default.
  const address = hexOrCaipAddress || assetId;

  const tokenList = useSelector(getTokenList);
  const allNetworks: {
    [key: `0x${string}`]: NetworkConfiguration;
  } = useSelector(getNetworkConfigurationsByChainId);
  const allMultichainNetworkConfigurations = useSelector(
    getAllMultichainNetworkConfigurations,
  );

  const caipChainId = isCaipChainId(chainId)
    ? chainId
    : formatChainIdToCaip(chainId);
  const selectedAccount = useSelector((state) =>
    getInternalAccountBySelectedAccountGroupAndCaip(state, caipChainId),
  ) as InternalAccount;

  const { address: walletAddress } = selectedAccount;

  const erc20TokensByChain = useSelector(selectERC20TokensByChain);

  const navigate = useNavigate();
  const [isHideTokenModalOpen, setIsHideTokenModalOpen] = useState(false);
  const { trackEvent, createEventBuilder } = useAnalytics();

  // Fetch token data from tokenList
  const tokenData = Object.values(tokenList).find(
    (t) =>
      isEqualCaseInsensitive(t.symbol, symbol) &&
      isEqualCaseInsensitive(t.address, address ?? ''),
  );

  // If not found in tokenList, try erc20TokensByChain
  const tokenDataFromChain =
    address && erc20TokensByChain?.[chainId]?.data?.[address.toLowerCase()];

  const name = resolveTokenDisplayName(
    symbol,
    token.name,
    tokenData?.name,
    tokenDataFromChain?.name,
  );

  const iconUrl = getAssetImageUrl(address ?? '', chainId) ?? '';

  const aggregators = tokenData?.aggregators;

  const blockExplorerLink =
    getFungibleAssetBlockExplorerLink({
      caipChainId,
      tokenAddress: address as CaipAssetType | string,
      isNative: false,
      evmNetworkConfigurations: allNetworks,
      multichainNetworkConfigurations: allMultichainNetworkConfigurations,
      fallbackExplorerLabel: 'Block Explorer',
      walletAddress,
    })?.url ?? '';

  return (
    <>
      <AssetPage
        asset={{
          chainId,
          type: AssetType.token,
          address: address ?? '',
          symbol,
          name,
          decimals: token.decimals,
          image: iconUrl,
          aggregators,
          isERC721,
        }}
        optionsButton={
          <AssetOptions
            isNativeAsset={false}
            onRemove={() => setIsHideTokenModalOpen(true)}
            onClickBlockExplorer={() => {
              trackEvent(
                createEventBuilder('Clicked Block Explorer Link')
                  .addCategory(MetaMetricsEventCategory.Navigation)
                  .addProperties({
                    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    link_type: 'Token Tracker',
                    action: 'Token Options',
                    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    block_explorer_domain: getURLHostName(blockExplorerLink),
                  })
                  .build(),
              );
              global.platform.openTab({ url: blockExplorerLink });
            }}
            token={token}
          />
        }
      />
      <HideTokenConfirmationModal
        token={{
          ...token,
          address: address ?? '',
          image: iconUrl,
        }}
        isOpen={isHideTokenModalOpen}
        onClose={() => setIsHideTokenModalOpen(false)}
        navigate={navigate}
      />
    </>
  );
};

export default TokenAsset;
