import type { AuthConnection } from '@metamask/seedless-onboarding-controller';
import { Json } from '@metamask/type-utils';
import type {
  DeviceType,
  EnvironmentType,
  InstallType,
  Os,
  Platform,
} from './app';
import { LedgerTransportTypes } from './hardware-wallets';

type JsonWithUndefined =
  | null
  | boolean
  | number
  | string
  | undefined
  | Json[]
  | {
      [prop: string]: Json;
    };

/**
 * Used to attach context of where the user was at in the application when the
 * event was triggered. Also included as full details of the current page in
 * page events.
 */
export type MetaMetricsPageObject = {
  /**
   * The path of the current page (e.g. "/home").
   */
  path?: string;
  /**
   * The title of the current page (e.g. "home").
   */
  title?: string;
  /**
   * The fully qualified URL of the current page.
   */
  url?: string;
};

/**
 * The dapp that triggered an interaction (MetaMask only).
 */
export type MetaMetricsReferrerObject = {
  /**
   * The origin of the dapp issuing the notification.
   */
  url?: string;
};

/**
 * We attach context to every meta metrics event that help to qualify our
 * analytics. This type has all optional values because it represents a
 * returned object from a method call. Ideally app and userAgent are
 * defined on every event. This is confirmed in the getTrackMetaMetricsEvent
 * function, but still provides the consumer a way to override these values if
 * necessary.
 */
export type MetaMetricsContext = {
  /**
   * Application metadata.
   */
  app: {
    /**
     * The name of the application tracking the event.
     */
    name: string;
    /**
     * The version of the application.
     */
    version: string;
  };
  /**
   * The user agent of the application.
   */
  userAgent: string;
  /**
   * An object representing details of the current page.
   */
  page?: MetaMetricsPageObject;
  /**
   * The dapp that triggered an interaction (MetaMask only).
   */
  referrer?: MetaMetricsReferrerObject;
  /**
   * The marketing campaign cookie ID.
   */
  marketingCampaignCookieId?: string | null;
};

export type MetaMetricsEventPayload = {
  /**
   * The event name to track.
   */
  event: string;
  /**
   * The category to associate the event to.
   */
  category?: string;
  /**
   * The type of environment this event occurred in. Defaults to the background
   * process type.
   */
  environmentType?: string;
  /**
   * Custom values to track. Keys in this object must be `snake_case`.
   */
  properties?: Record<string, Json>;

  /**
   * Sensitive values to track. These properties will be sent in an additional
   * event that excludes the user's `metaMetricsId`. Keys in this object must be
   * in `snake_case`.
   */
  sensitiveProperties?: Record<string, Json>;
  /**
   * Amount of currency that the event creates in revenue for MetaMask.
   */
  revenue?: number;
  /**
   * ISO-4127-formatted currency for events with revenue. Defaults to US
   * dollars.
   */
  currency?: string;
  /**
   * Abstract business "value" attributable to customers who trigger this event.
   */
  value?: number;
  /**
   * The page/route that the event occurred on.
   */
  page?: MetaMetricsPageObject;
  /**
   * The origin of the dapp that triggered this event.
   */
  referrer?: MetaMetricsReferrerObject;
};

export type UnsanitizedMetaMetricsEventPayload = Omit<
  MetaMetricsEventPayload,
  'properties'
> & {
  properties?: Record<string, JsonWithUndefined>;
};

export type MetaMetricsEventOptions = {
  /**
   * Whether to exclude the user's `metaMetricsId` for anonymity.
   */
  excludeMetaMetricsId?: boolean;
  /**
   * Is this event a holdover from Matomo that needs further migration? When
   * true, sends the data to a special Segment source that marks the event data
   * as not conforming to our schema.
   */
  matomoEvent?: boolean;
  /**
   * Values that can used in the "properties" tracking object as keys,
   */
  contextPropsIntoEventProperties?: string | string[];
};

/**
 * Options accepted when opening an event fragment.
 *
 * Fragments themselves live in the `AnalyticsController`, which stores the
 * platform-agnostic `properties`, `sensitiveProperties` and `context`. The
 * extension-specific fields below are flattened into those by
 * `app/scripts/controllers/analytics`, so every event a fragment emits is
 * shaped exactly like one built through `trackEvent`.
 */
export type MetaMetricsEventFragmentOptions = {
  /**
   * The fragment id. Generated when not supplied.
   */
  id?: string;
  /**
   * An event name to fire immediately upon fragment creation. This is useful
   * for building funnels and for reduction of code duplication.
   */
  initialEvent?: string;
  /**
   * The event name to fire when the fragment is closed in an affirmative action.
   */
  successEvent?: string;
  /**
   * The event name to fire when the fragment is closed with a rejection.
   */
  failureEvent?: string;
  /**
   * The event category to use for every event the fragment fires.
   */
  category?: string;
  /**
   * Should this fragment survive a restart of the background process. Fragments
   * that do not set this are discarded on the next initialization, since the
   * journey they belonged to cannot be resumed.
   */
  persist?: boolean;
  /**
   * Custom values to track. Keys in this object must be `snake_case`.
   */
  properties?: Record<string, Json>;
  /**
   * Sensitive values to track. These properties will be sent in an additional
   * event that excludes the user's `metaMetricsId`. Keys in this object must be
   * in `snake_case`.
   */
  sensitiveProperties?: Record<string, Json>;
  /**
   * The type of environment the fragment was opened in. Defaults to the
   * background process type.
   */
  environmentType?: string;
  /**
   * The page/route that the event occurred on.
   */
  page?: MetaMetricsPageObject;
  /**
   * The origin of the dapp that triggered this event.
   */
  referrer?: MetaMetricsReferrerObject;
};

/**
 * The fields that can be written to an already open event fragment.
 */
export type MetaMetricsEventFragmentPayload = Pick<
  MetaMetricsEventFragmentOptions,
  'properties' | 'sensitiveProperties'
>;

/**
 * Data sent to the `segment.track` method.
 */
export type SegmentEventPayload = {
  /**
   * The MetaMetrics id for the user.
   */
  userId?: string;
  /**
   * An anonymous ID that is used to track sensitive data while preserving
   * anonymity.
   */
  anonymousId?: string;
  /**
   * The name of the event to track.
   */
  event: string;
  /**
   * Properties to attach to the event.
   */
  properties: {
    params?: Record<string, string>;
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
    legacy_event?: boolean;
    locale: string;
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
    chain_id: string | null;
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
    chain_id_caip?: string;
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
    environment_type?: string;
    revenue?: number;
    value?: number;
    currency?: string;
    category?: string;
    /**
     * The profile ID of the user if they have been signed in.
     */
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
    profile_id?: string;
    /**
     * The canonical profile ID grouping profile IDs for the same person.
     */
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
    // eslint-disable-next-line @typescript-eslint/naming-convention
    canonical_profile_id?: string;
  };
  /**
   * The context the event occurred in.
   */
  context: MetaMetricsContext;
  /**
   * The message id
   */
  messageId?: string;

  /**
   * The timestamp of the event.
   */
  timestamp?: string;
  /*
   * The event name.
   */
  name?: string;
  /*
   * The user trais
   */
  traits?: MetaMetricsUserTraits;
};

/**
 * Data sent to MetaMetrics for page views.
 */
export type MetaMetricsPagePayload = {
  /**
   * The name of the page that was viewed.
   */
  name?: string;
  /**
   * The variadic parts of the page URL.
   *
   * Example: If the route is `/asset/:asset` and the path is `/asset/ETH`,
   * the `params` property would be `{ asset: 'ETH' }`.
   */
  params?: Record<string, string>;
  /**
   * The environment type that the page was viewed in.
   */
  environmentType?: EnvironmentType;
  /**
   * The details of the page.
   */
  page?: MetaMetricsPageObject;
  /**
   * The dapp that triggered the page view.
   */
  referrer?: MetaMetricsReferrerObject;
};

/**
 * Data sent to MetaMetrics for user traits.
 */
export type MetaMetricsUserTraits = {
  /**
   * The number of entries in the user's address book.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  address_book_entries?: number;
  /**
   * The type of ledger connection set by user preference.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  ledger_connection_type?: LedgerTransportTypes;
  /**
   * An array consisting of chain IDs that represent the networks added by the
   * user.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  networks_added?: string[];
  /**
   * An array consisting of chain IDs that represent the networks added by the
   * user that do not have a ticker.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  networks_without_ticker?: string[];
  /**
   * Does the user have the Autodetect NFTs feature enabled?
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  nft_autodetection_enabled?: boolean;
  /**
   * A number representing the number of identities (accounts) added to the
   * user's wallet.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_accounts?: number;
  /**
   * A number representing the amount of NFT collections from which the user
   * possesses NFTs.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_nft_collections?: number;
  /**
   * A number representing the amount of all NFTs the user possesses across all
   * networks and accounts.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_nfts?: number;
  /**
   * The total number of token contracts the user has across all networks and
   * accounts.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_tokens?: number;
  /**
   * The number of HD Entropies the user has.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_hd_entropies?: number;
  /**
   * Does the user have the OpenSea API enabled?
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  opensea_api_enabled?: boolean;
  /**
   * Does the user have 3Box sync enabled?
   *
   * @deprecated
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  three_box_enabled?: boolean;
  /**
   * Which theme the user has selected.
   */
  theme?: string;
  /**
   * Does the user have token detection enabled?
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  token_detection_enabled?: boolean;
  /**
   * Does the user have a selected currency in the settings
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  current_currency?: string;
  /**
   * Does the user have show native token as main balance enabled.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  show_native_token_as_main_balance?: boolean;
  /**
   * Does the user have native currency enabled?
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  use_native_as_primary_currency?: boolean;
  /**
   * Does the user opt in for metrics
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  is_metrics_opted_in?: boolean | null;
  /**
   * Does the user accepted marketing consent
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  has_marketing_consent?: boolean | null;
  /**
   * The date the extension was installed.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  install_date_ext?: string;
  /**
   * The raw Google Analytics cookie value read at install time.
   */
  // eslint-disable-next-line @typescript-eslint/naming-convention
  cookie_id?: string;
  /**
   * The parsed Google Analytics client identifier read at install time.
   */
  // eslint-disable-next-line @typescript-eslint/naming-convention
  ga_client_id?: string;
  /**
   * The persistence storage kind currently in use.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  storage_kind?: 'data' | 'split';
  /**
   * Whether the security provider feature has been enabled.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  security_providers?: string[];
  /**
   * Does the user change the token sort order on the asset list.
   * Event values are {@link MetaMetricsTokenSortPreference}.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  token_sort_preference?: string;
  /**
   * Whether privacy mode is enabled.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  privacy_mode_toggle?: boolean;
  /**
   * The selected token network filters.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  selected_network_filter?: string[];
  /**
   * The number of petname addresses
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  petname_addresses_count?: number;
  /**
   * The canonical profile ID of the user if they have been signed in
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  canonical_profile_id?: string;
  /**
   * The account type derived from the user's onboarding flow.
   */
  // eslint-disable-next-line @typescript-eslint/naming-convention
  account_type?:
    | 'metamask'
    | 'imported'
    | `metamask_${AuthConnection}`
    | `imported_${AuthConnection}`;
  /**
   * The configured EVM and non-EVM chain ids in CAIP-2 format.
   */
  // eslint-disable-next-line @typescript-eslint/naming-convention
  chain_id_list?: string[];
  /**
   * The platform (browser) where the extension is running.
   */
  platform?: Platform;
  /**
   * The installation type of the extension.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  install_type?: InstallType;
  /**
   * Whether the device is mobile or desktop.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  device_type?: DeviceType;
  /**
   * The operating system (normalized).
   */
  os?: Os;
  /**
   * Total BIP44 account groups across all keyring types — what users perceive
   * as "accounts" in the Account Management UI.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_account_groups?: number;
  /**
   * Number of accounts added via raw private key (Simple Key Pair keyring).
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_imported_accounts?: number;
  /**
   * Number of account groups from Ledger hardware wallet.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_ledger_accounts?: number;
  /**
   * Number of account groups from Trezor hardware wallet.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_trezor_accounts?: number;
  /**
   * Number of account groups from Lattice (GridPlus) hardware wallet.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_lattice_accounts?: number;
  /**
   * Number of account groups from QR-based hardware wallets (OneKey, Keystone,
   * AirGap Vault, CoolWallet, DCent, Ngrave, imToken, Keycard Shell).
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_qr_hardware_accounts?: number;
  /**
   * Total number of hardware wallet accounts across all hardware wallet types
   * (Ledger, Trezor, Lattice, QR-based). Combined with number_of_hd_entropies
   * and number_of_imported_accounts, gives the total number of wallets.
   */
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  number_of_hardware_wallets?: number;
};

export enum MetaMetricsUserTrait {
  /**
   * Identifies if the user has opted in for MetaMetrics
   */
  IsMetricsOptedIn = 'is_metrics_opted_in',
  /**
   * Identifies is the user has given marketing consent
   */
  HasMarketingConsent = 'has_marketing_consent',
  /**
   * Identified when the user adds or modifies addresses in the address book.
   */
  AddressBookEntries = 'address_book_entries',
  /**
   * Identified when the user installed the extension.
   */
  InstallDateExt = 'install_date_ext',
  /**
   * Identified from the raw Google Analytics cookie value captured at install time.
   */
  CookieId = 'cookie_id',
  /**
   * Identified from the Google Analytics client identifier captured at install time.
   */
  GaClientId = 'ga_client_id',
  /**
   * Identifies which persistence storage kind is in use.
   */
  StorageKind = 'storage_kind',
  /**
   * Identified when the Ledger Live connection type is changed.
   */
  LedgerConnectionType = 'ledger_connection_type',
  /**
   * Identified when the user modifies networks.
   */
  NetworksAdded = 'networks_added',
  /**
   * Identified when the user modifies networks that lack a ticker.
   */
  NetworksWithoutTicker = 'networks_without_ticker',
  /**
   * Identified when the "Autodetect NFTs" feature is toggled.
   */
  NftAutodetectionEnabled = 'nft_autodetection_enabled',
  /**
   * Identified when identities change.
   */
  NumberOfAccounts = 'number_of_accounts',
  /**
   * The number of unique NFT addresses.
   */
  NumberOfNftCollections = 'number_of_nft_collections',
  /**
   * Identified when the number of NFTs owned by the user changes.
   */
  NumberOfNfts = 'number_of_nfts',
  /**
   * Identified when the number of tokens change.
   */
  NumberOfTokens = 'number_of_tokens',
  /**
   * Identified when the user has HD Entropies.
   */
  NumberOfHDEntropies = 'number_of_hd_entropies',
  /**
   * Identified when the OpenSea API is enabled.
   */
  OpenSeaApiEnabled = 'opensea_api_enabled',
  /**
   * Identified when the user's theme changes.
   */
  Theme = 'theme',
  /**
   * Identified when the 3Box feature is toggled.
   *
   * @deprecated
   */
  ThreeBoxEnabled = 'three_box_enabled',
  /**
   * Identified when the token detection feature is toggled.
   */
  TokenDetectionEnabled = 'token_detection_enabled',
  /**
   * Identified when show native token as main balance is toggled.
   */
  ShowNativeTokenAsMainBalance = 'show_native_token_as_main_balance',
  /**
   * Identified when the security provider feature is enabled.
   */
  SecurityProviders = 'security_providers',
  PetnameAddressCount = 'petname_addresses_count',
  /**
   * Identified when the user selects a currency from settings
   */
  CurrentCurrency = 'current_currency',
  /**
   * Identified when the user changes token sort order on asset-list
   */
  TokenSortPreference = 'token_sort_preference',
  /**
   * Identifies if the Privacy Mode is enabled
   */
  PrivacyModeEnabled = 'privacy_mode_toggle',
  /**
   * Identified when the user prefers to see all tokens or current network tokens in wallet list
   */
  NetworkFilterPreference = 'selected_network_filter',
  /**
   * Identified when the user signs in
   */
  CanonicalProfileId = 'canonical_profile_id',
  /**
   * Identifies the account type derived from the user's onboarding flow.
   */
  AccountType = 'account_type',
  /**
   * Identified when the user adds or removes configured chains (evm or non-evm)
   */
  ChainIdList = 'chain_id_list',
  /**
   * The platform (browser) where the extension is running.
   */
  Platform = 'platform',
  /**
   * The installation type of the extension.
   */
  InstallType = 'install_type',
  /**
   * Whether the device is mobile or desktop.
   */
  DeviceType = 'device_type',
  /**
   * The operating system (normalized).
   */
  Os = 'os',
  /**
   * Total BIP44 account groups across all keyring types — what users perceive
   * as "accounts" in the Account Management UI.
   */
  NumberOfAccountGroups = 'number_of_account_groups',
  /**
   * Number of accounts added via raw private key (Simple Key Pair keyring).
   */
  NumberOfImportedAccounts = 'number_of_imported_accounts',
  /**
   * Number of account groups from Ledger hardware wallet.
   */
  NumberOfLedgerAccounts = 'number_of_ledger_accounts',
  /**
   * Number of account groups from Trezor hardware wallet.
   */
  NumberOfTrezorAccounts = 'number_of_trezor_accounts',
  /**
   * Number of account groups from Lattice (GridPlus) hardware wallet.
   */
  NumberOfLatticeAccounts = 'number_of_lattice_accounts',
  /**
   * Number of account groups from QR-based hardware wallets (OneKey, Keystone,
   * AirGap Vault, CoolWallet, DCent, Ngrave, imToken, Keycard Shell).
   */
  NumberOfQrHardwareAccounts = 'number_of_qr_hardware_accounts',
  /**
   * Total number of hardware wallet accounts across all hardware wallet types
   * (Ledger, Trezor, Lattice, QR-based). Combined with number_of_hd_entropies
   * and number_of_imported_accounts, gives the total number of wallets.
   */
  NumberOfHardwareWallets = 'number_of_hardware_wallets',
}

/**
 * Mixpanel converts the zero address value to a truly anonymous event, which
 * speeds up reporting
 */
export const METAMETRICS_ANONYMOUS_ID = '0x0000000000000000';

/**
 * Used to identify events that are triggered by the background process.
 */
export const METAMETRICS_BACKGROUND_PAGE_OBJECT: MetaMetricsPageObject = {
  path: '/background-process',
  title: 'Background Process',
  url: '/background-process',
};

export const REJECT_NOTIFICATION_CLOSE = 'Cancel Via Notification Close';

export const REJECT_NOTIFICATION_CLOSE_SIG =
  'Cancel Sig Request Via Notification Close';

/**
 * The name of the event. Event definitions with corresponding properties can be found in the following document:
 *
 * @see {@link https://www.notion.so/f2997ab32326441793ff790ba5c60a6a?v=267d984721cd4a26be610b5caa3e25b7&pvs=4}
 */
export enum MetaMetricsEventName {
  AccountAdded = 'Account Added',
  AccountAddSelected = 'Account Add Selected',
  AccountAddFailed = 'Account Add Failed',
  AccountImportFailed = 'Account Import Failed',
  AccountDetailsOpened = 'Account Details Opened',
  AccountPasswordCreated = 'Account Password Created',
  AccountPinned = 'Account Pinned',
  AccountHidden = 'Account Hidden',
  ManageAccountsViewed = 'Manage Accounts Viewed',
  AccountReset = 'Account Reset',
  AccountRenamed = 'Account Renamed',
  AccountsSyncAdded = 'Accounts Sync Added',
  AccountsSyncNameUpdated = 'Accounts Sync Name Updated',
  AccountsSyncErroneousSituation = 'Accounts Sync Erroneous Situation',
  ProfileActivityUpdated = 'Profile Activity Updated',
  ActivityDetailsOpened = 'Activity Details Opened',
  ActivityDetailsClosed = 'Activity Details Closed',
  AnalyticsPreferenceSelected = 'Analytics Preference Selected',
  ExperimentViewed = 'Experiment Viewed',
  AppInstalled = 'App Installed',
  AppOpened = 'App Opened',
  AppUnlocked = 'App Unlocked',
  AppUnlockedFailed = 'App Unlocked Failed',
  AppLocked = 'App Locked',
  AppWindowExpanded = 'App Window Expanded',
  BannerDisplay = 'Banner Display',
  BannerDismissed = 'Banner Dismissed',
  BannerCloseAll = 'Banner Close All',
  BannerSelect = 'Banner Select',
  BridgeLinkClicked = 'Bridge Link Clicked',
  SwapLinkClicked = 'Swap Link Clicked',
  CurrentCurrency = 'Selected Currency Changed',
  DappViewed = 'Dapp Viewed',
  DecryptionApproved = 'Decryption Approved',
  DecryptionRejected = 'Decryption Rejected',
  DecryptionRequested = 'Decryption Requested',
  DeepLinkUsed = 'Deep Link Used',
  DisablingNotifications = 'Notifications Disabled',
  EmptyBuyBannerDisplayed = 'Empty Buy Banner Displayed',
  EmptyBuyBannerClosed = 'Empty Buy Banner Closed',
  EmptyBuyBannerClicked = 'Empty Buy Banner Clicked',
  EmptyReceiveBannerDisplayed = 'Empty Receive Banner Displayed',
  EmptyReceiveBannerClicked = 'Empty Receive Banner Clicked',
  EmptyNftsBannerClicked = 'Empty NFTs Banner Clicked',
  EnabledDisabledOpenSea = 'Enabled/Disable OpenSea',
  EncryptionPublicKeyApproved = 'Encryption Approved',
  EncryptionPublicKeyRejected = 'Encryption Rejected',
  EncryptionPublicKeyRequested = 'Encryption Requested',
  ExternalLinkClicked = 'External Link Clicked',
  ForceUpgradeUpdateNeededPromptViewed = 'Force Upgrade Update Needed Prompt Viewed',
  ForceUpgradeSkipped = 'Force Upgrade Skipped',
  ForceUpgradeClickedUpdateToLatestVersion = 'Force Upgrade Clicked Update to Latest Version',
  HyperliquidDepositPromptViewed = 'Hyperliquid Deposit Prompt Viewed',
  HyperliquidDepositPromptInteracted = 'Hyperliquid Deposit Prompt Interacted',
  CreateSecretRecoveryPhraseClicked = 'Create Secret Recovery Phrase Clicked',
  CreateSecretRecoveryPhraseCompleted = 'Create Secret Recovery Phrase Completed',
  CreateSecretRecoveryPhraseFailed = 'Create Secret Recovery Phrase Failed',
  ImportSecretRecoveryPhrase = 'Import Secret Recovery Phrase',
  KeyExportSelected = 'Key Export Selected',
  KeyExportRequested = 'Key Export Requested',
  KeyExportFailed = 'Key Export Failed',
  KeyExportCanceled = 'Key Export Canceled',
  KeyExportRevealed = 'Key Material Revealed',
  KeyExportCopied = 'Key Material Copied',
  KeyTokenDetectionSelected = 'Key Token Detection Selected',
  KeyGlobalSecurityToggleSelected = 'Key Global Security/Privacy Settings',
  KeyBalanceTokenPriceChecker = 'Key Show Balance and Token Price Checker Settings',
  KeyGasFeeEstimationBuySwapTokens = 'Key Show Gas Fee Estimation, Buy Crypto and Swap Tokens',
  MarkAllNotificationsRead = 'InApp Notifications Marked All as Read',
  MetricsOptIn = 'Metrics Opt In',
  MetricsOptOut = 'Metrics Opt Out',
  MetricsDataDeletionRequest = 'Delete MetaMetrics Data Request Submitted',
  MfaCodeResent = 'MFA Code Resent',
  MfaErrorCtaClicked = 'MFA Error CTA Clicked',
  MfaErrorViewed = 'MFA Error Viewed',
  MfaFlowStatusUpdated = 'MFA Flow Status Updated',
  MfaMethodSelected = 'MFA Method Selected',
  MfaStepViewed = 'MFA Step Viewed',
  MoneyButtonClicked = 'Money Button Clicked',
  MoneyOnboardingEvent = 'Money Onboarding Event',
  MoneySurfaceClicked = 'Money Surface Clicked',
  MoneySurfaceViewed = 'Money Surface Viewed',
  MoneyTooltipClicked = 'Money Tooltip Clicked',
  MusdClaimBonusButtonClicked = 'MUSD Claim Bonus Button Clicked',
  MusdClaimBonusCtaDisplayed = 'mUSD Claim Bonus CTA Displayed',
  MusdClaimBonusStatusUpdated = 'MUSD Claim Bonus Status Updated',
  MusdConversionCompleted = 'MUSD Conversion Completed',
  MusdConversionCtaClicked = 'MUSD Conversion CTA Clicked',
  MusdConversionFailed = 'MUSD Conversion Failed',
  MusdConversionQuoteError = 'MUSD Conversion Quote Error',
  MusdConversionQuoteReceived = 'MUSD Conversion Quote Received',
  MusdConversionQuoteRequested = 'MUSD Conversion Quote Requested',
  MusdConversionStarted = 'MUSD Conversion Started',
  MusdConversionStatusUpdated = 'MUSD Conversion Status Updated',
  MusdFullscreenAnnouncementButtonClicked = 'MUSD Fullscreen Announcement Button Clicked',
  MusdBonusTermsOfUsePressed = 'MUSD Bonus Terms of Use Pressed',
  MusdFullscreenAnnouncementDisplayed = 'MUSD Fullscreen Announcement Displayed',
  NavAccountMenuOpened = 'Account Menu Opened',
  NavConnectedSitesOpened = 'Connected Sites Opened',
  NavMainMenuOpened = 'Main Menu Opened',
  NavPermissionsOpened = 'Permissions Opened',
  NetworkConnectionBannerShown = 'Network Connection Banner Shown',
  NetworkConnectionBannerUpdateRpcClicked = 'Network Connection Banner Update RPC Clicked',
  NetworkConnectionBannerSwitchToMetaMaskDefaultRpcClicked = 'Network Connection Banner Switch To MetaMask Default RPC Clicked',
  NetworkConnectionBannerRpcUpdated = 'Network Connection Banner RPC Updated',
  UpdatePermissionedNetworks = 'Update Permissioned Networks',
  UpdatePermissionedAccounts = 'Update Permissioned Accounts',
  StorageErrorToastViewed = 'Storage Error Toast Viewed',
  StorageErrorToastDismissed = 'Storage Error Toast Dismissed',
  StorageErrorToastBackupSrpButtonPressed = 'Storage Error Toast Backup SRP Button Pressed',
  NetworkUsageNoticeToastViewed = 'Network Usage Notice Toast Viewed',
  NetworkUsageNoticeToastInteracted = 'Network Usage Notice Toast Interacted',
  DataPersistenceWriteRetryRecovered = 'Data Persistence Write Retry Recovered',
  StateMigrationSucceeded = 'State Migration Succeeded',
  StateMigrationFailed = 'State Migration Failed',
  VaultCorruptionDetected = 'Vault Corruption Detected',
  VaultCorruptionRestoreWalletScreenViewed = 'Vault Corruption Restore Wallet Screen Viewed',
  VaultCorruptionRestoreWalletButtonPressed = 'Vault Corruption Restore Wallet Button Pressed',
  CriticalErrorScreenViewed = 'Critical Error Screen Viewed',
  CriticalErrorRestoreWalletButtonPressed = 'Critical Error Restore Wallet Button Pressed',
  ViewPermissionedAccounts = 'View Permissioned Accounts',
  NavNetworkMenuOpened = 'Network Menu Opened',
  NavSettingsOpened = 'Settings Opened',
  NavAccountSwitched = 'Account Switched',
  NavNetworkSwitched = 'Network Switched',
  NavBuyButtonClicked = 'Buy Button Clicked',
  NavSendButtonClicked = 'Send Button Clicked',
  NavSwapButtonClicked = 'Swap Button Clicked',
  NavReceiveButtonClicked = 'Receive Button Clicked',
  NavBatchSellButtonClicked = 'Batch Sell Button Clicked',
  NftAdded = 'NFT Added',
  NftDetected = 'NFT Detected',
  NoticeUpdateDisplayed = 'Notice Update Displayed',
  OnboardingWalletSecurityStarted = 'SRP Backup Selected',
  OnboardingWalletSecuritySkipInitiated = 'SRP Skip Backup Selected',
  OnboardingWalletSecuritySkipConfirmed = 'SRP Backup Skipped',
  OnboardingWalletSecuritySkipCanceled = 'SRP Skip Backup Canceled',
  OnboardingWalletSecurityPhraseRevealed = 'SRP Revealed',
  OnboardingWalletSecurityPhraseWrittenDown = 'SRP Backup Confirm Display',
  OnboardingWalletSecurityPhraseConfirmed = 'SRP Backup Confirmed',
  OnboardingWalletVideoPlay = 'SRP Intro Video Played',
  OnboardingCompleted = 'Onboarding Completed',
  OnrampProviderSelected = 'On-ramp Provider Selected',
  RampsScreenViewed = 'Ramps Screen Viewed',
  RampsTokenSelected = 'Ramps Token Selected',
  RampsProviderSelected = 'Ramps Provider Selected',
  RampsCheckoutOpened = 'Ramps Checkout Opened',
  RampsCheckoutCallbackDetected = 'Ramps Checkout Callback Detected',
  RampsCheckoutClosed = 'Ramps Checkout Closed',
  RampsTransactionCompleted = 'Ramps Transaction Completed',
  RampsTransactionConfirmed = 'Ramps Transaction Confirmed',
  RampsTransactionFailed = 'Ramps Transaction Failed',
  PasswordChanged = 'Password Changed',
  PasswordChangeWithPasskey = 'Password Change With Passkey',
  ForgotPasswordClicked = 'Forgot Password Clicked',
  ReferralViewed = 'Referral Viewed',
  ReferralConfirmButtonClicked = 'Referral Confirm Button Clicked',
  ResetWallet = 'Reset Wallet',
  PermissionsApproved = 'Permissions Approved',
  PermissionsRejected = 'Permissions Rejected',
  PermissionsRequested = 'Permissions Requested',
  PetnameCreated = 'Petname Created',
  PetnameDeleted = 'Petname Deleted',
  PetnameDisplayed = 'Petname Displayed',
  PetnameModalOpened = 'Petname Modal Opened',
  PetnameUpdated = 'Petname Updated',
  PhishingPageDisplayed = 'Phishing Page Displayed',
  ProceedAnywayClicked = 'Proceed Anyway Clicked',
  PortfolioLinkClicked = 'Portfolio Link Clicked',
  EmptyDeFiTabButtonClicked = 'Empty DeFi Tab Button Clicked',
  ProviderMethodCalled = 'Provider Method Called',
  PublicAddressCopied = 'Public Address Copied',
  QuoteError = 'Quote Error',
  RpcServiceDegraded = 'RPC Service Degraded',
  RpcServiceUnavailable = 'RPC Service Unavailable',
  SecretRecoveryPhrasePickerClicked = 'Secret Recovery Phrase Picker Clicked',
  SeedlessOnboardingMigrationCompleted = 'Seedless Onboarding Migration Completed',
  SeedlessOnboardingMigrationFailed = 'Seedless Onboarding Migration Failed',
  BasicFunctionalityMigrated = 'Basic Functionality Migrated',
  SettingsUpdated = 'Settings Updated',
  SendStarted = 'Send Started',
  SignatureApproved = 'Signature Approved',
  SignatureFailed = 'Signature Failed',
  SignatureRejected = 'Signature Rejected',
  SignatureRequested = 'Signature Requested',
  SignatureApprovedAnon = 'Signature Approved Anon',
  SignatureRejectedAnon = 'Signature Rejected Anon',
  SignatureRequestedAnon = 'Signature Requested Anon',
  SimulationFails = 'Simulation Fails',
  SimulationIncompleteAssetDisplayed = 'Incomplete Asset Displayed',
  ScamQuestionnaireCompleted = 'Scam Questionnaire Completed',
  ScamQuestionnaireSupportContacted = 'Scam Questionnaire Support Contacted',
  ScamQuestionnaireViewed = 'Scam Questionnaire Viewed',
  SecurityPageCtaClicked = 'security_page_cta_clicked',
  SecurityPageDismissed = 'security_page_dismissed',
  SecurityPageViewed = 'security_page_viewed',
  SecurityTrustBottomSheetActionTaken = 'Security Trust BottomSheet Action Taken',
  SecurityTrustBottomSheetOpened = 'Security Trust BottomSheet Opened',
  SrpRevealStarted = 'Reveal SRP Initiated',
  SrpRevealClicked = 'Clicked Reveal Secret Recovery',
  SrpRevealViewed = 'Views Reveal Secret Recovery',
  SrpRevealBackButtonClicked = 'Clicked Back on Reveal SRP Password Page',
  SrpRevealCancelled = 'Reveal SRP Cancelled',
  SrpRevealCancelButtonClicked = 'Clicks Cancel on Reveal Secret Recovery Phrase Page',
  SrpRevealCloseClicked = 'Clicks CLOSE with SRP',
  SrpRevealNextClicked = 'Clicks Next on Reveal Secret Recovery Phrase',
  SrpHoldToRevealClickStarted = 'Reveal SRP Click Started',
  SrpHoldToRevealCloseClicked = 'Closes Hold To Reveal SRP',
  SrpHoldToRevealCompleted = 'Reveal SRP Completed',
  SrpRevealMaliciousSiteDetected = 'Reveal SRP Malicious Site Detected',
  SrpViewsSrpQR = 'Views SRP QR Code',
  SrpViewSrpText = 'Views SRP',
  SrpCopiedToClipboard = 'Copies SRP to clipboard',
  SrpToConfirmBackup = 'SRP Backup Confirm Displayed',
  SrpDefinitionClicked = 'SRP Definition Clicked',
  StakingEntryPointClicked = 'Stake Button Clicked',
  SurveyToast = 'Survey Toast',
  SupportLinkClicked = 'Support Link Clicked',
  TermsOfUseShown = 'Terms of Use Shown',
  TermsOfUseAccepted = 'Terms of Use Accepted',
  ThemeChanged = 'Theme Changed',
  TokenImportButtonClicked = 'Import Token Button Clicked',
  ImportCustomTokenViewed = 'Import Custom Token Viewed',
  ImportCustomTokenInteracted = 'Import Custom Token Interacted',
  TokenScreenViewed = 'Token Screen Viewed',
  TokenAdded = 'Token Added',
  LowValueAssetsToggled = 'Low Value Assets Toggled',
  TokenSortPreference = 'Token Sort Preference Updated',
  EmptyNFTTabButtonClicked = 'Empty NFT Tab Button Clicked',
  TokenDetected = 'Token Detected',
  AssetsFirstInitFetchCompleted = 'Assets First Init Fetch Completed',
  TokenHidden = 'Token Hidden',
  TokenImportCanceled = 'Token Import Canceled',
  TokenImportClicked = 'Token Import Clicked',
  ToastDisplayed = 'Toast Displayed',
  WalletSetupStarted = 'Wallet Setup Started',
  WalletImportStarted = 'Wallet Import Started',
  WalletImportAttempted = 'Wallet Import Attempted',
  WalletImported = 'Wallet Imported',
  WalletCreationAttempted = 'Wallet Creation Attempted',
  WalletCreated = 'Wallet Created',
  WalletSetupFailure = 'Wallet Setup Failure',
  WalletSetupCompleted = 'Wallet Setup Completed',
  SocialLoginCompleted = 'Social Login Completed',
  SocialLoginFailed = 'Social Login Failed',
  AccountAlreadyExistsPageViewed = 'Account Already Exists Page Viewed',
  AccountNotFoundPageViewed = 'Account Not Found Page Viewed',
  RehydrationPasswordAttempted = 'Rehydration Password Attempted',
  RehydrationCompleted = 'Rehydration Completed',
  RehydrationPasswordFailed = 'Rehydration Password Failed',
  UseDifferentLoginMethodClicked = 'Use Different Login Method Clicked',
  PasswordOutdatedModalViewed = 'Password Outdated Modal Viewed',
  PasskeyOnboardingSetup = 'Passkey Onboarding Setup',
  PasskeyTroubleshoot = 'Passkey Troubleshoot',
  PasskeyTurnOff = 'Passkey Turn Off',
  PasskeySetup = 'Passkey Setup',
  PasskeyUnlockInteracted = 'Passkey Unlock Interacted',
  WatchEthereumAccountsToggled = 'Watch Ethereum Accounts Toggled',
  AccountDetailMenuOpened = 'Account Details Menu Opened',
  BlockExplorerLinkClicked = 'Block Explorer Clicked',
  AccountRemoved = 'Account Removed',
  AccountRemoveFailed = 'Account Remove Failed',
  TestNetworksDisplayed = 'Test Networks Displayed',
  AddNetworkButtonClick = 'Add Network Button Clicked',
  ChainlistAddClicked = 'Chainlist Add Clicked',
  ChainlistNetworkSelected = 'Chainlist Network Selected',
  ChainlistRpcSelected = 'Chainlist RPC Selected',
  CustomNetworkFormViewed = 'Custom Network Form Viewed',
  CustomNetworkAdded = 'Custom Network Added',
  NetworkManagementInteracted = 'Network Management Interacted',
  NetworkRequested = 'Network Requested',
  NetworkRequestRejected = 'Network Request Rejected',
  NetworkAdded = 'Network Added',
  NetworkEdited = 'Network Edited',
  NetworkRemoved = 'Network Removed',
  RpcAdded = 'RPC Added',
  RpcSwitched = 'RPC Switched',
  RpcRemoved = 'RPC Removed',
  TokenDetailsOpened = 'Token Details Opened',
  WebWidgetViewed = 'Web Widget Viewed',
  TokenDetailsCtaClicked = 'Token Details CTA Clicked',
  ExploreSearchInteracted = 'Explore Search Interacted',
  ChartInteracted = 'Chart Interacted',
  ChartEmptyDisplayed = 'Chart Empty Displayed',
  TokenDetailsSecuritySectionClicked = 'token_details_security_section_clicked',
  TokenDetailsSecuritySectionViewed = 'token_details_security_section_viewed',
  NftScreenViewed = 'NFT Screen Viewed',
  NftDetailsOpened = 'NFT Details Opened',
  DeFiScreenViewed = 'DeFi Screen Viewed',
  DeFiDetailsOpened = 'DeFi Details Opened',
  ActivityScreenViewed = 'Activity Screen Viewed',
  PerpsScreenViewed = 'Perp Screen Viewed',
  PerpsUiInteraction = 'Perp UI Interaction',
  PerpsTradeTransaction = 'Perp Trade Transaction',
  PerpsPositionCloseTransaction = 'Perp Position Close Transaction',
  PerpsOrderCancelTransaction = 'Perp Order Cancel Transaction',
  PerpsWithdrawalTransaction = 'Perp Withdrawal Transaction',
  PerpsRiskManagement = 'Perp Risk Management',
  PerpsError = 'Perp Error',
  // Order funnel events. Mirror the controller's PerpsAnalyticsEvent
  // string values exactly so client- and controller-emitted names match.
  PerpsTransactionConsidered = 'Perp Transaction Considered',
  PerpsTradeQuoteReceived = 'Perp Trade Quote Received',
  // Market search funnel events, same mirroring rule as the order funnel above.
  PerpsSearchQuery = 'Perp Search Query',
  PerpsSearchResultTapped = 'Perp Search Result Tapped',
  PerpsSearchAbandoned = 'Perp Search Abandoned',
  MarketInsightsCardScrolledToView = 'Market Insights Card Scrolled to View',
  MarketInsightsOpened = 'Market Insights Opened',
  MarketInsightsViewed = 'Market Insights Viewed',
  MarketInsightsInteraction = 'Market Insights Interaction',
  MarketInsightsClosed = 'Market Insights Closed',
  WhatsNewViewed = `What's New Viewed`,
  WhatsNewClicked = `What's New Link Clicked`,
  PrepareSwapPageLoaded = 'Prepare Swap Page Loaded',
  QuotesRequested = 'Quotes Requested',
  QuotesReceived = 'Quotes Received',
  BestQuoteReviewed = 'Best Quote Reviewed',
  AllAvailableQuotesOpened = 'All Available Quotes Opened',
  SwapStarted = 'Swap Started',
  TransactionAdded = 'Transaction Added',
  TransactionSubmitted = 'Transaction Submitted',
  TransactionApproved = 'Transaction Approved',
  SwapCompleted = 'Swap Completed',
  TransactionFinalized = 'Transaction Finalized',
  ConfirmationQueued = 'Confirmation Queued',
  ExitedSwaps = 'Exited Swaps',
  MakeAnotherSwap = 'Make Another Swap',
  SwapError = 'Swap Error',
  SwapFailed = 'Swap Failed',
  SnapInstallStarted = 'Snap Install Started',
  SnapInstallFailed = 'Snap Install Failed',
  SnapInstallRejected = 'Snap Install Rejected',
  SnapInstalled = 'Snap Installed',
  SnapUninstalled = 'Snap Uninstalled',
  SnapUpdateStarted = 'Snap Update Started',
  SnapUpdateRejected = 'Snap Update Rejected',
  SnapUpdateFailed = 'Snap Update Failed',
  SnapUpdated = 'Snap Updated',
  SnapExportUsed = 'Snap Export Used',
  InsightSnapViewed = 'Insight Snap Viewed',
  AddSnapAccountEnabled = 'Add Snap Account Enabled',
  AddSnapAccountViewed = 'Add Snap Account Viewed',
  AddSnapAccountConfirmed = 'Add Snap Account Confirmed',
  AddSnapAccountCanceled = 'Add Snap Account Canceled',
  AddSnapAccountSuccessViewed = 'Add Snap Account Success Viewed',
  AddSnapAccountSuccessClicked = 'Add Snap Account Success Clicked',
  RemoveSnapAccountViewed = 'Remove Snap Account Viewed',
  RemoveSnapAccountConfirmed = 'Remove Snap Account Confirmed',
  RemoveSnapAccountCanceled = 'Remove Snap Account Canceled',
  RemoveSnapAccountSuccessViewed = 'Remove Snap Account Success Viewed',
  RemoveSnapAccountSuccessClicked = 'Remove Snap Account Success Clicked',
  SnapAccountTransactionLoadingViewed = 'Snap Account Transaction Loading Viewed',
  SnapAccountTransactionFinalizeViewed = 'Snap Account Transaction Finalize Viewed',
  SnapAccountTransactionFinalizeRedirectGoToSiteClicked = 'Snap Account Transaction Finalize Redirect "Go To Site" Clicked',
  SnapAccountTransactionFinalizeRedirectSnapUrlClicked = 'Snap Account Transaction Finalize Redirect "Snap URL" Clicked',
  SnapAccountTransactionFinalizeClosed = 'Snap Account Transaction Finalize Closed',
  TurnOnMetaMetrics = 'MetaMetrics Turned On',
  TurnOffMetaMetrics = 'MetaMetrics Turned Off',
  // Notifications
  NotificationClicked = 'InApp Notification Clicked',
  NotificationDetailItemClicked = 'InApp Notification Detail Item Clicked',
  NotificationsMenuOpened = 'InApp Notifications Menu Opened',
  NotificationsSettingsUpdated = 'Notifications Settings Updated',
  PushNotificationClicked = 'Push Notification Clicked',
  // Send
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  sendFlowExited = 'Send Flow Exited',
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  sendSwapQuoteError = 'Send Swap Quote Error',
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  sendSwapQuoteRequested = 'Send Swap Quote Requested',
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  sendSwapQuoteReceived = 'Send Swap Quote Received',
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  sendTokenModalOpened = 'Send Token Modal Opened',
  // Redesigned Send
  SendAmountSelected = 'Send Amount Selected',
  SendAssetSelected = 'Send Asset Selected',
  SendRecipientSelected = 'Send Recipient Selected',
  SendFailed = 'Send Failed',
  Wallet5792Called = 'EIP-5792 API Called',
  WalletPayRequested = 'Wallet Pay Requested',
  WalletPayCompleted = 'Wallet Pay Completed',
  // Delete Wallet Modal
  WalletRestored = 'Wallet Restored',
  // Extension Port Stream
  PortStreamChunked = 'Port Stream Chunked',
  // Hardware Wallets
  AddHardwareWalletClicked = 'Add Hardware Wallet Clicked',
  HardwareWalletButtonClicked = 'Hardware Wallet Button Clicked',
  ConnectHardwareWalletClicked = 'Connect Hardware Wallet Clicked',
  ConnectHardwareWalletDeviceFound = 'Connect Hardware Wallet Device Found',
  ConnectHardwareWalletContinueButtonClicked = 'Connect Hardware Wallet Continue Button Clicked',
  ConnectHardwareWalletAccountSelectorViewed = 'Connect Hardware Wallet Account Selector Viewed',
  HardwareWalletAccountConnected = 'Hardware Wallet Account Connected',
  HardwareWalletForgotten = 'Hardware Wallet Forgotten',
  HardwareWalletMarketingButtonClicked = 'Hardware Wallet Marketing Button Clicked',
  HardwareWalletConnectionFailed = 'Hardware Wallet Connection Failed',
  HardwareWalletRecoveryModalViewed = 'Hardware Wallet Recovery Modal Viewed',
  HardwareWalletRecoverySuccessModalViewed = 'Hardware Wallet Recovery Success Modal Viewed',
  HardwareWalletRecoveryCtaClicked = 'Hardware Wallet Recovery CTA Clicked',
  HardwareWalletRecoveryRepairCtaClicked = 'Hardware Wallet Recovery Repair CTA Clicked',
  QrHardwareScanFailed = 'QR Hardware Scan Failed',
  ViewportSwitched = 'Viewport Switched',
  // Rewards
  RewardsOptInStarted = 'REWARDS_OPT_IN_STARTED',
  RewardsOptInFailed = 'REWARDS_OPT_IN_FAILED',
  RewardsOptInCompleted = 'REWARDS_OPT_IN_COMPLETED',
  RewardsAccountLinkingStarted = 'REWARDS_ACCOUNT_LINKING_STARTED',
  RewardsAccountLinkingCompleted = 'REWARDS_ACCOUNT_LINKING_COMPLETED',
  RewardsAccountLinkingFailed = 'REWARDS_ACCOUNT_LINKING_FAILED',
  RewardsMoneyReferralOfferInteracted = 'Rewards Money Referral Offer Interacted',
  // Shield
  ShieldEntryModal = 'Shield Entry Modal',
  ShieldSubscriptionRequest = 'Shield Subscription Request',
  ShieldMembershipRestartRequest = 'Shield Membership Restart',
  ShieldMembershipCancelled = 'Shield Membership Canceled',
  ShieldPaymentMethodChange = 'Shield Payment Method Changed',
  ShieldPaymentMethodRetried = 'Shield Payment Method Retried',
  ShieldPaymentMethodUpdated = 'Shield Payment Method Updated',
  ShieldBillingHistoryOpened = 'Shield Billing History Opened',
  ShieldMembershipErrorStateClicked = 'Shield Membership Error State Clicked',
  ShieldCtaClicked = 'Shield CTA Clicked',
  ShieldClaimSubmission = 'Shield Claim Submission',
  ShieldSubscriptionCryptoConfirmation = 'Shield Subscription Crypto Confirmation',
  ShieldPrioritySupportClicked = 'Shield Priority Support Clicked',
  ShieldEligibilityCohortAssigned = 'Shield Eligibility Cohort Assigned',
  ShieldEligibilityCohortTimeout = 'Shield Eligibility Cohort Timeout',
  ShieldSubscriptionUnexpectedErrorEvent = 'Shield Subscription Unexpected Error',
  ShieldOptInRewards = 'Shield Opt In Rewards',
  // Contacts (address book)
  ContactsPageViewed = 'Contacts Page Viewed',
  ContactDetailsViewed = 'Contact Details Viewed',
  AddContactClicked = 'Add Contact Clicked',
  ContactAddQrScannerClicked = 'Contact Add QR Scanner Clicked',
  ContactAdded = 'Contact Added',
  EditContactClicked = 'Edit Contact Clicked',
  ContactUpdated = 'Contact Updated',
  DeleteContactClicked = 'Delete Contact Clicked',
  ContactDeleted = 'Contact Deleted',
}

/**
 * Segment `location` for hardware wallet recovery.
 * String values must match `segment-schema/libraries/properties/metamask-hardware-wallet-recovery-globals.yaml` (`location` enum).
 */
export enum MetaMetricsHardwareWalletRecoveryLocation {
  Connection = 'Connection',
  Transaction = 'Transaction',
  Message = 'Message',
  Swaps = 'Swaps',
  Send = 'Send',
}

/**
 * Segment `error_type` for hardware wallet recovery.
 * String values must match `metamask-hardware-wallet-recovery-globals` / `metamask-hardware-wallet-recovery-error-globals` enums in segment-schema.
 */
export enum MetaMetricsHardwareWalletRecoveryErrorType {
  DeviceLocked = 'Device Locked',
  DeviceDisconnected = 'Device Disconnected',
  EthereumAppNotOpened = 'Ethereum App Not Opened',
  BlindSigningNotEnabled = 'Blind Signing Not Enabled',
  CameraPermissionDenied = 'Camera Permission Denied',
  CameraPermissionPromptDismissed = 'Camera Permission Prompt Dismissed',
  GenericError = 'Generic Error',
}

/**
 * Segment `device_type` (manufacturer) for hardware wallet events.
 * String values must match `segment-schema/libraries/properties/metamask-hardware-wallet-globals.yaml` (`device_type` enum).
 */
export enum MetaMetricsHardwareWalletDeviceType {
  Ledger = 'Ledger',
  Trezor = 'Trezor',
  QrHardware = 'QR Hardware',
  Lattice = 'Lattice',
}

export enum MetaMetricsEventAccountType {
  Default = 'metamask',
  Hardware = 'hardware',
  Imported = 'imported',
  Snap = 'snap',
}

/**
 * Segment `source` for the `Manage Accounts Viewed` event — the entry point
 * that opened the account management view.
 * String values must match `segment-schema/libraries/events/metamask-account-mgmt/manage-accounts-viewed.yaml` (`source` enum).
 */
export enum MetaMetricsManageAccountsSource {
  AccountList = 'account_list',
  AccountMenu = 'account_menu',
  SideNav = 'side_nav',
}

export enum QueueType {
  NavigationHeader = 'navigation_header',
}

export enum MetaMetricsEventAccountImportType {
  // eslint-disable-next-line @typescript-eslint/no-shadow
  Json = 'json',
  PrivateKey = 'private_key',
  Srp = 'srp',
}

export enum MetaMetricsEventCategory {
  Accounts = 'Accounts',
  Analytics = 'Analytics',
  App = 'App',
  Auth = 'Auth',
  Background = 'Background',
  StateMigration = 'State Migration',
  Banner = 'Banner',
  // The TypeScript ESLint rule is incorrectly marking this line.
  /* eslint-disable-next-line @typescript-eslint/no-shadow */
  Error = 'Error',
  DeFi = 'DeFi',
  DeepLink = 'Deep Link',
  Footer = 'Footer',
  Home = 'Home',
  InpageProvider = 'inpage_provider',
  MultichainApi = 'multichain_api',
  Keys = 'Keys',
  Messages = 'Messages',
  Money = 'Money',
  MusdConversion = 'MUSD Conversion',
  Navigation = 'Navigation',
  Network = 'Network',
  Onboarding = 'Onboarding',
  NotificationInteraction = 'Notification Interaction',
  NotificationSettings = 'Notification Settings',
  Petnames = 'Petnames',
  // eslint-disable-next-line @typescript-eslint/no-shadow
  Permissions = 'Permissions',
  Perps = 'Perps',
  MarketInsights = 'Market Insights',
  Phishing = 'Phishing',
  Ramps = 'Ramps',
  Referrals = 'Referrals',
  BackupAndSync = 'Backup And Sync',
  PushNotifications = 'Notifications',
  Retention = 'Retention',
  Send = 'Send',
  Settings = 'Settings',
  Feedback = 'Feedback',
  Snaps = 'Snaps',
  Swaps = 'Swaps',
  Tokens = 'Tokens',
  Transactions = 'Transactions',
  Wallet = 'Wallet',
  Confirmations = 'Confirmations',
  Contacts = 'Contacts',
  CrossChainSwaps = 'Cross Chain Swaps',
  PortStream = 'Port Stream',
  Rewards = 'Rewards',
  Shield = 'Shield',
}

export enum MetaMetricsEventLinkType {
  AccountTracker = 'Account Tracker',
  BlockExplorer = 'Block Explorer',
  TokenTracker = 'Token Tracker',
  TransactionBlockExplorer = 'Transaction Block Explorer',
}

export enum MetaMetricsEventKeyType {
  Pkey = 'private_key',
  Srp = 'srp',
}

export enum MetaMetricsEventVerificationMethod {
  Password = 'password',
  Passkey = 'passkey',
}

export enum MetaMetricsEventErrorType {
  InsufficientGas = 'insufficient_gas',
  GasTimeout = 'gas_timeout',
}

export enum MetaMetricsNetworkEventSource {
  CustomNetworkForm = 'custom_network_form',
  PopularNetworkList = 'popular_network_list',
  Dapp = 'dapp',
  DeprecatedNetworkModal = 'deprecated_network_modal',
  NewAddNetworkFlow = 'new_add_network_flow',
  Bridge = 'bridge',
}

/**
 * Closed values for Network Management Interacted.interaction_type.
 * Dashboards must filter on this; the event name alone is not a step.
 */
export enum NetworkManagementInteractionType {
  NetworkFormOpened = 'network_form_opened',
  RpcFormOpened = 'rpc_form_opened',
  RpcSelectorOpened = 'rpc_selector_opened',
  NetworkRemovalRequested = 'network_removal_requested',
}

/**
 * Shared entry_point values. Chainlist Network Selected also uses
 * add_network_form and add_rpc_form.
 */
export enum NetworkManagementEntryPoint {
  NetworkPicker = 'network_picker',
  SettingsNetworks = 'settings_networks',
  DappRequest = 'dapp_request',
  PopularNetworkList = 'popular_network_list',
  EditNetworkModal = 'edit_network_modal',
  AddNetworkForm = 'add_network_form',
  AddRpcForm = 'add_rpc_form',
}

export enum NetworkManagementAction {
  Add = 'add',
  Edit = 'edit',
}

export enum NetworkManagementSource {
  Chainlist = 'chainlist',
  Manual = 'manual',
  Dapp = 'dapp',
  PopularList = 'popular_list',
}

export enum NetworkRemovalType {
  Deleted = 'deleted',
  Disabled = 'disabled',
}

export enum NetworkEditedField {
  Name = 'name',
  Rpc = 'rpc',
  ChainId = 'chain_id',
  NativeSymbol = 'symbol',
  Explorer = 'explorer',
}

export enum MetaMetricsSwapsEventSource {
  MainView = 'Main View',
  TokenView = 'Token View',
  ActivityTabEmptyState = 'Activity Tab Empty State',
  ActivityDetails = 'Activity Details',
  TransactionShield = 'Transaction Shield',
  TransactionDetails = 'Transaction Details',
  BottomNavBar = 'Bottom Nav Bar',
}

export enum MetaMetricsTokenEventSource {
  Custom = 'custom',
  Dapp = 'dapp',
  Detected = 'detected',
  List = 'list',
  ManageTokens = 'manage_tokens',
}

export enum MetaMetricsTransactionEventSource {
  Dapp = 'dapp',
  User = 'user',
}

export enum MetaMetricsRequestedThrough {
  EthereumProvider = 'ethereum_provider',
  MultichainApi = 'multichain_api',
}

/**
 * Where a token sort preference was chosen.
 */
export enum MetaMetricsTokenSortLocation {
  SortMenu = 'Sort Menu',
  TokenColumnHeader = 'Token Column Header',
}

/**
 * `token_sort_preference` values for Token Sort Preference Updated.
 */
export enum MetaMetricsTokenSortPreference {
  Title = 'title',
  TokenFiatAmount = 'tokenFiatAmount',
  Price = 'price',
  PercentChange = 'percentChange',
}

export enum MetaMetricsEventLocation {
  AlertFrictionModal = 'alert_friction_modal',
  Confirmation = 'confirmation',
  OriginThrottleModal = 'origin_throttle_modal',
  SignatureConfirmation = 'signature_confirmation',
  TokenDetails = 'token_details',
  TokenDetection = 'token_detection',
  TokenMenu = 'token_menu',
  Transaction = 'transaction',
}

/**
 * Segment `location` for the `Account Hidden` event — the surface the hide or
 * unhide was performed from.
 * String values must match `segment-schema/libraries/events/metamask-account-mgmt/account-hidden.yaml` (`location` enum).
 *
 * Kept separate from {@link MetaMetricsAccountRemovedLocation} because the two
 * events accept different sets of surfaces, so a shared enum would let an
 * invalid value through (e.g. `account_details` is not a valid hide location).
 */
export enum MetaMetricsAccountHiddenLocation {
  ManageAccounts = 'manage_accounts',
  AccountMenu = 'account_menu',
}

/**
 * Segment `location` for the `Account Removed` event — the surface the removal
 * was performed from.
 * String values must match `segment-schema/libraries/events/metamask-account-mgmt/account-removed.yaml` (`location` enum).
 */
export enum MetaMetricsAccountRemovedLocation {
  ManageAccounts = 'manage_accounts',
  AccountDetails = 'account_details',
}

export enum MetaMetricsEventUiCustomization {
  FlaggedAsMalicious = 'flagged_as_malicious',
  FlaggedAsSafetyUnknown = 'flagged_as_safety_unknown',
  FlaggedAsWarning = 'flagged_as_warning',
  GasEstimationFailed = 'gas_estimation_failed',
  Order = 'order',
  SecurityAlertError = 'security_alert_error',
  Siwe = 'sign_in_with_ethereum',
  Permit = 'permit',
}

/**
 * Values that can used in the "properties" tracking object as keys, e.g. `{
 * location: 'Home' }`.
 */
export enum MetaMetricsContextProp {
  PageTitle = 'location',
}

/**
 * The status on which to filter the returned regulations.
 * Mentioned here: https://docs.segmentapis.com/tag/Deletion-and-Suppression#operation/listRegulationsFromSource
 */
export enum DeleteRegulationStatus {
  Failed = 'FAILED',
  Finished = 'FINISHED',
  Initialized = 'INITIALIZED',
  Invalid = 'INVALID',
  NotSupported = 'NOT_SUPPORTED',
  PartialSuccess = 'PARTIAL_SUCCESS',
  Running = 'RUNNING',
  Unknown = 'UNKNOWN',
}

export const DATA_DELETION_REQUESTED_STATUSES: DeleteRegulationStatus[] = [
  DeleteRegulationStatus.Initialized,
  DeleteRegulationStatus.Running,
  DeleteRegulationStatus.Finished,
];

export enum MetaMetricsEventTransactionEstimateType {
  DappProposed = 'dapp_proposed',
  DefaultEstimate = 'default_estimate',
}

export enum ScreenViewedEntryPoint {
  SubtabClick = 'subtab_click',
  BottomNavClick = 'bottom_nav_click',
}
