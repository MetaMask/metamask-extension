import type { AnalyticsControllerGetStateAction } from '@metamask/analytics-controller';
import type { ShowApprovalRequest } from '@metamask/approval-controller';
import type { ConnectivityAdapter } from '@metamask/connectivity-controller';
import type { Encryptor } from '@metamask/keyring-controller';
import type {
  AuthenticationControllerGetStateAction,
  AuthenticationControllerStateChangeEvent,
} from '@metamask/profile-sync-controller/auth';
import type { DefaultActions, DefaultEvents } from '@metamask/wallet';
import type { Json } from '@metamask/type-utils';
import { Browser } from 'webextension-polyfill';
import type { TransactionMetricsRequest } from '../../../shared/types/metametrics';
import type {
  OnboardingControllerGetStateAction,
  OnboardingControllerStateChangeEvent,
} from '../controllers/onboarding';
import type { PreferencesControllerStateChangeEvent } from '../controllers/preferences-controller';
import type { RootMessenger } from '../lib/messenger';
import type { MessengerClientFlatState } from '../messenger-client-init/controller-list';
import type { AccountTreeControllerInitMessengerActions } from './messengers/account-tree-controller-messenger';
import type {
  AnalyticsControllerInitMessengerActions,
  AnalyticsControllerInitMessengerEvents,
} from './messengers/analytics-controller-messenger';
import type { SeedlessOnboardingControllerInitMessengerActions } from './messengers/seedless-onboarding-controller-messenger';
import type {
  TransactionControllerInitMessengerActions,
  TransactionControllerInitMessengerEvents,
} from './messengers/transaction-controller-messenger';
import { PermissionControllerInitMessengerActions } from './messengers/permission-controller-messenger';

/**
 * The root messenger `initializeWallet` expects: the wallet defaults plus the
 * extra actions/events the extension-side wiring reads (the metaMetrics id from
 * `AnalyticsController`, the canonical profile id from `AuthenticationController`,
 * the remote feature flag toggle and canonical-id refresh subscriptions, the
 * AnalyticsController init messenger used by platform-adapter enrichment, and the
 * TransactionController init messenger used by extension hooks/listeners).
 * The remote feature flag enable/disable/update actions the toggle calls are
 * already covered by `DefaultActions`.
 */
export type WalletInitMessenger = RootMessenger<
  | AccountTreeControllerInitMessengerActions
  | AnalyticsControllerGetStateAction
  | AnalyticsControllerInitMessengerActions
  | AuthenticationControllerGetStateAction
  | DefaultActions
  | OnboardingControllerGetStateAction
  | SeedlessOnboardingControllerInitMessengerActions
  | TransactionControllerInitMessengerActions
  | PermissionControllerInitMessengerActions,
  | DefaultEvents
  | AnalyticsControllerInitMessengerEvents
  | AuthenticationControllerStateChangeEvent
  | OnboardingControllerStateChangeEvent
  | PreferencesControllerStateChangeEvent
  | TransactionControllerInitMessengerEvents
>;

export type InitializeWalletRequest = {
  connectivityAdapter: ConnectivityAdapter;
  encryptor?: Encryptor;
  getFlatState: () => MessengerClientFlatState;
  getPermittedAccounts: (origin?: string) => string[] | Promise<string[]>;
  getTransactionMetricsRequest: () => TransactionMetricsRequest;
  infuraProjectId: string;
  messenger: WalletInitMessenger;
  showApprovalRequest?: ShowApprovalRequest;
  state: Record<string, Record<string, Json>>;
  platform: Browser;
};
