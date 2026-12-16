import React, {
  useState,
  useCallback,
  useDeferredValue,
  useMemo,
  useEffect,
  useRef,
} from 'react';
import { useSelector } from 'react-redux';
import type { Token } from '@metamask/assets-controllers';
import { isCaipChainId } from '@metamask/utils';
import { isStrictHexString, type Hex } from '@metamask/byte-utils';
import { zeroAddress } from 'ethereumjs-util';
import {
  AvatarToken,
  AvatarTokenSize,
  Modal,
  ModalOverlay,
  ModalHeader,
  ModalContent,
} from '@metamask/design-system-react';
import { Box, Text, PickerNetwork } from '../../../component-library';
import {
  TextVariant,
  TextAlign,
  Display,
  AlignItems,
  JustifyContent,
} from '../../../../helpers/constants/design-system';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { AssetType } from '../../../../../shared/constants/transaction';
import {
  getAllTokens,
  getSelectedEvmInternalAccount,
  getTokenExchangeRates,
} from '../../../../selectors';
import { getRenderableTokenData } from '../../../../hooks/useTokensToSearch';
import {
  CHAIN_ID_TOKEN_IMAGE_MAP,
  NETWORK_TO_NAME_MAP,
} from '../../../../../shared/constants/network';
import { useMultichainBalances } from '../../../../hooks/useMultichainBalances';
import { AvatarType } from '../../avatar-group/avatar-group.types';
import { NETWORK_TO_SHORT_NETWORK_NAME_MAP } from '../../../../../shared/constants/bridge';
import { useMultichainSelector } from '../../../../hooks/useMultichainSelector';
import { getNativeTokenName } from '../../../../ducks/bridge/utils';
import {
  getMultichainConversionRate,
  getMultichainCurrencyImage,
  getImageForChainId,
  getMultichainCurrentChainId,
  getMultichainCurrentCurrency,
  getMultichainNativeCurrency,
  getMultichainNetworkConfigurationsByChainId,
  getMultichainSelectedAccountCachedBalance,
  getMultichainIsEvm,
} from '../../../../selectors/multichain';
import {
  getChainIdToNetworkImageUrlMap,
  getChainIdToNativeTokenImageUrlMap,
} from '../../../../selectors/config-registry/config-registry';
import { Numeric } from '../../../../../shared/lib/Numeric';
import { isTronSpecialAsset } from '../../../../../shared/lib/asset-utils';

import { isExcludedAsset } from '../../../app/assets/enablement/networks-customization';
import { useAssetMetadata } from './hooks/useAssetMetadata';
import type { ERC20Asset, NativeAsset, AssetWithDisplayData } from './types';
import AssetList from './AssetList';
import { Search } from './asset-picker-modal-search';
import { AssetPickerModalNetwork } from './asset-picker-modal-network';

type AssetPickerModalProps = {
  header: JSX.Element | string | null;
  isOpen: boolean;
  onClose: () => void;
  action?: 'send' | 'receive';
  asset?: ERC20Asset | NativeAsset;
  onBack?: () => void;
  onAssetChange: (
    asset: AssetWithDisplayData<ERC20Asset> | AssetWithDisplayData<NativeAsset>,
  ) => void;
  /**
   * Sending asset for UI treatments; only for dest component
   */
  sendingAsset?: { image: string; symbol: string } | undefined;
  onNetworkPickerClick?: () => void;
  /**
   * Generator function that returns a list of tokens filtered by a predicate and sorted
   * by a custom order.
   */
  customTokenListGenerator?: (
    filterPredicate: (
      symbol: string,
      address?: null | string,
      chainId?: string,
    ) => boolean,
  ) => Generator<
    AssetWithDisplayData<NativeAsset> | AssetWithDisplayData<ERC20Asset>
  >;
  isTokenListLoading?: boolean;
  autoFocus: boolean;
  isDestinationToken?: boolean;
  hideSearch?: boolean;
} & Pick<
  React.ComponentProps<typeof AssetPickerModalNetwork>,
  'network' | 'networks' | 'isMultiselectEnabled' | 'selectedChainIds'
>;

const MAX_UNOWNED_TOKENS_RENDERED = 30;

export function AssetPickerModal({
  header,
  isOpen,
  onClose,
  onBack,
  asset,
  onAssetChange,
  sendingAsset,
  network,
  networks,
  action,
  onNetworkPickerClick,
  customTokenListGenerator,
  isTokenListLoading = false,
  isMultiselectEnabled,
  selectedChainIds,
  autoFocus,
  isDestinationToken = false,
  hideSearch = false,
}: AssetPickerModalProps) {
  const t = useI18nContext();
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Cleanup abort controller on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const handleAssetChange = useCallback(
    (newAsset: Parameters<typeof onAssetChange>[0]) => {
      onAssetChange(newAsset);
      setSearchQuery('');
    },
    [onAssetChange],
  );

  const currentChainId = useSelector(getMultichainCurrentChainId);
  const allNetworks = useSelector(getMultichainNetworkConfigurationsByChainId);
  const selectedNetwork =
    network ??
    (currentChainId && allNetworks[currentChainId as keyof typeof allNetworks]);
  const allNetworksToUse = networks ?? Object.values(allNetworks ?? {});
  const isEvm = useMultichainSelector(getMultichainIsEvm);

  const selectedNetworkChainId = selectedNetwork?.chainId;
  const [prevSelectedNetworkChainId, setPrevSelectedNetworkChainId] = useState(
    selectedNetworkChainId,
  );
  if (selectedNetworkChainId !== prevSelectedNetworkChainId) {
    setPrevSelectedNetworkChainId(selectedNetworkChainId);
    setSearchQuery('');
  }

  const nativeCurrencyImage = useMultichainSelector(getMultichainCurrencyImage);
  const nativeCurrency = useMultichainSelector(getMultichainNativeCurrency);
  const balanceValue = useMultichainSelector(
    getMultichainSelectedAccountCachedBalance,
  );

  const tokenConversionRates = useMultichainSelector(getTokenExchangeRates);
  const conversionRate = useMultichainSelector(getMultichainConversionRate);
  const currentCurrency = useSelector(getMultichainCurrentCurrency);

  const { address: selectedEvmAddress } = useSelector(
    getSelectedEvmInternalAccount,
  );

  const detectedTokens: Record<Hex, Record<string, Token[]>> = useSelector(
    getAllTokens,
  );
  const networkImageUrls = useSelector(getChainIdToNetworkImageUrlMap);
  const nativeTokenImageUrls = useSelector(getChainIdToNativeTokenImageUrlMap);

  // This only returns the detected tokens for the selected EVM account address
  const allDetectedTokens = useMemo(
    () =>
      (isCaipChainId(currentChainId)
        ? []
        : detectedTokens?.[currentChainId]?.[selectedEvmAddress]) ?? [],
    [detectedTokens, currentChainId, selectedEvmAddress],
  );

  const { assetsWithBalance: multichainTokensWithBalance } =
    useMultichainBalances();

  /**
   * Generates a list of tokens sorted in this order
   * - native tokens with balance
   * - tokens with highest to lowest balance in selected currency
   * - selected network's native token
   * - matches URL token parameter
   * - matches search query
   * - detected tokens (without balance)
   */
  const tokenListGenerator = useCallback(
    function* (
      shouldAddToken: (
        symbol: string,
        address?: null | string,
        tokenChainId?: string,
      ) => boolean,
    ): Generator<
      | AssetWithDisplayData<NativeAsset>
      | (Token & {
          chainId: string;
          balance?: string;
          string?: string;
        })
    > {
      // Excluded homonym ERC-20s (Arc USDC, Stable USDT0) are display
      // duplicates of their chain's native gas token. Hide them so only the
      // native token is selectable. Native tokens (empty address) are never
      // affected.
      const addToken = (
        symbol: string,
        address?: null | string,
        tokenChainId?: string,
      ) =>
        shouldAddToken(symbol, address, tokenChainId) &&
        !(tokenChainId && isExcludedAsset(tokenChainId, address ?? undefined));

      // Yield multichain tokens with balances
      for (const token of multichainTokensWithBalance) {
        // Filter out Tron special assets (resources, staking state, etc.)
        if (isTronSpecialAsset(token.assetId)) {
          continue;
        }
        if (addToken(token.symbol, token.address, token.chainId)) {
          yield token.isNative
            ? {
                ...token,
                image: (nativeTokenImageUrls[token.chainId] ??
                  CHAIN_ID_TOKEN_IMAGE_MAP[
                    token.chainId as keyof typeof CHAIN_ID_TOKEN_IMAGE_MAP
                  ]) as AssetWithDisplayData<NativeAsset>['image'],
                type: AssetType.native,
                // Add human-readable name for native tokens (e.g., Ether, Binance Coin)
                name: getNativeTokenName(token.chainId),
              }
            : {
                ...token,
                // The Send flow requires the balance to be in Hex
                balance: Numeric.from(token.balance ?? '0', 10)
                  .shiftedBy(-1 * token.decimals)
                  .toPrefixedHexString(),
              };
        }
      }

      // Yield the native token for the selected chain
      const nativeToken: AssetWithDisplayData<NativeAsset> = {
        address: '',
        symbol: nativeCurrency,
        decimals: 18,
        image: (nativeTokenImageUrls[selectedNetwork.chainId] ??
          nativeCurrencyImage) as AssetWithDisplayData<NativeAsset>['image'],
        balance: balanceValue,
        string: undefined,
        chainId: selectedNetwork.chainId,
        type: AssetType.native,
        // Add human-readable name for native token
        name: getNativeTokenName(selectedNetwork.chainId),
      };

      if (
        isEvm &&
        shouldAddToken(
          nativeToken.symbol,
          nativeToken.address,
          nativeToken.chainId,
        )
      ) {
        yield nativeToken;
      }

      for (const token of allDetectedTokens) {
        if (addToken(token.symbol, token.address, currentChainId)) {
          yield { ...token, chainId: currentChainId };
        }
      }
    },
    [
      nativeCurrency,
      nativeCurrencyImage,
      balanceValue,
      currentChainId,
      isEvm,
      selectedNetwork?.chainId,
      multichainTokensWithBalance,
      allDetectedTokens,
      nativeTokenImageUrls,
    ],
  );

  const filteredTokenList = useMemo(() => {
    const filteredTokens: (
      | AssetWithDisplayData<ERC20Asset>
      | AssetWithDisplayData<NativeAsset>
    )[] = [];
    // List of token identifiers formatted like `chainId:address`
    const filteredTokensAddresses = new Set<string | undefined>();
    const getTokenKey = (address?: string | null, tokenChainId?: string) =>
      `${address?.toLowerCase() ?? zeroAddress()}:${
        tokenChainId ?? currentChainId
      }`;

    // Default filter predicate for whether a token should be included in displayed list
    const shouldAddToken = (
      symbol: string,
      address?: string | null,
      tokenChainId?: string,
    ) => {
      const trimmedSearchQuery = deferredSearchQuery.trim().toLowerCase();
      const isSymbolMatch = symbol?.toLowerCase().includes(trimmedSearchQuery);
      // only check for matching address if search term has 6 characters or more
      // users are expected to copy and paste addresses instead of typing them
      const isAddressMatch =
        trimmedSearchQuery.length >= 6 &&
        address?.toLowerCase().includes(trimmedSearchQuery);

      const isMatchedBySearchQuery = Boolean(
        !trimmedSearchQuery || isSymbolMatch || isAddressMatch,
      );
      const isTokenInSelectedChain = isMultiselectEnabled
        ? tokenChainId && selectedChainIds?.indexOf(tokenChainId) !== -1
        : selectedNetwork?.chainId === tokenChainId;

      return Boolean(
        isTokenInSelectedChain &&
        isMatchedBySearchQuery &&
        !filteredTokensAddresses.has(getTokenKey(address, tokenChainId)),
      );
    };

    // If filteredTokensGenerator is passed in, use it to generate the filtered tokens
    // Otherwise use the default tokenGenerator
    const tokenGenerator = (customTokenListGenerator ?? tokenListGenerator)(
      shouldAddToken,
    );

    for (const token of tokenGenerator) {
      if (action === 'send' && token.balance === undefined) {
        continue;
      }

      filteredTokensAddresses.add(getTokenKey(token.address, token.chainId));

      const tokenWithBalanceData =
        !customTokenListGenerator && isStrictHexString(token.address)
          ? getRenderableTokenData(
              token.address
                ? ({
                    ...token,
                    type: AssetType.token,
                  } as AssetWithDisplayData<ERC20Asset>)
                : token,
              tokenConversionRates,
              conversionRate,
              currentCurrency,
              token.chainId,
            )
          : (token as unknown as AssetWithDisplayData<ERC20Asset>);

      // Add selected asset to the top of the list if it is the selected asset
      if (
        asset?.address === tokenWithBalanceData.address &&
        selectedNetwork?.chainId === tokenWithBalanceData.chainId
      ) {
        filteredTokens.unshift(tokenWithBalanceData);
      } else {
        filteredTokens.push(tokenWithBalanceData);
      }

      if (filteredTokens.length >= MAX_UNOWNED_TOKENS_RENDERED) {
        break;
      }
    }

    return filteredTokens;
  }, [
    currentChainId,
    deferredSearchQuery,
    isMultiselectEnabled,
    selectedChainIds,
    selectedNetwork?.chainId,
    customTokenListGenerator,
    tokenListGenerator,
    action,
    tokenConversionRates,
    conversionRate,
    currentCurrency,
    asset,
  ]);

  // This fetches the metadata for the asset if it is not already in the filteredTokenList
  const unlistedAssetMetadata = useAssetMetadata(
    searchQuery,
    filteredTokenList.length === 0,
    abortControllerRef,
    selectedNetwork?.chainId,
  );

  const displayedTokens = useMemo(() => {
    return unlistedAssetMetadata ? [unlistedAssetMetadata] : filteredTokenList;
  }, [unlistedAssetMetadata, filteredTokenList]);

  const networkPickerLabel = useMemo(() => {
    if (!isMultiselectEnabled) {
      return (
        (selectedNetwork?.chainId &&
          NETWORK_TO_NAME_MAP[
            selectedNetwork.chainId as keyof typeof NETWORK_TO_NAME_MAP
          ]) ??
        selectedNetwork?.name ??
        // @ts-expect-error TODO: fix typing
        selectedNetwork?.nickname ??
        t('bridgeSelectNetwork')
      );
    }
    switch (selectedChainIds?.length) {
      case allNetworksToUse.length:
        return t('allNetworks');
      case 1:
        return t('singleNetwork');
      case 0:
        return t('bridgeSelectNetwork');
      default:
        return t('someNetworks', [selectedChainIds?.length]);
    }
  }, [
    isMultiselectEnabled,
    selectedNetwork,
    selectedChainIds,
    allNetworksToUse.length,
    t,
  ]);

  return (
    <Modal
      className="asset-picker-modal"
      isOpen={isOpen}
      onClose={() => {
        setSearchQuery('');
        onClose();
      }}
      data-testid="asset-picker-modal"
    >
      <ModalOverlay />
      <ModalContent modalDialogProps={{ padding: 0 }}>
        <ModalHeader
          {...({
            closeButtonProps: { ariaLabel: t('close') },
            onClose: () => {
              setSearchQuery('');
              onClose();
            },
            ...(asset
              ? {}
              : {
                  onBack: onBack as () => void,
                  backButtonProps: { ariaLabel: t('back') },
                }),
          } as React.ComponentProps<typeof ModalHeader>)}
        >
          <Text variant={TextVariant.headingSm} textAlign={TextAlign.Center}>
            {header}
          </Text>
        </ModalHeader>
        {sendingAsset?.image && sendingAsset?.symbol && (
          <Box
            display={Display.Flex}
            gap={1}
            alignItems={AlignItems.center}
            marginInline="auto"
          >
            <AvatarToken
              src={sendingAsset.image}
              name={sendingAsset.symbol}
              size={AvatarTokenSize.Xs}
            />
            <Text variant={TextVariant.bodySm}>
              {t('sendingAsset', [sendingAsset.symbol])}
            </Text>
          </Box>
        )}
        {onNetworkPickerClick && (
          <Box
            className="network-picker"
            display={Display.Flex}
            justifyContent={JustifyContent.center}
          >
            <PickerNetwork
              label={networkPickerLabel}
              src={
                selectedNetwork?.chainId
                  ? getImageForChainId(
                      selectedNetwork.chainId,
                      networkImageUrls,
                    )
                  : undefined
              }
              avatarGroupProps={
                isMultiselectEnabled && selectedChainIds
                  ? {
                      limit: 2,
                      members: selectedChainIds.map((c) => ({
                        avatarValue:
                          getImageForChainId(c, networkImageUrls) ?? '',
                        symbol:
                          NETWORK_TO_SHORT_NETWORK_NAME_MAP[
                            c as keyof typeof NETWORK_TO_SHORT_NETWORK_NAME_MAP
                          ],
                      })),
                      avatarType: AvatarType.NETWORK,
                    }
                  : undefined
              }
              onClick={onNetworkPickerClick}
              data-testid="multichain-asset-picker__network"
            />
          </Box>
        )}
        <Box className="modal-tab__wrapper">
          {!hideSearch && (
            <Search
              searchQuery={searchQuery}
              onChange={(value) => {
                // Cancel previous asset metadata fetch
                abortControllerRef.current?.abort();
                setSearchQuery(() => value);
              }}
              autoFocus={autoFocus}
            />
          )}
          <AssetList
            network={network}
            handleAssetChange={handleAssetChange}
            asset={asset}
            tokenList={displayedTokens}
            isTokenListLoading={isTokenListLoading}
            assetItemProps={{
              isTitleNetworkName: false,
              isTitleHidden: false,
            }}
            isDestinationToken={isDestinationToken}
          />
        </Box>
      </ModalContent>
    </Modal>
  );
}
