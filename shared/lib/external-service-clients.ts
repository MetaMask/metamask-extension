// Every file in `app/scripts`, `shared` and `ui` that requests a host other
// than the user's RPC, keyed by path; `external-service-clients.test.ts` fails
// on a missing one.

export type ExternalServiceClientKind =
  | 'fetch'
  | 'fetchWithCache'
  | 'getFetchWithTimeout'
  | 'injectedFetch'
  | 'polling'
  | 'controller';

type ClientBase = {
  readonly kind: ExternalServiceClientKind;
};

/** `entry` is the function, or callback wrapper, that takes the token. */
function requiresToken<
  const Kind extends ClientBase['kind'],
  const Entry extends string,
>(kind: Kind, entry: Entry) {
  return { state: 'migrated', kind, entry } as const;
}

/** Needs the token and does not take it yet. */
function notYetMigrated<
  const Kind extends ClientBase['kind'],
  const Reason extends string,
>(kind: Kind, reason: Reason) {
  return { state: 'not-yet-migrated', kind, reason } as const;
}

/** May run while Basic Functionality is off, for the reason given. */
function exempt<
  const Kind extends ClientBase['kind'],
  const Reason extends string,
>(kind: Kind, reason: Reason) {
  return { state: 'exempt', kind, reason } as const;
}

export type ExternalServiceClientEntry =
  | ReturnType<typeof requiresToken>
  | ReturnType<typeof notYetMigrated>
  | ReturnType<typeof exempt>;

export const EXTERNAL_SERVICE_CLIENTS = {
  // Not yet migrated: needs the token, still checks the setting on its own or not at all.
  'app/scripts/messenger-client-init/snaps/snap-controller-init.ts':
    notYetMigrated(
      'controller',
      'getFeatureFlags reads useExternalServices to set disableSnaps; SnapController takes any callback.',
    ),
  'app/scripts/messenger-client-init/profile-metrics-controller-init.ts':
    notYetMigrated(
      'controller',
      'assertUserOptedIn reads useExternalServices; ProfileMetricsController takes any callback.',
    ),
  'ui/hooks/useCarouselManagement/fetchCarouselSlidesFromContentful.ts':
    notYetMigrated(
      'fetch',
      'The Contentful fetch runs when the enabled option is set; the carousel component reads useExternalServices to set it.',
    ),
  'ui/components/ui/survey-toast/survey-toast.tsx': notYetMigrated(
    'fetchWithCache',
    'The survey toast reads useExternalServices before fetching surveys.',
  ),
  'ui/components/multichain/networks-form/use-safe-chains.ts': notYetMigrated(
    'fetchWithCache',
    'useSafeChains reads useExternalServices before loading the chain list.',
  ),
  'app/scripts/lib/defi-referrals/referral-api-check.ts': notYetMigrated(
    'fetch',
    'The Hyperliquid referral check; its caller in legacy-background-api-service.ts reads useExternalServices first.',
  ),
  'app/scripts/services/data-deletion-service.ts': notYetMigrated(
    'getFetchWithTimeout',
    'The Delete MetaMetrics data button in Privacy settings asks the Segment regulation API to delete data already collected, then checks the status of that request; the setting is not checked.',
  ),
  'app/scripts/lib/ens-ipfs/setup.ts': notYetMigrated(
    'getFetchWithTimeout',
    'Navigating to an ENS address resolves through the user RPC, and the one fetch is a HEAD request to the IPFS gateway chosen in settings; the setting is not checked.',
  ),
  'ui/store/actions.ts': notYetMigrated(
    'fetch',
    'Transaction Shield claim submission, started by the user; the setting is not checked.',
  ),
  'app/scripts/messenger-client-init/assets/assets-controller-init.ts':
    notYetMigrated(
      'controller',
      'Reads the setting in two places and treats undefined as on.',
    ),
  'app/scripts/messenger-client-init/core-backend/backend-websocket-service-init.ts':
    notYetMigrated(
      'controller',
      'Opens the backend WebSocket; treats undefined as on.',
    ),
  'app/scripts/messenger-client-init/defi-positions/defi-positions-controller-init.ts':
    notYetMigrated('controller', 'Polls positions from the DeFi adapter API.'),
  'app/scripts/messenger-client-init/defi-positions/defi-positions-controller-v2-init.ts':
    notYetMigrated('controller', 'Polls positions; also behind a remote flag.'),
  'app/scripts/messenger-client-init/money-account-lifecycle-controller-init.ts':
    notYetMigrated(
      'controller',
      'Starts lifecycle requests once onboarding is complete.',
    ),
  'app/scripts/messenger-client-init/money-account-upgrade-controller-init.ts':
    notYetMigrated(
      'controller',
      'Starts upgrade requests once onboarding is complete.',
    ),
  'app/scripts/messenger-client-init/multichain/multichain-account-service-init.ts':
    notYetMigrated(
      'controller',
      'Re-runs discovery when the setting flips on; discovery calls provider APIs.',
    ),
  'app/scripts/messenger-client-init/perps-controller-init.ts': notYetMigrated(
    'controller',
    'Defers eligibility; reads the setting from persisted state and treats undefined as off.',
  ),
  'app/scripts/metamask-controller.js': notYetMigrated(
    'polling',
    'triggerNetworkrequests and the toggle handler start Perps eligibility polling and the Ramps lifecycle. JavaScript file, not converted.',
  ),
  'app/scripts/messenger-client-init/ramps-controller-init.ts': notYetMigrated(
    'controller',
    'Starts ramps requests when the setting flips on.',
  ),
  'app/scripts/messenger-client-init/rewards-controller-init.ts':
    notYetMigrated('controller', 'Defers startup while the setting is off.'),
  'app/scripts/messenger-client-init/rewards-money-controller-init.ts':
    notYetMigrated('controller', 'Defers startup while the setting is off.'),
  'app/scripts/messenger-client-init/identity/authentication-controller-init.ts':
    notYetMigrated(
      'controller',
      'Profile-sync sign-in; the setting gates auto sign-in.',
    ),
  'app/scripts/wallet-init/instance-options/remote-feature-flag-controller.ts':
    notYetMigrated(
      'controller',
      'Fetches client-config; remote-feature-flags.ts starts and stops it on toggle.',
    ),
  'app/scripts/controllers/analytics/analytics.ts': notYetMigrated(
    'controller',
    'Sends Segment events and identify calls through the analytics controller; trackEvent, identify and canSubmitAnalytics read useExternalServices directly and return early when it is off, and the MetaMetrics opt-in is checked after that.',
  ),
  'app/scripts/services/braze-service.ts': notYetMigrated(
    'controller',
    'Braze marketing requests; shared/lib/braze.ts holds the gate.',
  ),
  'app/scripts/services/legacy-background-api-service.ts': notYetMigrated(
    'controller',
    'syncWithUserStorageAtLeastOnce after vault restore, behind a direct read.',
  ),
  'app/scripts/cashtag/lib/data.ts': notYetMigrated(
    'fetch',
    'Token search and price history; its gate treats undefined as on.',
  ),
  'ui/contexts/shield/shield-subscription.tsx': notYetMigrated(
    'polling',
    'Starts subscription polling from the UI.',
  ),
  'ui/hooks/identity/useAccountSyncing/useAccountSyncing.ts': notYetMigrated(
    'polling',
    'Dispatches AccountTreeController:syncWithUserStorage, which writes account data to profile-sync user storage; useShouldDispatchAccountSyncing already requires getUseExternalServices.',
  ),
  'ui/hooks/identity/useContactSyncing/useContactSyncing.ts': notYetMigrated(
    'polling',
    'Dispatches UserStorageController:syncContactsWithUserStorage, which writes contacts to profile-sync user storage; useShouldDispatchContactSyncing already requires getUseExternalServices.',
  ),
  'ui/hooks/identity/useAuthentication/useAutoSignIn.ts': notYetMigrated(
    'polling',
    'Calls signIn, which dispatches AuthenticationController:performSignIn to the profile-sync auth service; shouldAutoSignIn already requires getUseExternalServices.',
  ),
  'ui/hooks/ramps/useRampsOrderSyncing/useRampsOrderSyncing.ts': notYetMigrated(
    'polling',
    'Polls order status.',
  ),
  'ui/pages/activity/useTransactionsQuery.ts': notYetMigrated(
    'polling',
    'Queries the accounts API for multi-account transactions; the query is enabled only when getUseExternalServices is true.',
  ),
  'ui/hooks/activity/useActivityCacheInvalidation.ts': exempt(
    'polling',
    'Invalidates the cached activity query when a transaction confirms and starts no request itself; the refetch runs through useTransactionsQuery, which is enabled only when useExternalServices is on, and this hook also returns early when it is off.',
  ),
  'ui/hooks/perps/stream/usePerpsStreamManager.ts': notYetMigrated(
    'polling',
    'Opens the Perps price stream.',
  ),
  'ui/hooks/perps/usePerpsPreload.ts': notYetMigrated(
    'polling',
    'Preloads Perps data.',
  ),
  'ui/hooks/bridge/useInitialBridgeTokens.ts': notYetMigrated(
    'polling',
    'Loads bridge token lists.',
  ),
  'ui/hooks/bridge/useSelectedTokenSecurityData.ts': notYetMigrated(
    'polling',
    'Fetches token security results.',
  ),
  'ui/hooks/token-asset/useTokenAssetSecurityResults.ts': notYetMigrated(
    'polling',
    'Fetches token security results.',
  ),
  'ui/components/multichain/asset-picker-amount/asset-picker-modal/hooks/useAssetMetadata.ts':
    notYetMigrated('polling', 'Looks up asset metadata.'),
  'ui/contexts/metamask-notifications/metamask-notifications.tsx':
    notYetMigrated('polling', 'Fetches and lists notifications.'),
  'ui/hooks/money/useMoneyAccountInfo.ts': notYetMigrated(
    'polling',
    'Fetches money-account data.',
  ),
  'ui/hooks/money/use-money-account-availability.ts': notYetMigrated(
    'polling',
    'Fetches money-account availability.',
  ),
  'ui/hooks/gator-permissions/useGatorPermissionTokenInfo.ts': notYetMigrated(
    'polling',
    'Passes getUseExternalServices to getGatorErc20TokenInfo, which requests token metadata from the token API when it is true and reads the token from the user RPC when it is false.',
  ),
  'ui/pages/confirmations/hooks/transactions/useEnableShieldCoverageChecks.ts':
    notYetMigrated(
      'polling',
      'Enables coverage checks that call the security APIs.',
    ),
  'ui/hooks/useAddressLabel.ts': notYetMigrated(
    'polling',
    'Queries the security alerts API (address/evm/scan) for an address label; the query is enabled only when getUseExternalServices is true.',
  ),
  'ui/components/app/assets/hooks/useTokenListData.ts': exempt(
    'polling',
    'Filters account assets from state by useExternalServices (drops non-EVM assets when it is off) and starts no request.',
  ),
  'ui/hooks/useStaticTokensPolling.ts': notYetMigrated(
    'polling',
    'Starts StaticAssetsController polling, which fetches trending tokens from the token API; neither this hook, AssetPollingProvider nor the controller reads useExternalServices.',
  ),
  'ui/hooks/defi/useDeFiPolling.ts': exempt(
    'polling',
    'Asks DeFiPositionsController to start polling and sends no request itself; isEnabled in both defi-positions-controller-init.ts and defi-positions-controller-v2-init.ts requires useExternalServices.',
  ),
  'ui/hooks/useGasFeeEstimates.js': exempt(
    'polling',
    'Starts GasFeeController polling, which reads the Gas API only while Basic Functionality is on; toggleExternalServices calls GasFeeController:disableNonRPCGasFeeApis, so the controller then estimates from the user RPC. JavaScript file, not converted.',
  ),
  'shared/lib/four-byte.ts': notYetMigrated(
    'fetchWithCache',
    '4byte.directory signature lookup.',
  ),
  'shared/lib/swaps-utils.ts': notYetMigrated(
    'fetchWithCache',
    'Swaps trades API.',
  ),
  'ui/pages/swaps/swaps.util.ts': notYetMigrated(
    'fetchWithCache',
    'Eight Swaps API helpers.',
  ),
  'app/scripts/messenger-client-init/bridge-controller-init.ts': notYetMigrated(
    'injectedFetch',
    'Its fetchFn sends token list, spot price and quote requests to the bridge API; this init does not read useExternalServices, only the UI selector getIsBridgeEnabled does.',
  ),
  'app/scripts/messenger-client-init/bridge-status-controller-init.ts':
    notYetMigrated('injectedFetch', 'Bridge status polling through fetchFn.'),
  'app/scripts/controllers/static-assets-controller.ts': notYetMigrated(
    'fetchWithCache',
    'Trending tokens and static assets.',
  ),
  'ui/helpers/utils/isOriginalNativeTokenSymbol.ts': notYetMigrated(
    'fetchWithCache',
    'Chainlist lookup when useAPICall is set.',
  ),
  'ui/pages/confirmations/confirmation/confirmation.js': notYetMigrated(
    'fetchWithCache',
    'Chainlist lookup behind useSafeChainsListValidation only. JavaScript file, not converted.',
  ),
  'shared/lib/asset-utils.ts': notYetMigrated(
    'getFetchWithTimeout',
    'Token API v3 and static.cx.metamask.io metadata.',
  ),
  'shared/lib/token-search/token-search-api.ts': notYetMigrated(
    'getFetchWithTimeout',
    'token.api.cx.metamask.io search.',
  ),
  'app/scripts/lib/ppom/security-alerts-api.ts': notYetMigrated(
    'fetch',
    'Blockaid security alerts.',
  ),
  'app/scripts/lib/transaction/decode/sourcify.ts': notYetMigrated(
    'fetch',
    'Sourcify transaction decoding.',
  ),
  'shared/lib/bridge-utils/security-alerts-api.util.ts': notYetMigrated(
    'fetch',
    'Blockaid scans for bridge.',
  ),
  'app/scripts/wallet-init/instance-options/subscription-service.ts':
    notYetMigrated('injectedFetch', 'Shield subscription API.'),
  'app/scripts/messenger-client-init/compliance-service-init.ts':
    notYetMigrated('injectedFetch', 'Compliance screening API.'),
  'app/scripts/messenger-client-init/ramps-service-init.ts': notYetMigrated(
    'injectedFetch',
    'Ramps API.',
  ),
  'app/scripts/messenger-client-init/multichain/multichain-network-service-init.ts':
    notYetMigrated(
      'injectedFetch',
      'Gives MultichainNetworkController a fetch for active-network lookups on accounts.api.cx.metamask.io; neither this init nor the getNetworksWithTransactionActivityByAccounts action reads useExternalServices.',
    ),
  'app/scripts/controllers/rewards/rewards-data-service.ts': notYetMigrated(
    'injectedFetch',
    'Rewards API and geolocation lookup.',
  ),
  'app/scripts/controllers/rewards-money/rewards-money-data-service.ts':
    notYetMigrated('injectedFetch', 'Rewards money API.'),
  'app/scripts/messenger-client-init/rewards-data-service-init.ts':
    notYetMigrated(
      'injectedFetch',
      'Gives RewardsDataService the global fetch; the entry for rewards-data-service.ts covers its requests.',
    ),
  'app/scripts/messenger-client-init/rewards-money-data-service-init.ts':
    notYetMigrated(
      'injectedFetch',
      'Gives RewardsMoneyDataService the global fetch; the entry for rewards-money-data-service.ts covers its requests.',
    ),
  'app/scripts/wallet-init/instance-options/config-registry-api-service.ts':
    notYetMigrated('injectedFetch', 'Config registry API.'),
  'app/scripts/wallet-init/instance-options/geolocation-api-service.ts':
    notYetMigrated('injectedFetch', 'Geolocation lookup.'),
  'app/scripts/messenger-client-init/profile-metrics-service-init.ts':
    notYetMigrated(
      'injectedFetch',
      'Sends the profile metrics the controller schedules.',
    ),
  'app/scripts/messenger-client-init/sentinel-api-service-init.ts':
    notYetMigrated(
      'injectedFetch',
      'Gives SentinelApiService a fetch for network flags, fees, simulation and relay submission; nothing on that path (this init, sentinel-api.ts, the publish hook) reads useExternalServices, and the publish hook asks for network flags on every transaction.',
    ),
  'app/scripts/messenger-client-init/snaps/snap-registry-controller-init.ts':
    notYetMigrated(
      'controller',
      'Fetches the Snaps registry and signature from acl.execution.metamask.io; metamask-controller.js calls SnapRegistryController:requestPeriodicUpdate on unlock without reading useExternalServices, so the SnapController disableSnaps gate does not cover it.',
    ),
  'ui/pages/asset/components/chart/useOHLCVChart.ts': notYetMigrated(
    'fetch',
    'Price API chart bars.',
  ),
  'ui/pages/asset/components/chart/useOHLCVRealtime.ts': notYetMigrated(
    'fetch',
    'Price API realtime bars.',
  ),
  'ui/hooks/useFetchNftDetailsFromTokenURI.ts': notYetMigrated(
    'fetch',
    'Fetches the NFT tokenURI, a host chosen by the NFT contract, when the NFT grid, details, full image or send heading render; none of those callers reads useExternalServices.',
  ),

  // Exempt: may run while Basic Functionality is off.
  'shared/lib/fetch-with-cache.ts': exempt(
    'fetchWithCache',
    'Helper; each caller is registered on its own.',
  ),
  'shared/lib/fetch-with-timeout.ts': exempt(
    'getFetchWithTimeout',
    'Helper; each caller is registered on its own.',
  ),
  'shared/lib/rpc.utils.ts': exempt(
    'getFetchWithTimeout',
    'Sends JSON-RPC to the RPC URL the user configured, or is adding in the network form.',
  ),
  'shared/lib/i18n.ts': exempt(
    'getFetchWithTimeout',
    'Loads locale files from the extension package, not the network.',
  ),
  'shared/lib/stores/fixture-extension-store.ts': exempt(
    'getFetchWithTimeout',
    'Loads a bundled test fixture.',
  ),
  'app/scripts/lib/load-preinstalled-snaps.ts': exempt(
    'getFetchWithTimeout',
    'Reads Snap bundles shipped inside the extension.',
  ),
  'app/scripts/lib/reload-on-missing-build-file.ts': exempt(
    'fetch',
    'Probes a file on the extension origin, not a remote host.',
  ),
  'ui/contexts/rive-wasm/index.tsx': exempt(
    'fetch',
    'Loads a WebAssembly asset bundled with the extension.',
  ),
  'app/scripts/lib/own-root-trace.ts': exempt(
    'fetch',
    'Wraps the caller-supplied fetch for trace context; sends nothing itself.',
  ),
  'app/scripts/lib/sentry-make-transport.ts': notYetMigrated(
    'fetch',
    'Crash reports. They must stop when Basic Functionality is off.',
  ),
  'ui/helpers/utils/display-critical-error.ts': notYetMigrated(
    'fetch',
    'The crash report sent from the critical-error page. With Basic Functionality off it goes only with consent from the user.',
  ),
  'app/scripts/services/oauth/oauth-service.ts': exempt(
    'fetch',
    'The refresh-token renew and revoke that SeedlessOnboardingController starts on its own. Social-login wallets cannot work without them, so they run whatever Basic Functionality is set to.',
  ),
  'app/scripts/services/oauth/base-login-handler.ts': exempt(
    'fetch',
    'The refresh-token renew and revoke requests that SeedlessOnboardingController starts on its own. Social-login wallets cannot work without them, so they run whatever Basic Functionality is set to.',
  ),
  'app/scripts/services/oauth/apple-login-handler.ts': exempt(
    'fetch',
    'The user starts each request by choosing Apple sign-in; requestVerifyAuthToken is reached only from the login flow, which sends the authorization code to the auth server.',
  ),
  'app/scripts/services/oauth/telegram-login-handler.ts': exempt(
    'fetch',
    'The user starts each request by choosing Telegram sign-in; getAuthIdToken is reached only from the login flow, which verifies the code and exchanges it with the auth server.',
  ),
} as const satisfies Record<string, ExternalServiceClientEntry>;

export type ExternalServiceClientPath = keyof typeof EXTERNAL_SERVICE_CLIENTS;
