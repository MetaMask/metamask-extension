import React, {
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import { toHex } from '@metamask/controller-utils';
import {
  isCaipChainId,
  CaipChainId,
  CaipAssetType,
  isCaipAssetType,
  parseCaipAssetType,
} from '@metamask/utils';
import {
  formatChainIdToCaip,
  getNativeAssetForChainId,
  SwapFeatureTag,
  type BridgeAsset,
} from '@metamask/bridge-controller';
import { InternalAccount } from '@metamask/keyring-internal-api';
import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonBase,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextAlign,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { useAppSelector, useDispatch } from '../../../store/hooks';
import { ChainId } from '../../../../shared/constants/network';
import { transitionForward } from '../../ui/transition';

import { I18nContext } from '../../../contexts/i18n';

import { getMultichainAccountAddressListReceivePagePath } from '../../../pages/multichain-accounts/multichain-account-address-list-page/multichain-account-address-list-page.utils';
import {
  getUseExternalServices,
  getNetworkConfigurationIdByChainId,
  getSwapsDefaultToken,
} from '../../../selectors';
import { getSelectedAccountGroup } from '../../../selectors/multichain-accounts/account-tree';
import Tooltip from '../../ui/tooltip';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
  MetaMetricsSwapsEventSource,
} from '../../../../shared/constants/metametrics';
import {
  BackgroundColor,
  BlockSize,
  IconColor as IconColorLegacy,
} from '../../../helpers/constants/design-system';
import {
  Icon as IconLegacy,
  IconName as IconNameLegacy,
  IconSize as IconSizeLegacy,
  Tag,
  TagProps,
} from '../../component-library';
import IconButton from '../../ui/icon-button';
import useRampsNavigation from '../../../hooks/ramps/useRampsNavigation/useRampsNavigation';
import useBridging from '../../../hooks/bridge/useBridging';
import { ReceiveModal } from '../../multichain/receive-modal';
import { showBuyTabOpenedToast } from '../../../helpers/utils/show-buy-tab-opened-toast';
import { setActiveNetworkWithError } from '../../../store/actions';
import {
  getMultichainNativeCurrency,
  getMultichainNetwork,
} from '../../../selectors/multichain';
import { useMultichainSelector } from '../../../hooks/useMultichainSelector';
import { getCurrentChainId } from '../../../../shared/lib/selectors/networks';
import { isEvmChainId } from '../../../../shared/lib/asset-utils';
import { ALL_ALLOWED_BRIDGE_CHAIN_IDS } from '../../../../shared/constants/bridge';
import { trace, TraceName } from '../../../../shared/lib/trace';
import { navigateToSendRoute } from '../../../pages/confirmations/utils/send';
import { useOnClickOutside } from '../../../hooks/useClickOutside';
import { useBatchSell } from '../../../hooks/batch-sell/useBatchSell';
import { getIsBatchSellEnabled } from '../../../selectors/batch-sell/feature-flags';
import { PerpsTradeButtons } from '../perps/perps-trade-buttons';
import { useBalanceAwareSwapDefaults } from '../../../pages/asset/hooks/useBalanceAwareSwapDefaults';

export function getSwapNativeTokenWithOverridesForChain(
  chainId: string | number,
): BridgeAsset {
  return getNativeAssetForChainId(chainId);
}

type MoreButtonsGroupProps<TagElem extends React.ElementType = 'div'> = {
  classPrefix?: string;
  onClick: () => void;
  modalIsOpen: boolean;
  actions: {
    label: string;
    onClick: () => void;
    testId?: string;
    iconName: IconName;
    iconClassName?: string;
    tagProps?: TagProps<TagElem>;
    enabled: boolean;
  }[];
};

export const MoreButtonsGroup = ({
  actions,
  classPrefix,
  onClick,
  modalIsOpen,
}: MoreButtonsGroupProps) => {
  const t = useContext(I18nContext);
  const enabledActions = actions.filter(({ enabled }) => enabled);
  const [onlyEnabledAction] = enabledActions;

  if (enabledActions.length === 0) {
    return null;
  }

  if (enabledActions.length === 1) {
    return (
      <IconButton
        className={`${classPrefix}-overview__button`}
        data-testid={`${classPrefix}-overview-default`}
        Icon={
          <Icon
            name={onlyEnabledAction.iconName}
            color={IconColor.IconAlternative}
            size={IconSize.Md}
            className={onlyEnabledAction.iconClassName}
          />
        }
        label={onlyEnabledAction.label}
        width={BlockSize.Full}
        onClick={onlyEnabledAction.onClick}
      />
    );
  }

  return (
    <>
      <IconButton
        className={`${classPrefix}-overview__button`}
        data-testid={`${classPrefix}-overview-more`}
        Icon={
          <Icon
            name={IconName.MoreHorizontal}
            color={IconColor.IconAlternative}
            size={IconSize.Md}
          />
        }
        label={t('moreCapital')}
        width={BlockSize.Full}
        onClick={onClick}
      />
      {modalIsOpen && (
        <Box className="flex flex-col absolute right-0 top-full z-10 mt-4 min-w-[120px] overflow-hidden rounded-lg border border-border-muted shadow-lg bg-elevated2">
          {enabledActions.map((action) => (
            <ButtonBase
              key={action.label}
              className="text-left rounded-none px-4 py-3 bg-transparent min-w-0 flex w-full items-center h-auto hover:bg-hover active:bg-pressed"
              onClick={action.onClick}
              data-testid={action.testId}
            >
              <Icon
                name={action.iconName}
                color={IconColor.IconAlternative}
                size={IconSize.Md}
                className={action.iconClassName}
              />
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={TextColor.TextDefault}
                textAlign={TextAlign.Left}
                className="pl-4 pr-2 flex-1"
              >
                {action.label}
              </Text>
              {action.tagProps && <Tag {...action.tagProps} />}
            </ButtonBase>
          ))}
        </Box>
      )}
    </>
  );
};

type CoinButtonsProps = {
  account: InternalAccount;
  chainId: `0x${string}` | CaipChainId | number;
  trackingLocation: string;
  isSwapsChain: boolean;
  isSigningEnabled: boolean;
  classPrefix?: string;
  /**
   * Whether the displayed native asset has a spendable balance. When false,
   * a Perps action row shows Receive instead of Send.
   */
  hasBalance?: boolean;
  /** When true, disables the send button for non-EVM chains (used on asset page) */
  disableSendForNonEvm?: boolean;
  /**
   * CAIP-19 asset to pre-select when buying (asset-page native tokens). When
   * omitted (e.g. wallet overview), Buy opens the token-selection page instead.
   */
  buyAssetId?: CaipAssetType;
  /**
   * When set (asset page, asset with a matching Perps market), the row shows
   * Long / Short / Send / More and Buy / Swap move into the More menu,
   * matching the mobile Token Details actions.
   *
   * Callers must resolve the Perps market lookup before mounting this row:
   * an unset symbol renders the standard Buy / Swap actions, so passing it
   * while the lookup is still pending would flash the wrong row.
   */
  perpsMarketSymbol?: string;
  /**
   * Renders every action as its own pill button, left-aligned.
   */
  showAsPills?: boolean;
};

const CoinButtons = ({
  account,
  chainId,
  trackingLocation,
  isSwapsChain,
  isSigningEnabled,
  classPrefix = 'coin',
  hasBalance = true,
  disableSendForNonEvm = false,
  buyAssetId,
  perpsMarketSymbol,
  showAsPills = false,
}: CoinButtonsProps) => {
  const t = useContext(I18nContext);
  const dispatch = useDispatch();

  const { trackEvent, createEventBuilder } = useAnalytics();
  const [showReceiveModal, setShowReceiveModal] = useState(false);

  const { address: selectedAddress } = account;
  const navigate = useNavigate();
  const networks = useSelector(getNetworkConfigurationIdByChainId) as Record<
    string,
    string
  >;
  const currentChainId = useSelector(getCurrentChainId);
  const selectedAccountGroup = useSelector(getSelectedAccountGroup);

  const defaultSwapsToken = useAppSelector((state) =>
    getSwapsDefaultToken(state, chainId.toString()),
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const [isMoreOptionsDropdownOpen, setIsMoreOptionsDropdownOpen] =
    useState(false);

  // Pre-conditions
  if (isSwapsChain && defaultSwapsToken === undefined) {
    throw new Error('defaultSwapsToken is required');
  }

  const location = useLocation();

  // Initially, those events were using a "ETH" as `token_symbol`, so we keep this behavior
  // for EVM, no matter the currently selected native token (e.g. SepoliaETH if you are on Sepolia
  // network).
  const { isEvmNetwork, chainId: multichainChainId } = useMultichainSelector(
    getMultichainNetwork,
    account,
  );
  const multichainNativeToken = useMultichainSelector(
    getMultichainNativeCurrency,
    account,
  );
  const nativeToken = isEvmNetwork ? 'ETH' : multichainNativeToken;

  const isExternalServicesEnabled = useSelector(getUseExternalServices);
  const batchSellEnabled = useSelector(getIsBatchSellEnabled);
  const normalizedChainId = isCaipChainId(chainId) ? chainId : toHex(chainId);
  const isEvmAsset = isEvmChainId(normalizedChainId);

  const buttonTooltips = {
    sendButton: [
      { condition: !isSigningEnabled, message: 'methodNotSupported' },
      {
        condition:
          disableSendForNonEvm && !isEvmAsset && !isExternalServicesEnabled,
        message: 'currentlyUnavailable',
      },
    ],
    swapButton: [
      {
        condition: !isExternalServicesEnabled,
        message: 'currentlyUnavailable',
      },
      { condition: !isSigningEnabled, message: 'methodNotSupported' },
    ],
    bridgeButton: [
      { condition: !isSigningEnabled, message: 'methodNotSupported' },
    ],
  };

  const generateTooltip = (
    buttonKey: keyof typeof buttonTooltips,
    contents: React.ReactElement,
  ) => {
    const conditions = buttonTooltips[buttonKey];
    const tooltipInfo = conditions.find(({ condition }) => condition);
    if (tooltipInfo?.message) {
      return (
        <Tooltip
          title={t(tooltipInfo.message)}
          position="bottom"
          wrapperClassName="tooltip-button-wrapper"
        >
          {contents}
        </Tooltip>
      );
    }
    return contents;
  };

  const getChainId = (): CaipChainId | ChainId => {
    if (isCaipChainId(chainId)) {
      return chainId as CaipChainId;
    }
    // Otherwise we assume that's an EVM chain ID, so use the usual 0x prefix
    return toHex(chainId) as ChainId;
  };

  const getSnapAccountMetaMetricsPropertiesIfAny = (
    internalAccount: InternalAccount,
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
  ): { snap_id?: string } => {
    // Some accounts might be Snap accounts, in this case we add some extra properties
    // to the metrics:
    const snapId = internalAccount.metadata.snap?.id;
    if (snapId) {
      return {
        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
        // eslint-disable-next-line @typescript-eslint/naming-convention
        snap_id: snapId,
      };
    }

    // If the account is not a Snap account or that we could not get the Snap ID for
    // some reason, we don't add any extra property.
    return {};
  };

  const { goToBuy } = useRampsNavigation();

  const { openBridgeExperience } = useBridging();

  const assetPageSwapToken = useMemo(() => {
    if (!ALL_ALLOWED_BRIDGE_CHAIN_IDS.includes(chainId)) {
      return null;
    }

    const nativeSwapToken = getSwapNativeTokenWithOverridesForChain(chainId);
    return {
      symbol: nativeSwapToken.symbol,
      address: nativeSwapToken.address,
      // `getNativeAssetForChainId` reports the chain as a decimal number, which
      // the bridge entry point does not recognize as a supported chain.
      chainId: formatChainIdToCaip(chainId),
      decimals: nativeSwapToken.decimals,
      name: nativeSwapToken.name ?? nativeSwapToken.symbol,
    };
  }, [chainId]);

  const { sourceToken, destTokenAssetId } = useBalanceAwareSwapDefaults({
    currentToken: assetPageSwapToken,
  });

  const { openBatchSellExperience } = useBatchSell();

  const handleMoreOptionsButtonClick = useCallback(() => {
    setIsMoreOptionsDropdownOpen((prev) => !prev);
  }, []);

  const setCorrectChain = useCallback(async () => {
    if (currentChainId !== chainId && multichainChainId !== chainId) {
      try {
        const networkConfigurationId = networks[chainId];
        await dispatch(setActiveNetworkWithError(networkConfigurationId));
      } catch (err) {
        console.error(`Failed to switch chains.
        Target chainId: ${chainId}, Current chainId: ${currentChainId}.
        ${
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31893
          // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
          err
        }`);
        throw err;
      }
    }
  }, [currentChainId, multichainChainId, chainId, networks, dispatch]);

  const handleSendOnClick = useCallback(async () => {
    trackEvent(
      createEventBuilder(MetaMetricsEventName.SendStarted)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          account_type: account.type,
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          token_symbol: nativeToken,
          location: 'Home',
          text: 'Send',
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          chain_id: chainId,
          ...getSnapAccountMetaMetricsPropertiesIfAny(account),
        })
        .build({ excludeMetaMetricsId: false }),
    );

    // Native Send flow
    await setCorrectChain();
    const params =
      trackingLocation === 'home' ? undefined : { chainId: chainId.toString() };
    transitionForward(() => navigateToSendRoute(navigate, params));
  }, [chainId, account, setCorrectChain, trackingLocation]);

  const handleBuyAndSellOnClick = useCallback(async () => {
    const destination = await goToBuy({
      assetId: buyAssetId,
      chainId: getChainId(),
    });
    if (!destination) {
      return;
    }
    if (destination === 'portfolio') {
      showBuyTabOpenedToast(
        t('buyTabOpenedToastText'),
        t('buyTabOpenedToastDescription'),
      );
    }
    trackEvent(
      createEventBuilder(MetaMetricsEventName.NavBuyButtonClicked)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          account_type: account.type,
          location: 'Home',
          text: 'Buy',
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          chain_id: chainId,
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          token_symbol: defaultSwapsToken,
          ...getSnapAccountMetaMetricsPropertiesIfAny(account),
        })
        .build(),
    );
  }, [chainId, defaultSwapsToken, buyAssetId, goToBuy]);

  const handleSwapOnClick = useCallback(async () => {
    // Determine the chainId to use in the Swap experience using the url
    const urlSuffix = location.pathname.split('/').filter(Boolean).at(-1);
    const hexChainOrAssetId = urlSuffix
      ? decodeURIComponent(urlSuffix)
      : undefined;
    const chainIdToUse = isCaipAssetType(hexChainOrAssetId)
      ? parseCaipAssetType(hexChainOrAssetId).chainId
      : hexChainOrAssetId;

    if (trackingLocation === 'asset-page') {
      transitionForward(() =>
        openBridgeExperience(
          MetaMetricsSwapsEventSource.MainView,
          sourceToken,
          destTokenAssetId,
        ),
      );
      return;
    }

    // Handle clicking from the wallet overview
    transitionForward(() =>
      openBridgeExperience(
        MetaMetricsSwapsEventSource.MainView,
        chainIdToUse && ALL_ALLOWED_BRIDGE_CHAIN_IDS.includes(chainIdToUse)
          ? getSwapNativeTokenWithOverridesForChain(chainIdToUse)
          : undefined,
      ),
    );
  }, [
    destTokenAssetId,
    location,
    openBridgeExperience,
    sourceToken,
    trackingLocation,
  ]);

  const handleReceiveOnClick = useCallback(() => {
    trace({ name: TraceName.ReceiveModal });
    trackEvent(
      createEventBuilder(MetaMetricsEventName.NavReceiveButtonClicked)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          text: 'Receive',
          location: trackingLocation,
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          chain_id: chainId,
        })
        .build(),
    );

    if (selectedAccountGroup) {
      // Navigate to the multichain address list page with receive source
      transitionForward(() =>
        navigate(
          getMultichainAccountAddressListReceivePagePath(selectedAccountGroup),
        ),
      );
    } else {
      // Show the traditional receive modal
      setShowReceiveModal(true);
    }
  }, [selectedAccountGroup, navigate, trackEvent, trackingLocation, chainId]);

  const handleBatchSellOnClick = useCallback(() => {
    trace({
      name: TraceName.BatchSellModal,
      tags: { feature: SwapFeatureTag.BATCH_SELL },
    });
    trackEvent(
      createEventBuilder(MetaMetricsEventName.NavBatchSellButtonClicked)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          text: 'Batch Sell',
          location: trackingLocation,
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          chain_id: chainId,
        })
        .build(),
    );

    transitionForward(() => openBatchSellExperience());
  }, [trackEvent, trackingLocation, chainId, openBatchSellExperience]);

  useOnClickOutside({
    containerRef,
    onClickOutside: () => setIsMoreOptionsDropdownOpen(false),
    active: isMoreOptionsDropdownOpen,
  });

  /**
   * Whether Receive replaces Send on the Perps action row. When true, Receive
   * is omitted from More so it is not duplicated and `*-overview-receive`
   * matches a single control.
   */
  const showReceiveOnActionRow = Boolean(perpsMarketSymbol) && !hasBalance;

  const moreActions = [
    // Buy and Swap move into the More menu when the Perps row replaces
    // them with Long / Short.
    {
      label: t('buy'),
      onClick: handleBuyAndSellOnClick,
      testId: `${classPrefix}-overview-more-buy`,
      iconName: IconName.AttachMoney,
      enabled: Boolean(perpsMarketSymbol),
    },
    {
      label: t('swap'),
      onClick: handleSwapOnClick,
      testId: `${classPrefix}-overview-more-swap`,
      iconName: IconName.SwapVertical,
      enabled:
        Boolean(perpsMarketSymbol) &&
        isSigningEnabled &&
        isExternalServicesEnabled,
    },
    {
      label: t('batchSell'),
      onClick: handleBatchSellOnClick,
      testId: `${classPrefix}-overview-batchSell`,
      iconName: IconName.Merge,
      iconClassName: 'rotate-180',
      tagProps: {
        label: t('perpsFilterNew'),
        labelProps: {
          color: IconColorLegacy.primaryDefault,
        },
        backgroundColor: BackgroundColor.primaryMuted,
      },
      enabled: batchSellEnabled,
    },
    {
      label: t('receive'),
      onClick: handleReceiveOnClick,
      testId: perpsMarketSymbol
        ? `${classPrefix}-overview-more-receive`
        : `${classPrefix}-overview-receive`,
      iconName: IconName.Received,
      enabled: !showReceiveOnActionRow,
    },
  ];

  if (showAsPills) {
    const renderActionButton = ({
      iconName,
      iconClassName,
      label,
      testId,
      onClick,
      isDisabled = false,
      tooltipKey,
    }: {
      iconName: IconName;
      iconClassName?: string;
      label: string;
      testId: string;
      onClick: () => void;
      isDisabled?: boolean;
      tooltipKey?: keyof typeof buttonTooltips;
    }) => {
      const button = (
        <Button
          key={testId}
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          className="w-auto shrink-0 p-7"
          startIconName={iconName}
          startIconProps={{ className: iconClassName }}
          isDisabled={isDisabled}
          onClick={onClick}
          data-testid={testId}
        >
          {label}
        </Button>
      );
      return tooltipKey ? generateTooltip(tooltipKey, button) : button;
    };

    return (
      <Box
        flexDirection={BoxFlexDirection.Row}
        className="flex relative w-full flex-wrap justify-start"
        gap={2}
        ref={containerRef}
      >
        {perpsMarketSymbol ? (
          <PerpsTradeButtons
            marketSymbol={perpsMarketSymbol}
            classPrefix={classPrefix}
          />
        ) : (
          <>
            {renderActionButton({
              iconName: IconName.AttachMoney,
              label: t('buy'),
              testId: `${classPrefix}-overview-buy`,
              onClick: handleBuyAndSellOnClick,
            })}
            {renderActionButton({
              iconName: IconName.SwapVertical,
              label: t('swap'),
              testId: `${classPrefix}-overview-swap`,
              onClick: handleSwapOnClick,
              isDisabled: !isSigningEnabled || !isExternalServicesEnabled,
              tooltipKey: 'swapButton',
            })}
          </>
        )}
        {renderActionButton({
          iconName: IconName.Arrow2UpRight,
          label: t('send'),
          testId: `${classPrefix}-overview-send`,
          onClick: handleSendOnClick,
          isDisabled:
            !isSigningEnabled ||
            (disableSendForNonEvm && !isEvmAsset && !isExternalServicesEnabled),
          tooltipKey: 'sendButton',
        })}
        {moreActions
          .filter(({ enabled }) => enabled)
          .map(({ label, testId, iconName, iconClassName, onClick }) =>
            renderActionButton({
              iconName,
              iconClassName,
              label,
              testId: testId ?? label,
              onClick,
            }),
          )}
        {showReceiveModal && (
          <ReceiveModal
            address={selectedAddress}
            onClose={() => setShowReceiveModal(false)}
          />
        )}
      </Box>
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      className="flex relative w-full"
      justifyContent={BoxJustifyContent.Between}
      gap={3}
      ref={containerRef}
    >
      {perpsMarketSymbol ? (
        <PerpsTradeButtons
          marketSymbol={perpsMarketSymbol}
          classPrefix={classPrefix}
        />
      ) : (
        <>
          <IconButton
            className={`${classPrefix}-overview__button`}
            Icon={
              <IconLegacy
                name={IconNameLegacy.Dollar}
                color={IconColorLegacy.iconAlternative}
                size={IconSizeLegacy.Md}
              />
            }
            data-testid={`${classPrefix}-overview-buy`}
            label={t('buy')}
            onClick={handleBuyAndSellOnClick}
            width={BlockSize.Full}
          />
          <IconButton
            className={`${classPrefix}-overview__button`}
            disabled={!isSigningEnabled || !isExternalServicesEnabled}
            Icon={
              <Icon
                name={IconName.SwapVertical}
                color={IconColor.IconAlternative}
                size={IconSize.Md}
              />
            }
            onClick={handleSwapOnClick}
            label={t('swap')}
            data-testid={`${classPrefix}-overview-swap`}
            width={BlockSize.Full}
            tooltipRender={(contents: React.ReactElement) =>
              generateTooltip('swapButton', contents)
            }
          />
        </>
      )}
      {showReceiveOnActionRow ? (
        <IconButton
          className={`${classPrefix}-overview__button`}
          data-testid={`${classPrefix}-overview-receive`}
          Icon={
            <Icon
              name={IconName.Received}
              color={IconColor.IconAlternative}
              size={IconSize.Md}
            />
          }
          label={t('receive')}
          onClick={handleReceiveOnClick}
          width={BlockSize.Full}
        />
      ) : (
        <IconButton
          className={`${classPrefix}-overview__button`}
          data-testid={`${classPrefix}-overview-send`}
          Icon={
            <Icon
              name={IconName.Arrow2UpRight}
              color={IconColor.IconAlternative}
              size={IconSize.Md}
            />
          }
          disabled={
            !isSigningEnabled ||
            (disableSendForNonEvm && !isEvmAsset && !isExternalServicesEnabled)
          }
          label={t('send')}
          onClick={handleSendOnClick}
          width={BlockSize.Full}
          tooltipRender={(contents: React.ReactElement) =>
            generateTooltip('sendButton', contents)
          }
        />
      )}
      {showReceiveModal && (
        <ReceiveModal
          address={selectedAddress}
          onClose={() => setShowReceiveModal(false)}
        />
      )}

      <MoreButtonsGroup
        onClick={handleMoreOptionsButtonClick}
        modalIsOpen={isMoreOptionsDropdownOpen}
        classPrefix={classPrefix}
        actions={moreActions}
      />
    </Box>
  );
};

export default CoinButtons;
