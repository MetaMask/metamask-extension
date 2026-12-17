import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';

import {
  Content,
  Header,
  Page,
} from '../../../components/multichain/pages/page';
import { TextVariant as LegacyTextVariant } from '../../../helpers/constants/design-system';
import { useI18nContext } from '../../../hooks/useI18nContext';
import {
  ACCOUNT_LIST_PAGE_ROUTE,
  CONNECT_HARDWARE_ROUTE,
  CONFIRM_TRANSACTION_ROUTE,
  DEFAULT_ROUTE,
  IMPORT_SRP_ROUTE,
  ADD_WALLET_PAGE_ROUTE,
  PREVIOUS_ROUTE,
} from '../../../helpers/constants/routes';
import {
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
} from '../../../../shared/constants/app';
import { getEnvironmentType } from '../../../../shared/lib/environment-type';
import {
  getIsAddSnapAccountEnabled,
  getIsWatchEthereumAccountEnabled,
  getManageInstitutionalWallets,
} from '../../../selectors';
import { INSTITUTIONAL_WALLET_SNAP_ID } from '../../../../shared/lib/accounts';
import {
  MetaMetricsEventAccountType,
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { useAnalytics } from '../../../hooks/useAnalytics';
import {
  ACCOUNT_WATCHER_NAME,
  ACCOUNT_WATCHER_SNAP_ID,
  // eslint-disable-next-line import-x/no-restricted-paths
} from '../../../../app/scripts/lib/snap-keyring/account-watcher-snap';
import { getSnapRoute } from '../../../helpers/utils/util';
import {
  PQTransactionType,
  getPQTransactionType,
  isPQKeyringType,
} from '@metamask/transaction-controller';
import { isEvmAccountType } from '@metamask/keyring-api';
import type { Hex } from '@metamask/utils';
import { PQAlgorithmToggle } from '../../../components/app/pq-algorithm-toggle';
import { PQDeployFunderSelect } from '../../../components/app/pq-deploy-funder-select';
import type { PQDeployFunder } from '../../../components/app/pq-deploy-funder-select/pq-deploy-funder-select';
import { getMetaMaskAccountsOrdered } from '../../../selectors';
import {
  getAccountGroupWithInternalAccounts,
  getSelectedAccountGroup,
} from '../../../selectors/multichain-accounts/account-tree';
import { getNativeCurrency } from '../../../ducks/metamask/metamask';
import {
  getCurrentChainId,
  getSelectedNetworkClientId,
} from '../../../../shared/lib/selectors/networks';
import { usePQAlgorithmSupport } from '../../../hooks/usePQAlgorithmSupport';
import {
  forceUpdateMetamaskState,
  getCode,
  hideLoadingIndication,
  showLoadingIndication,
} from '../../../store/actions';
import { useMessenger } from '../../../hooks/useMessenger';
import type { ChooseNewWalletTypeRouteMessenger } from './messenger';
import type { MetaMaskReduxDispatch } from '../../../store/store';
import type { WalletTypeOption } from './choose-new-wallet-type-page.types';

// Most accounts offered to deploy a post-quantum account.
const MAX_PQ_DEPLOY_FUNDERS = 3;

export const ChooseNewWalletTypePage = () => {
  const t = useI18nContext();
  const navigate = useNavigate();
  const dispatch = useDispatch<MetaMaskReduxDispatch>();
  const messenger = useMessenger<ChooseNewWalletTypeRouteMessenger>();
  const location = useLocation();
  const { trackEvent, createEventBuilder } = useAnalytics();

  const institutionalWalletsEnabled = useSelector(
    getManageInstitutionalWallets,
  );
  const addSnapAccountEnabled = useSelector(getIsAddSnapAccountEnabled);
  const isAddWatchEthereumAccountEnabled = useSelector(
    getIsWatchEthereumAccountEnabled,
  );

  // When opened in a fresh tab (e.g. redirected from side panel/popup),
  // there is no browser history to go back to. Navigate to account list
  // with replace and propagate fromFreshTab so upstream pages also use
  // explicit routing instead of history-based back navigation.
  const isFreshTab =
    location.key === 'default' ||
    (location.state as { fromFreshTab?: boolean } | null)?.fromFreshTab ===
      true;

  const handleBack = useCallback(() => {
    if (isFreshTab) {
      navigate(ACCOUNT_LIST_PAGE_ROUTE, {
        replace: true,
        state: { fromFreshTab: true },
      });
    } else {
      navigate(PREVIOUS_ROUTE);
    }
  }, [isFreshTab, navigate]);

  const handleImportWallet = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEventName.ImportSecretRecoveryPhrase)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          status: 'started',
          location: 'Add Wallet Modal',
        })
        .build(),
    );
    navigate(IMPORT_SRP_ROUTE);
  }, [trackEvent, createEventBuilder, navigate]);

  const handleImportAccount = useCallback(() => {
    navigate(ADD_WALLET_PAGE_ROUTE);
  }, [navigate]);

  const handleConnectHardwareWallet = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEventName.AddHardwareWalletClicked)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .build(),
    );

    if (
      getEnvironmentType() === ENVIRONMENT_TYPE_POPUP ||
      getEnvironmentType() === ENVIRONMENT_TYPE_SIDEPANEL
    ) {
      const keepWindowOpen =
        getEnvironmentType() === ENVIRONMENT_TYPE_SIDEPANEL;
      globalThis.platform.openExtensionInBrowser?.(
        CONNECT_HARDWARE_ROUTE,
        null,
        keepWindowOpen,
      );
      // The side panel stays open while the hardware wallet flow continues
      // in the expanded tab, so return it to the home screen instead of
      // leaving it on the add-wallet screen after accounts are selected.
      // The popup closes itself on handoff and needs no navigation.
      if (keepWindowOpen) {
        navigate(DEFAULT_ROUTE);
      }
    } else {
      navigate(CONNECT_HARDWARE_ROUTE);
    }
  }, [trackEvent, createEventBuilder, navigate]);

  const handleManageInstitutionalWallets = useCallback(() => {
    navigate(getSnapRoute(INSTITUTIONAL_WALLET_SNAP_ID));
  }, [navigate]);

  const handleAddSnapAccount = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEventName.AccountAddSelected)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          account_type: MetaMetricsEventAccountType.Snap,
          location: 'Main Menu',
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          hd_entropy_index: null,
        })
        .build(),
    );
    globalThis.platform.openTab({
      url: process.env.ACCOUNT_SNAPS_DIRECTORY_URL as string,
    });
  }, [trackEvent, createEventBuilder]);

  const handleAddWatchAccount = useCallback(() => {
    trackEvent(
      createEventBuilder(MetaMetricsEventName.AccountAddSelected)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          account_type: MetaMetricsEventAccountType.Snap,
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          snap_id: ACCOUNT_WATCHER_SNAP_ID,
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          snap_name: ACCOUNT_WATCHER_NAME,
          location: 'Main Menu',
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          hd_entropy_index: null,
        })
        .build(),
    );
    navigate(getSnapRoute(ACCOUNT_WATCHER_SNAP_ID));
  }, [trackEvent, createEventBuilder, navigate]);

  const chainId = useSelector(getCurrentChainId);
  const { supported: supportedPQKeyringTypes } = usePQAlgorithmSupport(
    chainId,
    true,
  );
  const [selectedPQKeyringType, setPQKeyringType] = useState<string>();

  // The selected algorithm if supported on the network, else the first
  // supported.
  const pqKeyringType =
    selectedPQKeyringType &&
    supportedPQKeyringTypes?.includes(selectedPQKeyringType)
      ? selectedPQKeyringType
      : supportedPQKeyringTypes?.[0];

  const isFrameChain =
    getPQTransactionType(chainId) === PQTransactionType.EIP8141;
  const accounts = useSelector(getMetaMaskAccountsOrdered) as {
    address: Hex;
    balance?: Hex;
  }[];
  const accountGroups = useSelector(getAccountGroupWithInternalAccounts);
  const selectedAccountGroup = useSelector(getSelectedAccountGroup);
  const ticker = useSelector(getNativeCurrency);

  const networkClientId = useSelector(getSelectedNetworkClientId);

  // The EVM accounts of the account groups with a balance on the current
  // network, as named in the account list: the selected group first, then the
  // richest.
  const fundedAccounts = useMemo(() => {
    if (!isFrameChain) {
      return [];
    }

    const balances = new Map(
      accounts.map(({ address, balance }) => [address.toLowerCase(), balance]),
    );

    return accountGroups
      .flatMap((group) => {
        const account = group.accounts.find(({ type }) =>
          isEvmAccountType(type),
        );
        const balance = account && balances.get(account.address.toLowerCase());

        return account && balance && BigInt(balance) > 0n
          ? [
              {
                address: account.address as Hex,
                balance: BigInt(balance),
                isPQ: isPQKeyringType(account.metadata.keyring.type),
                isSelected: group.id === selectedAccountGroup,
                name: group.metadata.name,
              },
            ]
          : [];
      })
      .sort((a, b) => {
        if (a.isSelected !== b.isSelected) {
          return a.isSelected ? -1 : 1;
        }

        return b.balance > a.balance ? 1 : -1;
      });
  }, [accountGroups, accounts, isFrameChain, selectedAccountGroup]);

  const pqFundedAddresses = fundedAccounts
    .filter(({ isPQ }) => isPQ)
    .map(({ address }) => address)
    .join(',');

  // Post-quantum accounts with code on the current network. Others can't fund
  // the deployment, as they would have to deploy themselves first.
  const [deployedPQAccounts, setDeployedPQAccounts] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const addresses = pqFundedAddresses
      ? (pqFundedAddresses.split(',') as Hex[])
      : [];

    Promise.all(
      addresses.map(async (address) => {
        const code = (await getCode(address, networkClientId).catch(
          () => '0x',
        )) as string;

        return code && code !== '0x' ? address : undefined;
      }),
    ).then((deployed) => {
      if (!cancelled) {
        setDeployedPQAccounts(
          deployed.filter((address): address is Hex => Boolean(address)),
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [networkClientId, pqFundedAddresses]);

  const funders = useMemo(
    () =>
      fundedAccounts
        .filter(
          ({ address, isPQ }) => !isPQ || deployedPQAccounts.includes(address),
        )
        .slice(0, MAX_PQ_DEPLOY_FUNDERS),
    [deployedPQAccounts, fundedAccounts],
  );

  const funderOptions: PQDeployFunder[] = useMemo(
    () =>
      funders.map(({ address, balance, name }) => ({
        address,
        balance: `${formatBalance(balance)} ${ticker}`,
        name,
      })),
    [funders, ticker],
  );

  const [selectedFunder, setFunder] = useState<Hex>();

  // The funder picked if still listed. None by default, so the account
  // deploys itself in its first transaction.
  const funder = funders.some(({ address }) => address === selectedFunder)
    ? selectedFunder
    : undefined;

  const handleAddPQAccount = useCallback(async () => {
    dispatch(showLoadingIndication());

    let deployTransactionId: string | undefined;

    try {
      ({ deployTransactionId } = await messenger.call(
        'PQAccountService:addPQAccount',
        pqKeyringType,
        funder,
      ));

      await forceUpdateMetamaskState(dispatch);
    } finally {
      dispatch(hideLoadingIndication());
    }

    navigate(
      deployTransactionId
        ? `${CONFIRM_TRANSACTION_ROUTE}/${deployTransactionId}`
        : DEFAULT_ROUTE,
    );
  }, [dispatch, funder, messenger, navigate, pqKeyringType]);

  const walletOptions: WalletTypeOption[] = useMemo(
    () => [
      {
        id: 'import-wallet',
        titleKey: 'importAWallet',
        descriptionKey: 'importAWalletDescription',
        iconName: IconName.Wallet,
        onClick: handleImportWallet,
      },
      {
        id: 'import-account',
        titleKey: 'importAnAccount',
        descriptionKey: 'importAnAccountDescription',
        iconName: IconName.Download,
        onClick: handleImportAccount,
      },
      {
        id: 'hardware-wallet',
        titleKey: 'connectAHardwareWallet',
        descriptionKey: 'connectAHardwareWalletDescription',
        iconName: IconName.Hardware,
        onClick: handleConnectHardwareWallet,
      },
      {
        id: 'pq-account',
        titleKey: 'addPQAccount',
        descriptionKey: 'addPQAccountDescription',
        iconName: IconName.SecurityKey,
        onClick: handleAddPQAccount,
        children: (
          <>
            <PQAlgorithmToggle
              keyringType={pqKeyringType ?? ''}
              onSelect={setPQKeyringType}
              supportedKeyringTypes={supportedPQKeyringTypes}
            />
            {isFrameChain && (
              <PQDeployFunderSelect
                funders={funderOptions}
                onSelect={setFunder}
                value={funder}
              />
            )}
          </>
        ),
      },
      ...(institutionalWalletsEnabled
        ? [
            {
              id: 'institutional-wallet',
              titleKey: 'manageInstitutionalWallets',
              iconName: IconName.Add,
              onClick: handleManageInstitutionalWallets,
            },
          ]
        : []),
      ...(addSnapAccountEnabled
        ? [
            {
              id: 'snap-account',
              titleKey: 'settingAddSnapAccount',
              iconName: IconName.Snaps,
              onClick: handleAddSnapAccount,
            },
          ]
        : []),
      ...(isAddWatchEthereumAccountEnabled
        ? [
            {
              id: 'watch-ethereum-account',
              titleKey: 'addEthereumWatchOnlyAccount',
              iconName: IconName.Eye,
              onClick: handleAddWatchAccount,
            },
          ]
        : []),
    ],
    [
      institutionalWalletsEnabled,
      addSnapAccountEnabled,
      isAddWatchEthereumAccountEnabled,
      handleImportWallet,
      handleImportAccount,
      handleConnectHardwareWallet,
      handleAddPQAccount,
      funder,
      funderOptions,
      isFrameChain,
      pqKeyringType,
      supportedPQKeyringTypes,
      handleManageInstitutionalWallets,
      handleAddSnapAccount,
      handleAddWatchAccount,
    ],
  );

  return (
    <Page className="choose-new-wallet-type-page">
      <Header
        textProps={{
          variant: LegacyTextVariant.headingSm,
        }}
        startAccessory={
          <ButtonIcon
            size={ButtonIconSize.Md}
            ariaLabel={t('back')}
            iconName={IconName.ArrowLeft}
            onClick={handleBack}
            data-testid="back-button"
          />
        }
      >
        {t('addWallet')}
      </Header>
      <Content padding={0}>
        <Box flexDirection={BoxFlexDirection.Column}>
          {walletOptions.map((option) => (
            <Box
              key={option.id}
              onClick={option.onClick}
              onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  option.onClick();
                }
              }}
              alignItems={BoxAlignItems.Center}
              paddingLeft={4}
              paddingRight={4}
              paddingTop={3}
              paddingBottom={3}
              gap={4}
              flexDirection={BoxFlexDirection.Row}
              className="min-h-[56px] cursor-pointer hover:bg-hover active:bg-pressed"
              role="button"
              tabIndex={0}
              data-testid={`choose-wallet-type-${option.id}`}
            >
              <AvatarIcon
                iconName={option.iconName}
                size={AvatarIconSize.Lg}
                severity={AvatarIconSeverity.Neutral}
                className="shrink-0"
              />
              <Box
                flexDirection={BoxFlexDirection.Column}
                className="flex-1 min-w-0"
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextDefault}
                  data-testid={`choose-wallet-type-${option.id}-title`}
                >
                  {t(option.titleKey)}
                </Text>
                {option.descriptionKey && (
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t(option.descriptionKey)}
                  </Text>
                )}
                {option.children && <Box marginTop={3}>{option.children}</Box>}
              </Box>
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Md}
                color={IconColor.IconAlternative}
                className="shrink-0"
              />
            </Box>
          ))}
        </Box>
      </Content>
    </Page>
  );
};

/**
 * Format a balance in wei as an amount of ether with up to 4 decimals.
 *
 * @param wei - Balance in wei.
 * @returns Formatted amount.
 */
function formatBalance(wei: bigint): string {
  const whole = wei / 10n ** 18n;
  const decimals = ((wei % 10n ** 18n) / 10n ** 14n)
    .toString()
    .padStart(4, '0')
    .replace(/0+$/u, '');

  return decimals ? `${whole}.${decimals}` : whole.toString();
}
