/* eslint-disable import-x/no-useless-path-segments */
/* eslint-disable import-x/extensions */
import classnames from 'clsx';
import React, { Suspense, useCallback, useEffect } from 'react';
import { useLocation, Navigate, Outlet } from 'react-router-dom';
import { useIdleTimer } from 'react-idle-timer';

import type { ApprovalRequest } from '@metamask/approval-controller';
import type { Json } from '@metamask/utils';
import { MainLayout } from '#ui/layouts/main-layout';
import { ContentLayout } from '#ui/layouts/content-layout';
import { usePerpsPreload } from '../../hooks/perps/usePerpsPreload';
import { useAppSelector, useDispatch } from '../../store/hooks';
import Loading from '../../components/ui/loading-screen';

import {
  ASSET_ACTIVATION_LOADER_ROUTE,
  ASSET_DETAILS_ROUTE,
  ASSET_SECURITY_TRUST_ROUTE,
  ASSET_IMAGE_ROUTE,
  CONFIRM_ADD_SUGGESTED_TOKEN_ROUTE,
  CONFIRM_ADD_SUGGESTED_NFT_ROUTE,
  CONFIRM_TRANSACTION_ROUTE,
  CONNECT_ROUTE,
  DEFAULT_ROUTE,
  LOCK_ROUTE,
  NEW_ACCOUNT_ROUTE,
  RESTORE_VAULT_ROUTE,
  REVEAL_SEED_ROUTE,
  SEND_PAGE_ROUTE,
  LEGACY_SETTINGS_V2_ROUTE,
  SETTINGS_ROUTE,
  UNLOCK_ROUTE,
  CONFIRMATION_V_NEXT_ROUTE,
  ONBOARDING_ROUTE,
  PERMISSIONS,
  REVIEW_PERMISSIONS,
  SNAPS_ROUTE,
  SNAPS_VIEW_ROUTE,
  NOTIFICATIONS_ROUTE,
  NOTIFICATIONS_SETTINGS_ROUTE,
  CROSS_CHAIN_SWAP_ROUTE,
  HARDWARE_WALLET_SIGNATURES_ROUTE,
  TX_DETAILS_ROUTE,
  IMPORT_SRP_ROUTE,
  BASIC_FUNCTIONALITY_OFF_ROUTE,
  DEFI_ROUTE,
  RAMPS_BUILD_QUOTE_ROUTE,
  RAMPS_TOKEN_SELECTION_ROUTE,
  RAMPS_PAYMENT_METHOD_ROUTE,
  RAMPS_COMPLETE_BUY_ROUTE,
  RAMPS_BUY_INTERSTITIAL_ROUTE,
  DEEP_LINK_ROUTE,
  ACCOUNT_LIST_PAGE_ROUTE,
  MULTICHAIN_ACCOUNT_ADDRESS_LIST_PAGE_ROUTE,
  MULTICHAIN_ACCOUNT_PRIVATE_KEY_LIST_PAGE_ROUTE,
  ADD_WALLET_PAGE_ROUTE,
  CHOOSE_NEW_WALLET_TYPE_PAGE_ROUTE,
  MULTICHAIN_ACCOUNT_DETAILS_PAGE_ROUTE,
  MULTICHAIN_WALLET_DETAILS_PAGE_ROUTE,
  MULTICHAIN_SMART_ACCOUNT_PAGE_ROUTE,
  NETWORKS_ROUTE,
  TOKEN_MANAGEMENT_ROUTE,
  DISCOVER_SEARCH_ROUTE,
  CUSTOM_TOKEN_IMPORT_ROUTE,
  IMPORT_NFTS_ROUTE,
  SHIELD_PLAN_ROUTE,
  GATOR_PERMISSIONS,
  TOKEN_TRANSFER_DETAILS_ROUTE,
  REVIEW_GATOR_PERMISSIONS_DETAILS_ROUTE,
  REWARDS_ROUTE,
  PERPS_MARKET_LIST_ROUTE,
  DECRYPT_MESSAGE_REQUEST_PATH,
  ENCRYPTION_PUBLIC_KEY_REQUEST_PATH,
  PERPS_MARKET_DETAIL_ROUTE,
  PERPS_ORDER_ENTRY_ROUTE,
  PERPS_ACTIVITY_ROUTE,
  PERPS_TRANSACTION_DETAILS_ROUTE,
  PERPS_WITHDRAW_ROUTE,
  ACTIVITY_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
  MONEY_HOME_ROUTE,
  MONEY_ACTIVITY_ROUTE,
  MONEY_HOW_IT_WORKS_ROUTE,
  MONEY_TRANSACTION_DETAILS_ROUTE,
  MONEY_EARN_ROUTE,
  MONEY_DEPOSIT_ROUTE,
  CONTACTS_ROUTE,
  HARDWARE_WALLET_REPAIR_ROUTE,
  BATCH_SELL_ROOT_ROUTE,
  SYNC_ACCOUNTS_ROUTE,
  MFA_FLOW_ROUTE,
} from '../../helpers/constants/routes';
import { MUSD_CONVERSION_ROUTE } from '../musd/constants/routes';
import { getIsQrSyncEnabled } from '../../../shared/lib/environment';
import MfaFlowLauncher from '../mfa/mfa-flow-launcher';
import { getProviderConfig } from '../../../shared/lib/selectors/networks';
import {
  getNetworkIdentifier,
  getUnapprovedConfirmations,
  getShowExtensionInFullSizeView,
} from '../../selectors';
import { getIsDiscoverSearchEnabled } from '../../selectors/multichain/feature-flags';
import { getPreferences } from '../../../shared/lib/selectors/preferences';
import { useTheme } from '../../hooks/useTheme';
import { useUiInteractionReporter } from '../../hooks/useUiInteractionReporter';
import { useIsRedesignedConfirmationType } from '../../hooks/useIsRedesignedTransactionType';

import {
  hideIpfsModal,
  setCurrentCurrency,
  setLastActiveTime,
  hideDeprecatedNetworkModal,
  hideKeyringRemovalResultModal,
} from '../../store/actions';
import { pageChanged } from '../../ducks/history/history';
import { getCompletedOnboarding } from '../../ducks/metamask/metamask';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { useI18nContext } from '../../hooks/useI18nContext';
import Home from '../home/home.tsx';
import { DEFAULT_AUTO_LOCK_TIME_LIMIT } from '../../../shared/constants/preferences';
import {
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
  SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES,
} from '../../../shared/constants/app';
import { getEnvironmentType } from '../../../shared/lib/environment-type';

import {
  eagerRoute,
  mmLazy,
  type EagerRoute,
  type MMLazyComponent,
} from '../../helpers/utils/mm-lazy';
import { useMultichainAccountsIntroModal } from '../../hooks/useMultichainAccountsIntroModal';
import { useCloseSidePanelOnWalletReset } from '../../hooks/useCloseSidePanelOnWalletReset';
import { useNavigateRouteListener } from '../../hooks/useNavigateRouteListener';
import { useSpinDelay } from '../../hooks/useSpinDelay';
import { useBasicFunctionalityConsolidation } from '../../hooks/useBasicFunctionalityConsolidation';
import { LegacyLayout } from '../../layouts/legacy-layout';
import { RequireAuthenticated } from '../../layouts/require-authenticated';
import { RequireOnboarded } from '../../layouts/require-onboarded';
import { contactsRoutes } from '../contacts/contacts-router';
import RequireBasicFunctionality from '../../helpers/higher-order-components/require-basic-functionality/require-basic-functionality';
import { getCurrencyRateControllerCurrentCurrency } from '../../../shared/lib/selectors/assets-migration';
import { Toaster } from '../../components/ui/toast/toast';
import { ToastListener } from '../../components/app/toast-listener/toast-listener';
import { ALLOWED_CAPABILITIES as SNAP_VIEW_ROUTE_ALLOWED_CAPABILITIES } from '../snaps/snap-view/messenger';
import { ALLOWED_CAPABILITIES as HOME_ROUTE_ALLOWED_CAPABILITIES } from '../home/messenger';
import { ALLOWED_CAPABILITIES as MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES } from '../money/messenger';
import { ALLOWED_CAPABILITIES as ASSET_ROUTE_ALLOWED_CAPABILITIES } from '../asset/messenger';
import { createRouteWithMessenger } from '../../helpers/route-messenger-helpers';
import { UNLOCK_ROUTE_CAPABILITIES } from '../unlock-page/messenger';
import { RESTORE_VAULT_ROUTE_CAPABILITIES } from '../keychains/restore-vault-messenger';
import { REVEAL_SEED_ROUTE_CAPABILITIES } from '../keychains/reveal-seed-messenger';
import { PRIVATE_KEY_LIST_ROUTE_CAPABILITIES } from '../multichain-accounts/multichain-account-private-key-list-page/messenger';
import { RampsFlowLayout } from '../ramps/context/ramps-flow-context';
import NetworkConfirmationPopover from '../../components/multichain/network-list-menu/network-confirmation-popover/network-confirmation-popover';
import { getConnectingLabel, setTheme } from './utils';
import { ConfirmationRouter } from './confirmation-router';
import { NetworkHandler } from './network-handler';
import { GlobalMenuRouteTransition } from './global-menu-route-transition';

// Begin Lazy Routes
const TokenManagementPage = mmLazy(
  () => import('../token-management/index.ts'),
);
const DiscoverSearchPage = mmLazy(() => import('../discover-search/index.ts'));
const CustomTokenImportPage = mmLazy(
  () => import('../custom-token-import/index.ts'),
);
const ImportNftsPage = mmLazy(() => import('../import-nfts/index.ts'));

const SettingsV2LegacyRedirect = () => {
  const { pathname, search, hash } = useLocation();
  const canonicalPath = pathname.replace(
    LEGACY_SETTINGS_V2_ROUTE,
    SETTINGS_ROUTE,
  );

  return <Navigate to={`${canonicalPath}${search}${hash}`} replace />;
};

export const TokenManagementFeatureRoute = () => {
  return <TokenManagementPage />;
};

export const DiscoverSearchFeatureRoute = () => {
  const isDiscoverSearchEnabled = useAppSelector(getIsDiscoverSearchEnabled);

  if (!isDiscoverSearchEnabled) {
    return <Navigate to={DEFAULT_ROUTE} replace />;
  }

  return <DiscoverSearchPage />;
};

export const CustomTokenImportFeatureRoute = () => {
  return <CustomTokenImportPage />;
};

export const ImportNftsFeatureRoute = () => {
  return <ImportNftsPage />;
};

/**
 * Components a route may render: each is lazy-loaded through `mmLazy`, or kept
 * in the main bundle on purpose through `eagerRoute`.
 */
export type RoutePages = Record<string, MMLazyComponent | EagerRoute>;

/**
 * Every page `routeConfig` renders, as `<ROUTE_PAGES.Name />`. Add a new one as
 * `mmLazy(() => import('<path>'))`, or as `eagerRoute(Component, '<reason>')`
 * only when it must render without waiting for its chunk.
 */
export const ROUTE_PAGES = {
  OnboardingFlow: mmLazy(() => import('../onboarding-flow/index.ts')),
  Lock: mmLazy(() => import('../lock/index.ts')),
  UnlockPage: mmLazy(() => import('../unlock-page/index.ts')),
  RestoreVaultPage: mmLazy(() => import('../keychains/restore-vault.tsx')),
  ImportSrpPage: mmLazy(() => import('../multi-srp/import-srp/index.ts')),
  RevealSeedConfirmation: mmLazy(() => import('../keychains/reveal-seed.tsx')),
  Settings: mmLazy(() => import('../settings/index.ts')),
  SyncAccounts: mmLazy(() => import('../settings/sync-accounts/index.ts')),
  MfaFlowHost: mmLazy(() => import('../mfa/mfa-flow-host.tsx')),
  NetworksPage: mmLazy(() => import('../networks/index.ts')),
  TokenManagementPage,
  DiscoverSearchPage,
  CustomTokenImportPage,
  ImportNftsPage,
  NotificationDetails: mmLazy(() => import('../notification-details/index.js')),
  Notifications: mmLazy(() => import('../notifications/index.js')),
  SnapList: mmLazy(() => import('../snaps/snaps-list/index.js')),
  SnapView: mmLazy(() => import('../snaps/snap-view/index.js')),
  ConfirmEncryptionPublicKey: mmLazy(
    () => import('../confirm-encryption-public-key/index.js'),
  ),
  ConfirmDecryptMessage: mmLazy(
    () => import('../confirm-decrypt-message/index.js'),
  ),
  Confirm: mmLazy(() => import('../confirmations/confirm/confirm.tsx')),
  SendPage: mmLazy(() => import('../confirmations/send/index.ts')),
  CrossChainSwap: mmLazy(() => import('../bridge/index.tsx')),
  HardwareWalletSignaturesPage: mmLazy(
    () =>
      import('../hardware-wallets/swap/hardware-wallet-signatures-page.tsx'),
  ),
  PermissionsConnect: mmLazy(() => import('../permissions-connect/index.js')),
  ConfirmAddSuggestedTokenPage: mmLazy(
    () => import('../confirm-add-suggested-token/index.js'),
  ),
  ConfirmAddSuggestedNftPage: mmLazy(
    () => import('../confirm-add-suggested-nft/index.js'),
  ),
  ConfirmationPage: mmLazy(
    () => import('../confirmations/confirmation/index.js'),
  ),
  CreateAccountPage: mmLazy(
    () => import('../create-account/create-account.component.js'),
  ),
  NftFullImage: mmLazy(
    () =>
      import('../../components/app/assets/nfts/nft-details/nft-full-image.tsx'),
  ),
  Asset: mmLazy(() => import('../asset/index.js')),
  AssetActivationLoader: mmLazy(
    () => import('../asset/components/asset-activation-loader/index.ts'),
  ),
  SecurityTrustPage: mmLazy(() => import('../asset/security-trust/index.ts')),
  DeFiPage: mmLazy(() => import('../defi/components/defi-details-page.tsx')),
  RampsBuildQuote: mmLazy(() => import('../ramps/build-quote/index.ts')),
  RampsTokenSelection: mmLazy(
    () => import('../ramps/token-selection/index.ts'),
  ),
  RampsPaymentMethod: mmLazy(() => import('../ramps/payment-method/index.ts')),
  BuyInterstitial: mmLazy(() => import('../ramps/buy-interstitial/index.ts')),
  RampsCompleteBuy: mmLazy(() => import('../ramps/complete-buy/index.ts')),
  PermissionsPage: mmLazy(
    () =>
      import('../../components/multichain/pages/permissions-page/permissions-page.js'),
  ),
  GatorPermissionsPage: mmLazy(
    () =>
      import('../../components/multichain/pages/gator-permissions/gator-permissions-page.tsx'),
  ),
  GatorPermissionsTokenTransferPermissionsPage: mmLazy(
    () =>
      import('../../components/multichain/pages/gator-permissions/token-transfer/token-transfer-page.tsx'),
  ),
  GatorPermissionsReviewPermissionsPage: mmLazy(
    () =>
      import('../../components/multichain/pages/gator-permissions/review-permissions/review-gator-permissions-page.tsx'),
  ),
  DeepLink: mmLazy(() => import('../deep-link/deep-link.tsx')),
  BasicFunctionalityOff: mmLazy(
    () =>
      import('../basic-functionality-required/basic-functionality-required.tsx'),
  ),
  MultichainAccountDetailsPage: mmLazy(
    () =>
      import('../multichain-accounts/multichain-account-details-page/index.ts'),
  ),
  SmartAccountPage: mmLazy(
    () => import('../multichain-accounts/smart-account-page/index.ts'),
  ),
  ShieldPlan: mmLazy(() => import('../shield/plan/index.ts')),
  PerpsMarketDetailPage: mmLazy(
    () => import('../perps/perps-market-detail-page.tsx'),
  ),
  MarketListView: mmLazy(() => import('../perps/market-list/index.tsx')),
  PerpsActivityPage: mmLazy(() => import('../perps/perps-activity-page.tsx')),
  PerpsTransactionDetailsPage: mmLazy(
    () => import('../perps/perps-transaction-details-page.tsx'),
  ),
  ActivityPage: mmLazy(() => import('../activity/activity-page.tsx')),
  PerpsPage: mmLazy(() => import('../perps/perps-home-page.tsx')),
  MoneyHomePage: mmLazy(() => import('../money/index.ts')),
  MoneyActivityPage: mmLazy(() => import('../money/money-activity-page.tsx')),
  MoneyHowItWorksPage: mmLazy(
    () => import('../money/money-how-it-works-page.tsx'),
  ),
  MoneyTransactionDetailsPage: mmLazy(
    () => import('../money/money-transaction-details-page.tsx'),
  ),
  MoneyEarnPage: mmLazy(() => import('../money/money-earn-page.tsx')),
  MoneyDepositInterstitialPage: mmLazy(
    () => import('../money/money-deposit-interstitial-page.tsx'),
  ),
  PerpsWithdrawPage: mmLazy(() => import('../perps/perps-withdraw-page.tsx')),
  PerpsOrderEntryPage: mmLazy(
    () => import('../perps/perps-order-entry-page.tsx'),
  ),
  MusdConversionPage: mmLazy(() => import('../musd/index.tsx')),
  HardwareWalletRepair: mmLazy(
    () => import('../hardware-wallet-repair/index.ts'),
  ),
  TransactionDetailsRoute: mmLazy(
    () => import('../details/transaction-details-route.tsx'),
  ),
  RewardsPage: mmLazy(() => import('../rewards')),
  BatchSell: mmLazy(() => import('../batch-sell/batch-sell-page')),
  MultichainAccountAddressListPage: mmLazy(
    () =>
      import('../multichain-accounts/multichain-account-address-list-page/multichain-account-address-list-page'),
  ),
  MultichainAccountPrivateKeyListPage: mmLazy(
    () =>
      import('../multichain-accounts/multichain-account-private-key-list-page'),
  ),
  AccountList: mmLazy(() => import('../multichain-accounts/account-list')),
  AddWalletPage: mmLazy(() => import('../multichain-accounts/add-wallet-page')),
  ChooseNewWalletTypePage: mmLazy(
    () => import('../multichain-accounts/choose-new-wallet-type'),
  ),
  WalletDetailsPage: mmLazy(
    () => import('../multichain-accounts/wallet-details-page'),
  ),
  MultichainReviewPermissions: mmLazy(
    () =>
      import('../../components/multichain-accounts/permissions/permission-review-page/multichain-review-permissions-page'),
  ),
  PageNotFound: mmLazy(
    () => import('../../components/app/page-not-found/page-not-found.tsx'),
  ),
  Home: eagerRoute(
    Home,
    'Default route; kept in the main bundle so first render does not wait on a chunk.',
  ),
  TokenManagementFeatureRoute: eagerRoute(
    TokenManagementFeatureRoute,
    'Feature-flag wrapper that only chooses between lazy pages.',
  ),
  DiscoverSearchFeatureRoute: eagerRoute(
    DiscoverSearchFeatureRoute,
    'Feature-flag wrapper that only chooses between a redirect and a lazy page.',
  ),
  CustomTokenImportFeatureRoute: eagerRoute(
    CustomTokenImportFeatureRoute,
    'Thin wrapper around a lazy page.',
  ),
  ImportNftsFeatureRoute: eagerRoute(
    ImportNftsFeatureRoute,
    'Thin wrapper around a lazy page.',
  ),
  SettingsV2LegacyRedirect: eagerRoute(
    SettingsV2LegacyRedirect,
    'Redirect only; it renders no page.',
  ),
} as const satisfies RoutePages;

/**
 * Layouts in `routeConfig` that load through `mmLazy`, rendered as
 * `<ROUTE_LAYOUTS.Name />`. Add a new lazy layout here as
 * `mmLazy(() => import('<path>'))`.
 */
const ROUTE_LAYOUTS = {
  PerpsLayout: mmLazy(() => import('../perps/perps-layout.tsx')),
} as const satisfies Record<string, MMLazyComponent>;

/**
 * Overlays, modals and listeners that `Routes` mounts beside the pages. Add a
 * new one as `mmLazy(...)` inside `<Suspense fallback={null}>`, or as
 * `eagerRoute(Component, '<reason>')` only when it must mount on first render.
 */
const ROOT_COMPONENTS = {
  ConfirmationRouter: eagerRoute(
    ConfirmationRouter,
    'Renders nothing; its effect redirects pending approvals from the first render.',
  ),
  NetworkHandler: eagerRoute(
    NetworkHandler,
    'Renders nothing; its effect reacts to the unlock and confirmation-count transition, which a late mount would miss.',
  ),
  ToastListener: eagerRoute(
    ToastListener,
    'Renders no UI of its own; it mounts the listeners that react to transaction, Perps, Ramps and Money events.',
  ),
  MfaFlowLauncher: eagerRoute(
    MfaFlowLauncher,
    'Renders nothing; its effect opens the MFA page when a flow starts.',
  ),
  Toaster: eagerRoute(
    Toaster,
    'Its module also exports `toast` and `ToastContent`, so `mmLazy` cannot load the component alone.',
  ),
  QRHardwarePopover: mmLazy(
    () => import('../../components/app/qr-hardware-popover'),
  ),
  Modal: mmLazy(() => import('../../components/app/modals')),
  Alert: mmLazy(() => import('../../components/ui/alert')),
  NetworkConfirmationPopover: eagerRoute(
    NetworkConfirmationPopover,
    'The app needs confirmations at startup.',
  ),
  ToggleIpfsModal: mmLazy(
    () =>
      import('../../components/app/assets/nfts/nft-default-image/toggle-ipfs-modal'),
  ),
  BasicConfigurationModal: mmLazy(
    () => import('../../components/app/basic-configuration-modal'),
  ),
  BasicFunctionalityMigrationModal: mmLazy(
    () => import('../../components/app/basic-functionality-migration-modal'),
  ),
  DeprecatedNetworkModal: mmLazy(
    () =>
      import('../../components/app/deprecated-network-modal/DeprecatedNetworkModal'),
  ),
  KeyringSnapRemovalResult: mmLazy(
    () => import('../../components/app/modals/keyring-snap-removal-modal'),
  ),
  MultichainAccountIntroModalContainer: mmLazy(
    () => import('../../components/app/modals/multichain-accounts/intro-modal'),
  ),
  MoneyFtueSplash: mmLazy(
    () => import('../../components/app/money/money-ftue-splash'),
  ),
  Alerts: mmLazy(() => import('../../components/app/alerts')),
  ToastMaster: mmLazy(
    () => import('../../components/app/toast-master/toast-master'),
  ),
  Modals: mmLazy(() => import('./modals')),
} as const satisfies RoutePages;
// End Lazy Routes

export const routeConfig = [
  {
    element: <LegacyLayout />,
    children: [
      {
        path: `${ONBOARDING_ROUTE}/*`,
        element: <ROUTE_PAGES.OnboardingFlow />,
      },
      {
        path: LOCK_ROUTE,
        element: <ROUTE_PAGES.Lock />,
      },
      {
        element: <RequireOnboarded />,
        children: [
          createRouteWithMessenger({
            path: UNLOCK_ROUTE,
            element: <ROUTE_PAGES.UnlockPage />,
            capabilities: UNLOCK_ROUTE_CAPABILITIES,
          }),
        ],
      },
      {
        path: DEEP_LINK_ROUTE,
        element: <ROUTE_PAGES.DeepLink />,
      },
      {
        path: BASIC_FUNCTIONALITY_OFF_ROUTE,
        element: <ROUTE_PAGES.BasicFunctionalityOff />,
      },
      // Not behind `RequireAuthenticated`: social login recovery runs it while
      // the wallet is locked. The page sends any other flow to unlock.
      {
        path: MFA_FLOW_ROUTE,
        element: <ROUTE_PAGES.MfaFlowHost />,
      },
      createRouteWithMessenger({
        path: RESTORE_VAULT_ROUTE,
        element: <ROUTE_PAGES.RestoreVaultPage />,
        capabilities: RESTORE_VAULT_ROUTE_CAPABILITIES,
      }),
    ],
  },
  {
    element: <RequireAuthenticated />,
    children: [
      createRouteWithMessenger({
        path: `${REVEAL_SEED_ROUTE}/:keyringId?`,
        element: <ROUTE_PAGES.RevealSeedConfirmation />,
        capabilities: REVEAL_SEED_ROUTE_CAPABILITIES,
      }),
      {
        path: HARDWARE_WALLET_REPAIR_ROUTE,
        element: <ROUTE_PAGES.HardwareWalletRepair />,
      },
      {
        path: IMPORT_SRP_ROUTE,
        element: <ROUTE_PAGES.ImportSrpPage />,
      },
      {
        path: NETWORKS_ROUTE,
        element: (
          <GlobalMenuRouteTransition>
            <ROUTE_PAGES.NetworksPage />
          </GlobalMenuRouteTransition>
        ),
      },
      {
        path: TOKEN_MANAGEMENT_ROUTE,
        element: (
          <GlobalMenuRouteTransition>
            <ROUTE_PAGES.TokenManagementFeatureRoute />
          </GlobalMenuRouteTransition>
        ),
      },
      {
        path: CUSTOM_TOKEN_IMPORT_ROUTE,
        element: <ROUTE_PAGES.CustomTokenImportFeatureRoute />,
      },
      {
        path: IMPORT_NFTS_ROUTE,
        element: <ROUTE_PAGES.ImportNftsFeatureRoute />,
      },
      {
        path: `${SETTINGS_ROUTE}/*`,
        element: (
          <GlobalMenuRouteTransition>
            <ROUTE_PAGES.Settings />
          </GlobalMenuRouteTransition>
        ),
      },
      ...(getIsQrSyncEnabled()
        ? [
            {
              path: SYNC_ACCOUNTS_ROUTE,
              element: <ROUTE_PAGES.SyncAccounts />,
            },
          ]
        : []),
      {
        path: `${LEGACY_SETTINGS_V2_ROUTE}/*`,
        element: <ROUTE_PAGES.SettingsV2LegacyRedirect />,
      },
      {
        path: SEND_PAGE_ROUTE,
        element: <ROUTE_PAGES.SendPage />,
      },
      {
        path: `${CONFIRM_TRANSACTION_ROUTE}/:id?${DECRYPT_MESSAGE_REQUEST_PATH}`,
        element: <ROUTE_PAGES.ConfirmDecryptMessage />,
      },
      {
        path: `${CONFIRM_TRANSACTION_ROUTE}/:id?${ENCRYPTION_PUBLIC_KEY_REQUEST_PATH}`,
        element: <ROUTE_PAGES.ConfirmEncryptionPublicKey />,
      },
      {
        path: `${CONFIRM_TRANSACTION_ROUTE}/:id?/*`,
        element: <ROUTE_PAGES.Confirm />,
      },
      {
        path: `${CROSS_CHAIN_SWAP_ROUTE}${HARDWARE_WALLET_SIGNATURES_ROUTE}`,
        element: <ROUTE_PAGES.HardwareWalletSignaturesPage />,
      },
      {
        path: CONFIRM_ADD_SUGGESTED_TOKEN_ROUTE,
        element: <ROUTE_PAGES.ConfirmAddSuggestedTokenPage />,
      },
      {
        path: CONFIRM_ADD_SUGGESTED_NFT_ROUTE,
        element: <ROUTE_PAGES.ConfirmAddSuggestedNftPage />,
      },
      {
        path: `${CONFIRMATION_V_NEXT_ROUTE}/:id?`,
        element: <ROUTE_PAGES.ConfirmationPage />,
      },
      {
        path: `${NEW_ACCOUNT_ROUTE}/*`,
        element: <ROUTE_PAGES.CreateAccountPage />,
      },
      {
        path: `${CONNECT_ROUTE}/:id/*`,
        element: <ROUTE_PAGES.PermissionsConnect />,
      },
      {
        path: ASSET_IMAGE_ROUTE,
        element: <ROUTE_PAGES.NftFullImage />,
      },
      {
        path: ASSET_SECURITY_TRUST_ROUTE,
        element: <ROUTE_PAGES.SecurityTrustPage />,
      },
      {
        // Static path must be registered before ASSET_DETAILS_ROUTE so
        // `/asset/activation/loader` is not captured as `:chainId`.
        path: ASSET_ACTIVATION_LOADER_ROUTE,
        element: <ROUTE_PAGES.AssetActivationLoader />,
      },
      createRouteWithMessenger({
        path: ASSET_DETAILS_ROUTE,
        capabilities: ASSET_ROUTE_ALLOWED_CAPABILITIES,
        element: <ROUTE_PAGES.Asset />,
      }),
      {
        path: PERMISSIONS,
        element: (
          <GlobalMenuRouteTransition>
            <ROUTE_PAGES.PermissionsPage />
          </GlobalMenuRouteTransition>
        ),
      },
      {
        path: GATOR_PERMISSIONS,
        element: (
          <GlobalMenuRouteTransition>
            <ROUTE_PAGES.GatorPermissionsPage />
          </GlobalMenuRouteTransition>
        ),
      },
      {
        path: TOKEN_TRANSFER_DETAILS_ROUTE,
        element: <ROUTE_PAGES.GatorPermissionsTokenTransferPermissionsPage />,
      },
      {
        path: REVIEW_GATOR_PERMISSIONS_DETAILS_ROUTE,
        element: <ROUTE_PAGES.GatorPermissionsReviewPermissionsPage />,
      },
      {
        path: REVIEW_PERMISSIONS,
        element: <ROUTE_PAGES.MultichainReviewPermissions />,
      },
      {
        path: ACCOUNT_LIST_PAGE_ROUTE,
        element: <ROUTE_PAGES.AccountList />,
      },
      {
        path: MULTICHAIN_ACCOUNT_ADDRESS_LIST_PAGE_ROUTE,
        element: <ROUTE_PAGES.MultichainAccountAddressListPage />,
      },
      createRouteWithMessenger({
        path: MULTICHAIN_ACCOUNT_PRIVATE_KEY_LIST_PAGE_ROUTE,
        element: <ROUTE_PAGES.MultichainAccountPrivateKeyListPage />,
        capabilities: PRIVATE_KEY_LIST_ROUTE_CAPABILITIES,
      }),
      {
        path: ADD_WALLET_PAGE_ROUTE,
        element: <ROUTE_PAGES.AddWalletPage />,
      },
      {
        path: CHOOSE_NEW_WALLET_TYPE_PAGE_ROUTE,
        element: <ROUTE_PAGES.ChooseNewWalletTypePage />,
      },
      {
        path: MULTICHAIN_ACCOUNT_DETAILS_PAGE_ROUTE,
        element: <ROUTE_PAGES.MultichainAccountDetailsPage />,
      },
      {
        path: `${MULTICHAIN_SMART_ACCOUNT_PAGE_ROUTE}/:address`,
        element: <ROUTE_PAGES.SmartAccountPage />,
      },
      {
        path: MULTICHAIN_WALLET_DETAILS_PAGE_ROUTE,
        element: <ROUTE_PAGES.WalletDetailsPage />,
      },
      {
        path: CONTACTS_ROUTE,
        element: (
          <GlobalMenuRouteTransition>
            <Outlet />
          </GlobalMenuRouteTransition>
        ),
        children: contactsRoutes,
      },
      {
        path: `${TX_DETAILS_ROUTE}/:caipChainId/:txIdentifier`,
        element: <ROUTE_PAGES.TransactionDetailsRoute />,
      },
      {
        element: <RequireBasicFunctionality />,
        children: [
          {
            path: DISCOVER_SEARCH_ROUTE,
            element: (
              <GlobalMenuRouteTransition>
                <ROUTE_PAGES.DiscoverSearchFeatureRoute />
              </GlobalMenuRouteTransition>
            ),
          },
          {
            path: '/notifications/settings',
            element: <Navigate to={NOTIFICATIONS_SETTINGS_ROUTE} replace />,
          },
          {
            path: `${NOTIFICATIONS_ROUTE}/:uuid`,
            element: <ROUTE_PAGES.NotificationDetails />,
          },
          {
            path: NOTIFICATIONS_ROUTE,
            element: (
              <GlobalMenuRouteTransition>
                <ROUTE_PAGES.Notifications />
              </GlobalMenuRouteTransition>
            ),
          },
          {
            path: SNAPS_ROUTE,
            element: (
              <GlobalMenuRouteTransition>
                <ROUTE_PAGES.SnapList />
              </GlobalMenuRouteTransition>
            ),
          },
          createRouteWithMessenger({
            path: SNAPS_VIEW_ROUTE,
            capabilities: SNAP_VIEW_ROUTE_ALLOWED_CAPABILITIES,
            element: <ROUTE_PAGES.SnapView />,
          }),
          {
            path: `${BATCH_SELL_ROOT_ROUTE}/*`,
            element: <ROUTE_PAGES.BatchSell />,
          },
          {
            path: `${CROSS_CHAIN_SWAP_ROUTE}/*`,
            element: <ROUTE_PAGES.CrossChainSwap />,
          },
          {
            path: `${DEFI_ROUTE}/:chainId/:protocolId`,
            element: <ROUTE_PAGES.DeFiPage />,
          },
          {
            element: <RampsFlowLayout />,
            children: [
              {
                path: RAMPS_BUILD_QUOTE_ROUTE,
                element: <ROUTE_PAGES.RampsBuildQuote />,
              },
              {
                path: RAMPS_TOKEN_SELECTION_ROUTE,
                element: <ROUTE_PAGES.RampsTokenSelection />,
              },
              {
                path: RAMPS_PAYMENT_METHOD_ROUTE,
                element: <ROUTE_PAGES.RampsPaymentMethod />,
              },
            ],
          },
          {
            // Resolves the intent and redirects; no flow chrome to show.
            path: RAMPS_BUY_INTERSTITIAL_ROUTE,
            element: <ROUTE_PAGES.BuyInterstitial />,
          },
          {
            path: RAMPS_COMPLETE_BUY_ROUTE,
            element: <ROUTE_PAGES.RampsCompleteBuy />,
          },
          {
            path: `${MUSD_CONVERSION_ROUTE}/*`,
            element: <ROUTE_PAGES.MusdConversionPage />,
          },
          {
            path: SHIELD_PLAN_ROUTE,
            element: <ROUTE_PAGES.ShieldPlan />,
          },
          {
            path: REWARDS_ROUTE,
            element: <ROUTE_PAGES.RewardsPage />,
          },
          {
            element: <ROUTE_LAYOUTS.PerpsLayout />,
            children: [
              {
                path: `${PERPS_MARKET_DETAIL_ROUTE}/:symbol`,
                element: <ROUTE_PAGES.PerpsMarketDetailPage />,
              },
              {
                path: `${PERPS_ORDER_ENTRY_ROUTE}/:symbol`,
                element: <ROUTE_PAGES.PerpsOrderEntryPage />,
              },
              {
                path: PERPS_ACTIVITY_ROUTE,
                element: <ROUTE_PAGES.PerpsActivityPage />,
              },
              {
                path: PERPS_TRANSACTION_DETAILS_ROUTE,
                element: <ROUTE_PAGES.PerpsTransactionDetailsPage />,
              },
              {
                path: PERPS_MARKET_LIST_ROUTE,
                element: <ROUTE_PAGES.MarketListView />,
              },
              {
                path: PERPS_WITHDRAW_ROUTE,
                element: <ROUTE_PAGES.PerpsWithdrawPage />,
              },
            ],
          },
        ],
      },
      {
        element: <MainLayout />,
        children: [
          createRouteWithMessenger({
            path: DEFAULT_ROUTE,
            capabilities: HOME_ROUTE_ALLOWED_CAPABILITIES,
            element: <ROUTE_PAGES.Home />,
          }),
          {
            element: <RequireBasicFunctionality />,
            children: [
              {
                path: ACTIVITY_ROUTE,
                element: <ROUTE_PAGES.ActivityPage />,
              },
              {
                path: PERPS_HOME_PAGE_ROUTE,
                element: <ROUTE_PAGES.PerpsPage />,
              },
              createRouteWithMessenger({
                path: MONEY_HOME_ROUTE,
                capabilities: MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES,
                element: <ROUTE_PAGES.MoneyHomePage />,
              }),
            ],
          },
        ],
      },
      {
        element: <ContentLayout />,
        children: [
          {
            element: <RequireBasicFunctionality />,
            children: [
              createRouteWithMessenger({
                path: MONEY_ACTIVITY_ROUTE,
                capabilities: MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES,
                element: <ROUTE_PAGES.MoneyActivityPage />,
              }),
              createRouteWithMessenger({
                path: MONEY_HOW_IT_WORKS_ROUTE,
                capabilities: MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES,
                element: <ROUTE_PAGES.MoneyHowItWorksPage />,
              }),
              createRouteWithMessenger({
                path: MONEY_TRANSACTION_DETAILS_ROUTE,
                capabilities: MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES,
                element: <ROUTE_PAGES.MoneyTransactionDetailsPage />,
              }),
              createRouteWithMessenger({
                path: MONEY_EARN_ROUTE,
                capabilities: MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES,
                element: <ROUTE_PAGES.MoneyEarnPage />,
              }),
              createRouteWithMessenger({
                path: MONEY_DEPOSIT_ROUTE,
                capabilities: MONEY_HOME_ROUTE_ALLOWED_CAPABILITIES,
                element: <ROUTE_PAGES.MoneyDepositInterstitialPage />,
              }),
            ],
          },
        ],
      },
    ],
  },
  // Unmatched hashes stay in the address bar so route metrics still see them,
  // and render the missing-page screen instead of the crash page.
  {
    path: '*',
    element: <ROUTE_PAGES.PageNotFound />,
  },
];

export default function Routes() {
  const dispatch = useDispatch();
  const location = useLocation();

  const alertOpen = useAppSelector((state) => state.appState.alertOpen);
  const alertMessage = useAppSelector((state) => state.appState.alertMessage);
  const isLoading = useAppSelector((state) => state.appState.isLoading);
  const showLoadingOverlay = useSpinDelay(isLoading);
  const loadingMessage = useAppSelector(
    (state) => state.appState.loadingMessage,
  );
  const { autoLockTimeLimit = DEFAULT_AUTO_LOCK_TIME_LIMIT } =
    useAppSelector(getPreferences);
  const completedOnboarding = useAppSelector(getCompletedOnboarding);

  const textDirection = useAppSelector((state) => state.metamask.textDirection);
  const isUnlocked = useAppSelector(getIsUnlocked);
  usePerpsPreload(isUnlocked && completedOnboarding);
  const currentCurrency = useAppSelector(
    getCurrencyRateControllerCurrentCurrency,
  );
  const os = useAppSelector((state) => state.metamask.browserEnvironment?.os);
  const browser = useAppSelector(
    (state) => state.metamask.browserEnvironment?.browser,
  );
  const providerId = useAppSelector(getNetworkIdentifier);
  const { type: providerType } = useAppSelector(getProviderConfig);
  const theme = useTheme();
  const showExtensionInFullSizeView = useAppSelector(
    getShowExtensionInFullSizeView,
  );

  const isBasicConfigurationModalOpen = useAppSelector(
    (state) => state.appState.showBasicFunctionalityModal,
  );
  const isDeprecatedNetworkModalOpen = useAppSelector(
    (state) => state.appState.deprecatedNetworkModalOpen,
  );
  const isIpfsModalOpen = useAppSelector(
    (state) => state.appState.showIpfsModalOpen,
  );
  const currentExtensionPopupId = useAppSelector(
    (state) => state.metamask.currentExtensionPopupId,
  );

  const isShowKeyringSnapRemovalResultModal = useAppSelector(
    (state) => state.appState.showKeyringRemovalSnapModal,
  );
  const pendingConfirmations = useAppSelector(
    getUnapprovedConfirmations,
  ) as ApprovalRequest<Record<string, Json>>[];
  const hideShowKeyringSnapRemovalResultModal = () =>
    dispatch(hideKeyringRemovalResultModal());

  // Multichain intro modal logic (extracted to custom hook)
  const { showMultichainIntroModal, setShowMultichainIntroModal } =
    useMultichainAccountsIntroModal(isUnlocked, location);

  // Close the side panel when a wallet reset is in progress and the wallet
  // becomes unlocked on another MetaMask surface. The side panel keeps its own
  // Redux store, so an unlocked-but-not-onboarded panel can race second-pass
  // onboarding and trigger the onboarding lock trap.
  useCloseSidePanelOnWalletReset();

  useNavigateRouteListener();
  useBasicFunctionalityConsolidation();

  const isUsingRedesignedConfirmationType = useIsRedesignedConfirmationType();

  useEffect(() => {
    // Terminate the popup when another popup is opened
    // if the user is using RPC queueing
    if (
      currentExtensionPopupId !== undefined &&
      'metamask' in global &&
      typeof global.metamask === 'object' &&
      global.metamask &&
      'id' in global.metamask &&
      global.metamask.id !== undefined &&
      currentExtensionPopupId !== global.metamask.id
    ) {
      window.close();
    }
  }, [currentExtensionPopupId]);

  useEffect(() => {
    const windowType = getEnvironmentType();
    if (
      showExtensionInFullSizeView &&
      (windowType === ENVIRONMENT_TYPE_POPUP ||
        windowType === ENVIRONMENT_TYPE_SIDEPANEL)
    ) {
      global.platform?.openExtensionInBrowser?.();
    }
  }, [showExtensionInFullSizeView]);

  // Track location changes for metrics
  useEffect(() => {
    dispatch(pageChanged(location.pathname));
  }, [location.pathname, dispatch]);

  useEffect(() => {
    setTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!currentCurrency) {
      dispatch(setCurrentCurrency('usd'));
    }
  }, [currentCurrency, dispatch]);

  useUiInteractionReporter();

  const handleIdleAction = useCallback(() => {
    dispatch(setLastActiveTime());
  }, [dispatch]);

  const { reset: resetIdleTimer, pause: pauseIdleTimer } = useIdleTimer({
    onAction: autoLockTimeLimit > 0 ? handleIdleAction : undefined,
    throttle: 1000,
    // Never auto-start on mount; the effect below drives the timer so it
    // correctly starts or stops whenever autoLockTimeLimit changes at runtime.
    startOnMount: false,
  });

  // Start the idle timer whenever auto-lock is enabled, and stop it when the
  // user sets the timeout to "Never" (0). Using reset() instead of relying on
  // startOnMount means the timer also starts correctly when the user switches
  // from "Never" to a positive timeout after the component has already mounted.
  useEffect(() => {
    if (autoLockTimeLimit > 0) {
      resetIdleTimer();
    } else {
      pauseIdleTimer();
    }
  }, [autoLockTimeLimit, resetIdleTimer, pauseIdleTimer]);

  const renderRoutes = () => (
    <Suspense fallback={null}>
      <Outlet />
    </Suspense>
  );

  const t = useI18nContext();

  const loadMessage = loadingMessage
    ? getConnectingLabel(loadingMessage, { providerType, providerId }, { t })
    : null;

  const isShowingDeepLinkRoute = location.pathname === DEEP_LINK_ROUTE;

  const isLoadingShown =
    showLoadingOverlay &&
    completedOnboarding &&
    !pendingConfirmations.some(
      (confirmation) =>
        confirmation.type ===
        SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES.showSnapAccountRedirect,
    ) &&
    // In the redesigned screens, we hide the general loading spinner and the
    // loading states are on a component by component basis.
    !isUsingRedesignedConfirmationType &&
    // We don't want to show the loading screen on the deep link route, as it
    // is already a fullscreen interface.
    !isShowingDeepLinkRoute;

  const environmentType = getEnvironmentType();
  const isSidepanel = environmentType === ENVIRONMENT_TYPE_SIDEPANEL;

  return (
    <div
      className={classnames('app', {
        [`os-${os}`]: Boolean(os),
        [`browser-${browser}`]: Boolean(browser),
        'group app--sidepanel': isSidepanel,
      })}
      dir={textDirection}
    >
      <ROOT_COMPONENTS.ConfirmationRouter />
      <ROOT_COMPONENTS.NetworkHandler />
      <ROOT_COMPONENTS.ToastListener />
      <ROOT_COMPONENTS.MfaFlowLauncher />

      <Suspense fallback={null}>
        <ROOT_COMPONENTS.QRHardwarePopover />
      </Suspense>
      {isUnlocked ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.Modal />
        </Suspense>
      ) : null}
      <Suspense fallback={null}>
        <ROOT_COMPONENTS.Alert visible={alertOpen} msg={alertMessage} />
      </Suspense>

      <ROOT_COMPONENTS.NetworkConfirmationPopover />
      {isIpfsModalOpen ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.ToggleIpfsModal
            onClose={() => dispatch(hideIpfsModal())}
          />
        </Suspense>
      ) : null}
      {isBasicConfigurationModalOpen ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.BasicConfigurationModal />
        </Suspense>
      ) : null}
      {isUnlocked ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.BasicFunctionalityMigrationModal />
        </Suspense>
      ) : null}
      {isDeprecatedNetworkModalOpen ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.DeprecatedNetworkModal
            onClose={() => dispatch(hideDeprecatedNetworkModal())}
          />
        </Suspense>
      ) : null}
      {isShowKeyringSnapRemovalResultModal && (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.KeyringSnapRemovalResult
            isOpen={isShowKeyringSnapRemovalResultModal}
            onClose={hideShowKeyringSnapRemovalResultModal}
          />
        </Suspense>
      )}

      {showMultichainIntroModal ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.MultichainAccountIntroModalContainer
            onClose={() => setShowMultichainIntroModal(false)}
          />
        </Suspense>
      ) : null}

      {isLoadingShown ? <Loading loadingMessage={loadMessage} /> : null}

      {renderRoutes()}

      {isUnlocked ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.MoneyFtueSplash />
        </Suspense>
      ) : null}

      {isUnlocked ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.Alerts />
        </Suspense>
      ) : null}
      <Suspense fallback={null}>
        <ROOT_COMPONENTS.ToastMaster />
      </Suspense>

      {isUnlocked ? <ROOT_COMPONENTS.Toaster /> : null}
      {isUnlocked ? (
        <Suspense fallback={null}>
          <ROOT_COMPONENTS.Modals />
        </Suspense>
      ) : null}
    </div>
  );
}
