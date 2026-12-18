import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from '@hello-pangea/dnd';
import { useSelector } from 'react-redux';
import Fuse from 'fuse.js';
import * as URI from 'uri-js';
import { EthScope } from '@metamask/keyring-api';
import {
  RpcEndpointType,
  type UpdateNetworkFields,
} from '@metamask/network-controller';
import {
  NON_EVM_TESTNET_IDS,
  toEvmCaipChainId,
  type MultichainNetworkConfiguration,
} from '@metamask/multichain-network-controller';
import type { CaipChainId } from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';
import { ChainId } from '@metamask/controller-utils';
import {
  AvatarNetworkSize,
  Button,
  ButtonSize,
  ButtonVariant,
  BoxFlexDirection,
  IconName,
  Modal,
  ModalOverlay,
  ModalHeader,
  ModalContent,
} from '@metamask/design-system-react';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useAccountNetworkAvailability } from '../../../hooks/accounts/useAccountNetworkAvailability';
import { NetworkListItem } from '../network-list-item';
import {
  removeNetwork,
  setActiveNetwork,
  setShowTestNetworksPreference,
  showModal,
  toggleNetworkMenu,
  updateNetworksList,
  setNetworkClientIdForDomain,
  setEditedNetwork,
  updateCustomNonce,
  setNextNonce,
  addPermittedChain,
  setTokenNetworkFilter,
  detectNfts,
} from '../../../store/actions';
import {
  getNetworkSectionKey,
  isDisableableDefaultNetwork,
} from '../../../helpers/utils/network-sections';
import type { NetworkItemCallbacks } from '../network-manager/hooks/useNetworkItemCallbacks';
import {
  CHAIN_IDS,
  FEATURED_RPCS,
  TEST_CHAINS,
  CHAIN_ID_PORTFOLIO_LANDING_PAGE_URL_MAP,
  BUILT_IN_NETWORKS,
} from '../../../../shared/constants/network';
import { MultichainNetworks } from '../../../../shared/constants/multichain/networks';
import {
  getShouldShowTestNetworks,
  getOriginOfCurrentTab,
  getEditedNetwork,
  getOrderedNetworksList,
  getIsAddingNewNetwork,
  getIsMultiRpcOnboarding,
  getIsAccessedFromDappConnectedSitePopover,
  getAllDomains,
  getPermittedEVMChainsForSelectedTab,
  getMultichainNetworkConfigurationsByChainId,
  getSelectedMultichainNetworkChainId,
  getIsTestnetInUse,
  getNetworkDiscoverButtonEnabled,
  getAllChainsToPoll,
} from '../../../selectors';
import { getPreferences } from '../../../../shared/lib/selectors/preferences';
import { selectAdditionalNetworksBlacklistFeatureFlag } from '../../../selectors/network-blacklist/network-blacklist';
import {
  getFeaturedEvmNetworks,
  getChainIdToNetworkImageUrlMap,
} from '../../../selectors/config-registry/config-registry';
import ToggleButton from '../../ui/toggle-button';
import {
  Display,
  FlexDirection,
  JustifyContent,
  TextAlign,
  TextColor,
  TextVariant,
} from '../../../helpers/constants/design-system';
import { Box, Text } from '../../component-library';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
  NetworkManagementEntryPoint,
  NetworkManagementInteractionType,
  NetworkManagementSource,
  NetworkRemovalType,
} from '../../../../shared/constants/metametrics';
import {
  trackNetworkManagementInteracted,
  trackNetworkRemoved,
  trackRpcAdded,
  useTrackNetworkManagementStep,
  type NetworkManagementStep,
} from '../../../helpers/utils/network-management-metrics';
import {
  convertCaipToHexChainId,
  sortNetworks,
  getNetworkIcon,
  getRpcDataByChainId,
  sortNetworksByPrioity,
  getFilteredFeaturedNetworks,
} from '../../../../shared/lib/network.utils';
import { getCompletedOnboarding } from '../../../ducks/metamask/metamask';
import { getIsUnlocked } from '../../../ducks/metamask/base-selectors';
import NetworksForm from '../networks-form';
import { useNetworkFormState } from '../networks-form/networks-form-state';
import { openWindow } from '../../../helpers/utils/window';
import { endTrace, TraceName } from '../../../../shared/lib/trace';
import { useDispatch } from '../../../store/hooks';
import PopularNetworkList from './popular-network-list/popular-network-list';
import NetworkListSearch from './network-list-search/network-list-search';
import AddRpcUrlModal from './add-rpc-url-modal/add-rpc-url-modal';
import { SelectRpcUrlModal } from './select-rpc-url-modal/select-rpc-url-modal';
import AddBlockExplorerModal from './add-block-explorer-modal/add-block-explorer-modal';

// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
export enum ACTION_MODE {
  // Displays the search box and network list
  LIST,
  // Displays the form to add or edit a network
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  ADD_EDIT,
  // Displays the page for adding an additional RPC URL
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  ADD_RPC,
  // Displays the page for adding an additional explorer URL
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  ADD_EXPLORER_URL,
  // Displays the page for selecting an RPC URL
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  SELECT_RPC,
}

type NetworkListMenuProps = {
  onClose: () => void;
};

const PICKER_STEPS: Partial<Record<ACTION_MODE, NetworkManagementStep>> = {
  [ACTION_MODE.ADD_RPC]: 'rpc-form-add',
  [ACTION_MODE.SELECT_RPC]: 'rpc-selector',
};

const getOptionalNetworkSectionKey = (chainId?: string) =>
  chainId ? getNetworkSectionKey(chainId) : undefined;

const isCustomNetworkConfiguration = (
  network: MultichainNetworkConfiguration,
): boolean => {
  const chainId = network.isEvm
    ? convertCaipToHexChainId(network.chainId)
    : network.chainId;

  const isBuiltInNetwork = Object.values(BUILT_IN_NETWORKS).some(
    (builtInNetwork) => builtInNetwork.chainId === chainId,
  );
  const isFeaturedRpc = FEATURED_RPCS.some(
    (featuredRpc) => featuredRpc.chainId === chainId,
  );
  const isMultichainProviderConfig = Object.values(MultichainNetworks).some(
    (multichainNetwork) =>
      multichainNetwork === network.chainId || multichainNetwork === chainId,
  );

  return !isBuiltInNetwork && !isFeaturedRpc && !isMultichainProviderConfig;
};

export const NetworkListMenu = ({ onClose }: NetworkListMenuProps) => {
  const t = useI18nContext();
  const dispatch = useDispatch();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { hasAnyAccountsInNetwork } = useAccountNetworkAvailability();

  const { tokenNetworkFilter } = useSelector(getPreferences);
  const showTestnets = useSelector(getShouldShowTestNetworks);
  const selectedTabOrigin = useSelector(getOriginOfCurrentTab);
  const isUnlocked = useSelector(getIsUnlocked);
  const domains = useSelector(getAllDomains);
  const orderedNetworksList = useSelector(getOrderedNetworksList);
  const isAddingNewNetwork = useSelector(getIsAddingNewNetwork);
  const isMultiRpcOnboarding = useSelector(getIsMultiRpcOnboarding);
  const isAccessedFromDappConnectedSitePopover = useSelector(
    getIsAccessedFromDappConnectedSitePopover,
  );
  const completedOnboarding = useSelector(getCompletedOnboarding);
  // This selector provides the indication if the "Discover" button
  // is enabled based on the remote feature flag.
  const isNetworkDiscoverButtonEnabled = useSelector(
    getNetworkDiscoverButtonEnabled,
  );
  // This selector provides an array with two elements.
  // 1 - All network configurations including EVM and non-EVM with the data type
  // MultichainNetworkConfiguration from @metamask/multichain-network-controller
  // 2 - All EVM network configurations with the data type NetworkConfiguration
  // from @metamask/network-controller. It includes necessary data like
  // the RPC endpoints that are not part of @metamask/multichain-network-controller.
  const [multichainNetworks, evmNetworks] = useSelector(
    getMultichainNetworkConfigurationsByChainId,
  );
  const currentChainId = useSelector(getSelectedMultichainNetworkChainId);
  const {
    chainId: editingChainId,
    editCompleted,
    trackRpcUpdateFromBanner,
  } = useSelector(getEditedNetwork) ?? {};
  const selectPermittedChainIds = useMemo(
    () => (state: Parameters<typeof getPermittedEVMChainsForSelectedTab>[0]) =>
      getPermittedEVMChainsForSelectedTab(state, selectedTabOrigin),
    [selectedTabOrigin],
  );
  const permittedChainIds = useSelector(selectPermittedChainIds);

  const allChainIds = useSelector(getAllChainsToPoll);
  // Get blacklisted chain IDs from feature flag
  const blacklistedChainIds = useSelector(
    selectAdditionalNetworksBlacklistFeatureFlag,
  );
  const featuredNetworksBaseList = useSelector(getFeaturedEvmNetworks);
  const networkImageUrls = useSelector(getChainIdToNetworkImageUrlMap);
  const canSelectNetwork: boolean = useMemo(
    () =>
      Boolean(selectedTabOrigin) &&
      Boolean(domains[selectedTabOrigin]) &&
      isAccessedFromDappConnectedSitePopover,
    [selectedTabOrigin, domains, isAccessedFromDappConnectedSitePopover],
  );

  useEffect(() => {
    endTrace({ name: TraceName.NetworkList });
  }, []);

  const currentlyOnTestnet = useSelector(getIsTestnetInUse);

  const [nonTestNetworks, testNetworks] = useMemo(
    () =>
      Object.entries(multichainNetworks).reduce(
        ([nonTestnetsList, testnetsList], [id, network]) => {
          let chainId = id;
          let isTest = false;

          if (network.isEvm) {
            // We keep using raw chain ID for EVM.
            chainId = convertCaipToHexChainId(network.chainId);
            isTest = TEST_CHAINS.includes(chainId as Hex);
          } else {
            isTest = NON_EVM_TESTNET_IDS.includes(network.chainId);
          }
          (isTest ? testnetsList : nonTestnetsList)[chainId] = network;
          return [nonTestnetsList, testnetsList];
        },
        [
          {} as Record<string, MultichainNetworkConfiguration>,
          {} as Record<string, MultichainNetworkConfiguration>,
        ],
      ),
    [multichainNetworks],
  );

  // The network currently being edited, or undefined
  // if the user is not currently editing a network.
  //
  // The memoized value is EVM specific, therefore we
  // provide the evmNetworks object as a dependency.
  const editedNetwork = useMemo(
    (): UpdateNetworkFields | undefined =>
      !editingChainId || editCompleted
        ? undefined
        : Object.entries(evmNetworks).find(
            ([chainId]) => chainId === editingChainId,
          )?.[1],
    [editingChainId, editCompleted, evmNetworks],
  );

  // Tracks which page the user is on
  const [actionMode, setActionMode] = useState(
    isAddingNewNetwork || editedNetwork
      ? ACTION_MODE.ADD_EDIT
      : ACTION_MODE.LIST,
  );

  const networkFormState = useNetworkFormState(editedNetwork);
  const { rpcUrls, setRpcUrls, blockExplorers, setBlockExplorers } =
    networkFormState;
  const pickerStep = PICKER_STEPS[actionMode] ?? null;

  useTrackNetworkManagementStep({
    step: pickerStep,
    entryPoint: NetworkManagementEntryPoint.NetworkPicker,
    chainId: editedNetwork?.chainId,
    rpcCount: rpcUrls.rpcEndpoints.length,
    networkType: getOptionalNetworkSectionKey(editedNetwork?.chainId),
  });

  const [orderedNetworks, setOrderedNetworks] = useState(
    sortNetworks(nonTestNetworks, orderedNetworksList),
  );
  const [prevNonTestNetworks, setPrevNonTestNetworks] =
    useState(nonTestNetworks);
  const [prevOrderedNetworksList, setPrevOrderedNetworksList] =
    useState(orderedNetworksList);

  if (
    nonTestNetworks !== prevNonTestNetworks ||
    orderedNetworksList !== prevOrderedNetworksList
  ) {
    setPrevNonTestNetworks(nonTestNetworks);
    setPrevOrderedNetworksList(orderedNetworksList);
    setOrderedNetworks(sortNetworks(nonTestNetworks, orderedNetworksList));
  }

  const featuredNetworksNotYetEnabled = useMemo(() => {
    // Filter out networks that are already enabled
    const availableNetworks = featuredNetworksBaseList.filter(
      ({ chainId }) => !evmNetworks[chainId],
    );

    // Apply blacklist filter to exclude blacklisted networks
    const filteredNetworks = getFilteredFeaturedNetworks(
      blacklistedChainIds,
      availableNetworks,
    );

    // Sort alphabetically
    return filteredNetworks.sort((a, b) => a.name.localeCompare(b.name));
  }, [evmNetworks, blacklistedChainIds, featuredNetworksBaseList]);

  // Searches networks by user input
  const [searchQuery, setSearchQuery] = useState('');
  const [focusSearch, setFocusSearch] = useState(false);

  const searchNetworks = useCallback(
    <Item,>(networks: Item[], query: string) =>
      query === ''
        ? networks
        : new Fuse(networks, {
            threshold: 0.2,
            location: 0,
            distance: 100,
            maxPatternLength: 32,
            minMatchCharLength: 1,
            shouldSort: false, // Maintain network order instead of ordering by search score
            keys: ['name', 'chainId', 'nativeCrrency'],
          }).search(query),
    [],
  );

  const searchedEnabledNetworks = useMemo(
    () => searchNetworks(orderedNetworks, searchQuery),
    [searchNetworks, orderedNetworks, searchQuery],
  );
  const searchedFeaturedNetworks = useMemo(
    () => searchNetworks(featuredNetworksNotYetEnabled, searchQuery),
    [searchNetworks, featuredNetworksNotYetEnabled, searchQuery],
  );
  const searchedTestNetworks = useMemo(
    () => searchNetworks(Object.values(testNetworks), searchQuery),
    [searchNetworks, testNetworks, searchQuery],
  );
  const searchedDefaultNetworks = useMemo(
    () =>
      searchedEnabledNetworks.filter(
        (network) => !isCustomNetworkConfiguration(network),
      ),
    [searchedEnabledNetworks],
  );
  const searchedCustomNetworks = useMemo(
    () => searchedEnabledNetworks.filter(isCustomNetworkConfiguration),
    [searchedEnabledNetworks],
  );
  const searchedEnabledNetworkSections = useMemo(
    () =>
      [
        {
          title: t('defaultNetworks'),
          networks: searchedDefaultNetworks,
        },
        {
          title: t('customNetworks'),
          networks: searchedCustomNetworks,
        },
      ].filter(({ networks }) => networks.length > 0),
    [searchedDefaultNetworks, searchedCustomNetworks, t],
  );
  const displayedEnabledNetworks = useMemo(
    () => searchedEnabledNetworkSections.flatMap(({ networks }) => networks),
    [searchedEnabledNetworkSections],
  );
  const hasEnabledNetworkResults = useMemo(
    () =>
      searchedDefaultNetworks.length > 0 || searchedCustomNetworks.length > 0,
    [searchedDefaultNetworks, searchedCustomNetworks],
  );

  // Re-orders networks when the user drag + drops them.
  const onDragEnd = useCallback(
    (result: DropResult) => {
      if (result.destination) {
        const newOrderedNetworks = [...displayedEnabledNetworks];
        const [removed] = newOrderedNetworks.splice(result.source.index, 1);
        newOrderedNetworks.splice(result.destination.index, 0, removed);
        dispatch(updateNetworksList(newOrderedNetworks.map((n) => n.chainId)));
        setOrderedNetworks(newOrderedNetworks);
      }
    },
    [displayedEnabledNetworks, dispatch],
  );

  // A sorted list of test networks that put Sepolia first then Linea Sepolia at the top
  // and the rest of the test networks in alphabetical order.
  const sortedTestNetworks = useMemo(() => {
    return sortNetworksByPrioity(searchedTestNetworks, [
      toEvmCaipChainId(ChainId.sepolia),
      toEvmCaipChainId(ChainId['linea-sepolia']),
    ]);
  }, [searchedTestNetworks]);

  const getMultichainNetworkConfigurationOrThrow = useCallback(
    (chainId: CaipChainId) => {
      const network = multichainNetworks[chainId];
      if (!network) {
        throw new Error(
          `Network configuration not found for chainId: ${chainId}`,
        );
      }
      return network;
    },
    [multichainNetworks],
  );

  const handleEvmNetworkChange = useCallback(
    async (chainId: CaipChainId, networkClientId?: string) => {
      try {
        const hexChainId = convertCaipToHexChainId(chainId);
        const { defaultRpcEndpoint } = getRpcDataByChainId(
          chainId,
          evmNetworks,
        );
        const finalNetworkClientId =
          networkClientId ?? defaultRpcEndpoint.networkClientId;

        if (isAccessedFromDappConnectedSitePopover && selectedTabOrigin) {
          const isNetworkPermitted = permittedChainIds.includes(hexChainId);

          if (!isNetworkPermitted) {
            await dispatch(addPermittedChain(selectedTabOrigin, chainId));
          }

          await setNetworkClientIdForDomain(
            selectedTabOrigin,
            finalNetworkClientId,
          );
        }

        dispatch(setActiveNetwork(finalNetworkClientId));
        dispatch(updateCustomNonce(''));
        dispatch(setNextNonce(''));
        dispatch(detectNfts(allChainIds));

        if (Object.keys(tokenNetworkFilter || {}).length <= 1) {
          dispatch(setTokenNetworkFilter({ [hexChainId]: true }));
        } else {
          const allOpts = Object.keys(evmNetworks).reduce(
            (acc, id) => {
              acc[id] = true;
              return acc;
            },
            {} as Record<string, boolean>,
          );
          dispatch(setTokenNetworkFilter(allOpts));
        }
      } finally {
        dispatch(toggleNetworkMenu());
      }
    },
    [
      isAccessedFromDappConnectedSitePopover,
      selectedTabOrigin,
      permittedChainIds,
      evmNetworks,
      allChainIds,
      tokenNetworkFilter,
      dispatch,
    ],
  );

  const handleNonEvmNetworkChange = useCallback(
    async (chainId: CaipChainId) => {
      dispatch(toggleNetworkMenu());
      dispatch(setActiveNetwork(chainId));
    },
    [dispatch],
  );

  const handleNetworkChange = useCallback(
    async (chainId: CaipChainId) => {
      const currentChain =
        getMultichainNetworkConfigurationOrThrow(currentChainId);
      const chain = getMultichainNetworkConfigurationOrThrow(chainId);

      if (chain.isEvm) {
        await handleEvmNetworkChange(chainId);
      } else {
        await handleNonEvmNetworkChange(chainId);
      }

      const chainIdToTrack = chain.isEvm
        ? convertCaipToHexChainId(chainId)
        : chainId;
      const currentChainIdToTrack = currentChain.isEvm
        ? convertCaipToHexChainId(currentChainId)
        : currentChainId;

      trackEvent(
        createEventBuilder(MetaMetricsEventName.NavNetworkSwitched)
          .addCategory(MetaMetricsEventCategory.Network)
          .addProperties({
            location: 'Network Menu',
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            chain_id: currentChainIdToTrack,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            from_network: currentChainIdToTrack,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            to_network: chainIdToTrack,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            custom_network: isCustomNetworkConfiguration(chain),
          })
          .build(),
      );
    },
    [
      currentChainId,
      getMultichainNetworkConfigurationOrThrow,
      handleEvmNetworkChange,
      handleNonEvmNetworkChange,
      trackEvent,
      createEventBuilder,
    ],
  );

  const isDiscoverBtnEnabled = useCallback(
    (chainId: Hex | `${string}:${string}`): boolean => {
      // The "Discover" button should be enabled when the mapping for the chainId is enabled in the feature flag json
      // and in the constants `CHAIN_ID_PORTFOLIO_LANDING_PAGE_URL_MAP`.
      return (
        Boolean(
          isNetworkDiscoverButtonEnabled?.[
            chainId as keyof typeof isNetworkDiscoverButtonEnabled
          ],
        ) && CHAIN_ID_PORTFOLIO_LANDING_PAGE_URL_MAP[chainId] !== undefined
      );
    },
    [isNetworkDiscoverButtonEnabled],
  );

  const hasMultiRpcOptions = useCallback(
    (network: MultichainNetworkConfiguration): boolean =>
      network.isEvm &&
      getRpcDataByChainId(network.chainId, evmNetworks).rpcEndpoints.length > 1,
    [evmNetworks],
  );

  const isNetworkEnabled = useCallback(
    (network: MultichainNetworkConfiguration): boolean => {
      return (
        network.isEvm ||
        (isUnlocked && completedOnboarding) ||
        hasAnyAccountsInNetwork(network.chainId)
      );
    },
    [isUnlocked, completedOnboarding, hasAnyAccountsInNetwork],
  );

  const getItemCallbacks = useCallback(
    (network: MultichainNetworkConfiguration): NetworkItemCallbacks => {
      const { chainId, isEvm } = network;
      const hexChainId = isEvm ? convertCaipToHexChainId(chainId) : undefined;
      const isDisableableDefault = isDisableableDefaultNetwork(chainId);
      const isEthereumMainnet =
        chainId === EthScope.Mainnet ||
        (isEvm && hexChainId === CHAIN_IDS.MAINNET);

      const canRemoveOrDisable =
        isUnlocked &&
        (isDisableableDefault
          ? !isEthereumMainnet
          : isEvm &&
            chainId !== currentChainId &&
            chainId !== EthScope.Mainnet);

      let onDeleteMenuLabel: 'disable' | 'delete' | undefined;
      if (canRemoveOrDisable) {
        onDeleteMenuLabel = isDisableableDefault ? 'disable' : 'delete';
      }

      const discoverChainId = isEvm ? hexChainId : chainId;
      const onDiscoverClick = isDiscoverBtnEnabled(
        discoverChainId as Hex | `${string}:${string}`,
      )
        ? () => {
            openWindow(
              CHAIN_ID_PORTFOLIO_LANDING_PAGE_URL_MAP[
                discoverChainId as keyof typeof CHAIN_ID_PORTFOLIO_LANDING_PAGE_URL_MAP
              ],
              '_blank',
            );
          }
        : undefined;

      const onDelete = canRemoveOrDisable
        ? () => {
            dispatch(toggleNetworkMenu());
            if (isDisableableDefault) {
              const removalChainId = hexChainId ?? chainId;
              trackNetworkManagementInteracted(
                { trackEvent, createEventBuilder },
                {
                  interactionType:
                    NetworkManagementInteractionType.NetworkRemovalRequested,
                  entryPoint: NetworkManagementEntryPoint.NetworkPicker,
                  chainId: removalChainId,
                  networkType: getNetworkSectionKey(removalChainId),
                },
              );
              // Track only once the removal has actually completed.
              Promise.resolve(dispatch(removeNetwork(chainId as CaipChainId)))
                .then(() =>
                  trackNetworkRemoved(
                    { trackEvent, createEventBuilder },
                    {
                      chainId: removalChainId,
                      entryPoint: NetworkManagementEntryPoint.NetworkPicker,
                      removalType: NetworkRemovalType.Disabled,
                    },
                  ),
                )
                .catch(() => undefined);
              return;
            }
            dispatch(
              showModal({
                name: 'CONFIRM_DELETE_NETWORK',
                target: hexChainId,
                metricsEntryPoint: NetworkManagementEntryPoint.NetworkPicker,
                onConfirm: () => undefined,
              }),
            );
          }
        : undefined;

      if (!isEvm) {
        return {
          onDelete,
          onDeleteMenuLabel,
          onDiscoverClick,
        };
      }

      const evmHexChainId = convertCaipToHexChainId(chainId);

      return {
        onDelete,
        onDeleteMenuLabel,
        onEdit: () => {
          dispatch(
            setEditedNetwork({
              chainId: evmHexChainId,
              nickname: network.name,
            }),
          );
          setActionMode(ACTION_MODE.ADD_EDIT);
        },
        onDiscoverClick,
        onRpcConfigEdit: hasMultiRpcOptions(network)
          ? () => {
              setActionMode(ACTION_MODE.SELECT_RPC);
              dispatch(
                setEditedNetwork({
                  chainId: evmHexChainId,
                }),
              );
            }
          : undefined,
        onRpcSelect: () => {
          setActionMode(ACTION_MODE.SELECT_RPC);
          dispatch(
            setEditedNetwork({
              chainId: evmHexChainId,
            }),
          );
        },
      };
    },
    [
      currentChainId,
      dispatch,
      hasMultiRpcOptions,
      isUnlocked,
      isDiscoverBtnEnabled,
      trackEvent,
      createEventBuilder,
    ],
  );

  // Renders a network in the network list
  const generateMultichainNetworkListItem = useCallback(
    (network: MultichainNetworkConfiguration) => {
      const isCurrentNetwork = network.chainId === currentChainId;
      const {
        onDelete,
        onDeleteMenuLabel,
        onEdit,
        onDiscoverClick,
        onRpcSelect,
      } = getItemCallbacks(network);
      const iconSrc = getNetworkIcon(network, networkImageUrls);

      return (
        <NetworkListItem
          key={network.chainId}
          chainId={network.chainId}
          name={network.name}
          iconSrc={iconSrc}
          iconSize={AvatarNetworkSize.Sm}
          selected={canSelectNetwork && isCurrentNetwork && !focusSearch}
          focus={canSelectNetwork && isCurrentNetwork && !focusSearch}
          rpcEndpoint={
            hasMultiRpcOptions(network)
              ? getRpcDataByChainId(network.chainId, evmNetworks)
                  .defaultRpcEndpoint
              : undefined
          }
          onClick={async () => {
            if (canSelectNetwork) {
              await handleNetworkChange(network.chainId);
            }
          }}
          onDeleteClick={onDelete}
          deleteMenuLabel={onDeleteMenuLabel}
          onEditClick={onEdit}
          onDiscoverClick={onDiscoverClick}
          onRpcEndpointClick={onRpcSelect}
          disabled={!isNetworkEnabled(network)}
          notSelectable={!canSelectNetwork}
        />
      );
    },
    [
      currentChainId,
      canSelectNetwork,
      focusSearch,
      getItemCallbacks,
      hasMultiRpcOptions,
      evmNetworks,
      handleNetworkChange,
      isNetworkEnabled,
      networkImageUrls,
    ],
  );

  const render = () => {
    if (actionMode === ACTION_MODE.LIST) {
      let draggableIndex = 0;

      return (
        <>
          <Box className="multichain-network-list-menu">
            <NetworkListSearch
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              setFocusSearch={setFocusSearch}
            />
            <Box>
              {!hasEnabledNetworkResults &&
              searchedFeaturedNetworks.length === 0 &&
              searchedTestNetworks.length === 0 &&
              focusSearch ? (
                <Text
                  paddingLeft={4}
                  paddingRight={4}
                  color={TextColor.textMuted}
                  data-testid="multichain-network-menu-popover-no-results"
                >
                  {t('noNetworksFound')}
                </Text>
              ) : (
                <DragDropContext onDragEnd={onDragEnd}>
                  <Droppable droppableId="characters">
                    {(provided) => (
                      <Box
                        className="characters"
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                      >
                        {searchedEnabledNetworkSections.map(
                          ({ title: sectionTitle, networks }) => (
                            <React.Fragment key={sectionTitle}>
                              <Box
                                padding={4}
                                display={Display.Flex}
                                justifyContent={JustifyContent.spaceBetween}
                              >
                                <Text color={TextColor.textAlternative}>
                                  {sectionTitle}
                                </Text>
                              </Box>
                              {networks.map((network) => {
                                const index = draggableIndex;
                                draggableIndex += 1;

                                return (
                                  <Draggable
                                    key={network.chainId}
                                    draggableId={network.chainId}
                                    index={index}
                                    isDragDisabled={searchQuery !== ''}
                                  >
                                    {(providedDrag) => (
                                      <Box
                                        ref={providedDrag.innerRef}
                                        {...providedDrag.draggableProps}
                                        {...providedDrag.dragHandleProps}
                                      >
                                        {generateMultichainNetworkListItem(
                                          network,
                                        )}
                                      </Box>
                                    )}
                                  </Draggable>
                                );
                              })}
                            </React.Fragment>
                          ),
                        )}
                        {provided.placeholder}
                      </Box>
                    )}
                  </Droppable>
                </DragDropContext>
              )}

              {searchedTestNetworks.length > 0 ? (
                <Box
                  paddingBottom={4}
                  paddingTop={4}
                  paddingLeft={4}
                  paddingRight={4}
                  display={Display.Flex}
                  justifyContent={JustifyContent.spaceBetween}
                >
                  <Text color={TextColor.textAlternative}>
                    {t('showTestnetNetworks')}
                  </Text>
                  <ToggleButton
                    dataTestId="network-menu-show-test-networks"
                    value={showTestnets}
                    disabled={currentlyOnTestnet}
                    onToggle={(value: boolean) => {
                      const newVal = !value;
                      dispatch(setShowTestNetworksPreference(newVal));
                      trackEvent(
                        createEventBuilder(
                          MetaMetricsEventName.TestNetworksDisplayed,
                        )
                          .addCategory(MetaMetricsEventCategory.Network)
                          .addProperties({
                            value: newVal,
                          })
                          .build(),
                      );
                    }}
                  />
                </Box>
              ) : null}

              {showTestnets ? (
                <Box className="multichain-network-list-menu">
                  {sortedTestNetworks.map((network) =>
                    generateMultichainNetworkListItem(network),
                  )}
                </Box>
              ) : null}

              <PopularNetworkList
                searchAddNetworkResults={searchedFeaturedNetworks}
                data-testid="add-popular-network-view"
              />
            </Box>
          </Box>

          <Box padding={4}>
            <Button
              size={ButtonSize.Lg}
              variant={ButtonVariant.Secondary}
              startIconName={IconName.Add}
              isFullWidth
              onClick={() => {
                trackEvent(
                  createEventBuilder(MetaMetricsEventName.AddNetworkButtonClick)
                    .addCategory(MetaMetricsEventCategory.Network)
                    .build(),
                );
                setActionMode(ACTION_MODE.ADD_EDIT);
              }}
            >
              {t('addACustomNetwork')}
            </Button>
          </Box>
        </>
      );
    } else if (actionMode === ACTION_MODE.ADD_EDIT) {
      return (
        <NetworksForm
          networkFormState={networkFormState}
          existingNetwork={editedNetwork}
          trackRpcUpdateFromBanner={trackRpcUpdateFromBanner}
          onRpcAdd={() => setActionMode(ACTION_MODE.ADD_RPC)}
          onBlockExplorerAdd={() => setActionMode(ACTION_MODE.ADD_EXPLORER_URL)}
        />
      );
    } else if (actionMode === ACTION_MODE.ADD_RPC) {
      return (
        <AddRpcUrlModal
          onAdded={(url, name) => {
            // Note: We could choose to rename the URL if it already exists with a different name
            if (rpcUrls.rpcEndpoints?.every((e) => !URI.equal(e.url, url))) {
              setRpcUrls({
                rpcEndpoints: [
                  ...rpcUrls.rpcEndpoints,
                  { url, name, type: RpcEndpointType.Custom },
                ],
                defaultRpcEndpointIndex: rpcUrls.rpcEndpoints.length,
              });
              trackRpcAdded(
                { trackEvent, createEventBuilder },
                {
                  chainId: editedNetwork?.chainId,
                  rpcCount: rpcUrls.rpcEndpoints.length + 1,
                  source: NetworkManagementSource.Manual,
                  entryPoint: NetworkManagementEntryPoint.NetworkPicker,
                },
              );
            }
            setActionMode(ACTION_MODE.ADD_EDIT);
          }}
        />
      );
    } else if (actionMode === ACTION_MODE.ADD_EXPLORER_URL) {
      return (
        <AddBlockExplorerModal
          onAdded={(url) => {
            if (blockExplorers.blockExplorerUrls?.every((u) => u !== url)) {
              setBlockExplorers({
                blockExplorerUrls: [...blockExplorers.blockExplorerUrls, url],
                defaultBlockExplorerUrlIndex:
                  blockExplorers.blockExplorerUrls.length,
              });
            }
            setActionMode(ACTION_MODE.ADD_EDIT);
          }}
        />
      );
    } else if (actionMode === ACTION_MODE.SELECT_RPC && editedNetwork) {
      return (
        <SelectRpcUrlModal
          networkConfiguration={evmNetworks[editedNetwork.chainId]}
          entryPoint={NetworkManagementEntryPoint.NetworkPicker}
          onNetworkChange={handleEvmNetworkChange}
        />
      );
    }
    return null; // Should not be reachable
  };

  let title;
  if (actionMode === ACTION_MODE.LIST) {
    title = t('manageNetworksMenuHeading');
  } else if (actionMode === ACTION_MODE.ADD_EDIT && !editedNetwork) {
    title = t('addACustomNetwork');
  } else if (actionMode === ACTION_MODE.ADD_RPC) {
    title = t('addRpcUrl');
  } else if (actionMode === ACTION_MODE.ADD_EXPLORER_URL) {
    title = t('addBlockExplorerUrl');
  } else if (actionMode === ACTION_MODE.SELECT_RPC) {
    title = t('selectRpcUrl');
  } else {
    title = editedNetwork?.name ?? '';
  }

  let onBack;
  if (actionMode === ACTION_MODE.ADD_EDIT) {
    onBack = () => {
      editedNetwork ? dispatch(setEditedNetwork()) : networkFormState.clear();

      setActionMode(ACTION_MODE.LIST);
    };
  } else if (
    actionMode === ACTION_MODE.ADD_RPC ||
    actionMode === ACTION_MODE.ADD_EXPLORER_URL
  ) {
    onBack = () => setActionMode(ACTION_MODE.ADD_EDIT);
  }

  if (isMultiRpcOnboarding) {
    onBack = onClose;
  }

  return (
    <Modal isOpen onClose={onClose}>
      <ModalOverlay />
      <ModalContent
        className="multichain-network-list-menu-content-wrapper p-0"
        modalDialogProps={{
          className: 'multichain-network-list-menu-content-wrapper__dialog',
          flexDirection: BoxFlexDirection.Column,
          paddingTop: 0,
          paddingBottom: 0,
        }}
      >
        <ModalHeader
          className={`pt-4 pr-4 ${
            actionMode === ACTION_MODE.SELECT_RPC ? 'pb-0' : 'pb-4'
          }`}
          onClose={onClose}
          closeButtonProps={{ ariaLabel: t('close') }}
          onBack={onBack as () => void}
          backButtonProps={{ ariaLabel: t('back') }}
        >
          <Text
            ellipsis
            variant={TextVariant.headingSm}
            textAlign={TextAlign.Center}
          >
            {title}
          </Text>
        </ModalHeader>
        {render()}
      </ModalContent>
    </Modal>
  );
};
