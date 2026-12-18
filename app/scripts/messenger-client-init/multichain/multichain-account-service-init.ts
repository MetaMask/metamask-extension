import {
  MultichainAccountService,
  MultichainAccountServiceMessenger,
  SOL_ACCOUNT_PROVIDER_NAME,
  TRX_ACCOUNT_PROVIDER_NAME,
  BTC_ACCOUNT_PROVIDER_NAME,
  AccountProviderWrapper,
  XlmAccountProvider,
} from '@metamask/multichain-account-service';
import { MessengerClientInitFunction } from '../types';
import { MultichainAccountServiceInitMessenger } from '../messengers/accounts';
import { previousValueComparator } from '../../lib/util';
import { XrplAccountProvider } from '../../lib/multichain-account-providers/xrpl-account-provider';
import { isMultichainFeatureEnabled } from '../../../../shared/lib/multichain-feature-flags';
import {
  trace,
  type TraceCallback,
  type TraceRequest,
} from '../../../../shared/lib/trace';

// The account service starts these without a `parentContext`, so they nest
// under the active span; for group creation that is its own trace.
const NESTED_TRACE_NAMES = new Set<string>([
  'Provider Create Accounts (v2 - batched)',
  'Wallet Alignment',
]);

// Only the alignment a group creation runs afterwards is tagged `post`. The
// rest come from `alignAccounts()`, `alignAccountsOf()` or `discoverAccounts()`,
// which the service does not trace, so they start their own trace rather
// than nest under the active span.
function isStandaloneAlignment(request: TraceRequest) {
  return (request.name as string) === 'Wallet Alignment' && !request.data?.post;
}

function traceWithNestedFallback<ResultType>(
  request: TraceRequest,
  fn?: TraceCallback<ResultType>,
) {
  let req = request;
  if (isStandaloneAlignment(request)) {
    req = { ...request, root: true };
  } else if (NESTED_TRACE_NAMES.has(request.name)) {
    req = { ...request, allowActiveSpanFallback: true };
  }
  return fn ? trace(req, fn) : trace(req);
}

type RemoteFeatureFlags = Record<string, unknown> | undefined;

/**
 * Read the `xrplAccounts` override from the extension manifest `_flags`.
 *
 * `getManifestFlags()` from `shared/lib/manifestFlags` returns `{}` outside
 * Jest, so it cannot be used here. Production manifests have no `_flags`, so
 * this returns `undefined` there.
 *
 * @returns The manifest value for `xrplAccounts`, if any.
 */
function getManifestXrplAccountsFlag(): unknown {
  const manifest = globalThis.chrome?.runtime?.getManifest?.() as
    | { _flags?: { remoteFeatureFlags?: Record<string, unknown> } }
    | undefined;
  return manifest?._flags?.remoteFeatureFlags?.xrplAccounts;
}

/**
 * Whether the XRP Ledger provider is enabled. The remote feature flag
 * controller state wins when it defines `xrplAccounts`; otherwise the manifest
 * override is used.
 *
 * @param remoteFeatureFlags - The remote feature flags from controller state.
 * @returns True if the XRP Ledger provider should be enabled.
 */
function isXrplAccountsEnabled(
  remoteFeatureFlags: RemoteFeatureFlags,
): boolean {
  const controllerValue = remoteFeatureFlags?.xrplAccounts;
  const flagValue =
    controllerValue === undefined
      ? getManifestXrplAccountsFlag()
      : controllerValue;
  return isMultichainFeatureEnabled(flagValue);
}

/**
 * Initialize the multichain account service.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.initMessenger - The messenger to use for initialization.
 * @param request.ensureOnboardingComplete - Ensure onboarding is complete before initializing.
 * @returns The initialized service.
 */
export const MultichainAccountServiceInit: MessengerClientInitFunction<
  MultichainAccountService,
  MultichainAccountServiceMessenger,
  MultichainAccountServiceInitMessenger
> = ({ controllerMessenger, initMessenger, ensureOnboardingComplete }) => {
  const snapAccountProviderConfig = {
    // READ THIS CAREFULLY:
    // We are using 1 to prevent any concurrent `keyring_createAccount` requests. This ensures
    // we prevent any desync between Snap's accounts and Metamask's accounts.
    maxConcurrency: 1,
    // Re-use the default config for the rest:
    discovery: {
      timeoutMs: 2000,
      maxAttempts: 3,
      backOffMs: 1000,
    },
    createAccounts: {
      timeoutMs: 3000,
    },
    resyncAccounts: {
      autoRemoveExtraSnapAccounts: false,
    },
  };

  // Stellar is GA; keep the custom provider until MultichainAccountService
  // wires XLM via `XLM_ACCOUNT_PROVIDER_NAME` like SOL/BTC/TRX.
  const xlmProvider = new AccountProviderWrapper(
    controllerMessenger,
    new XlmAccountProvider(controllerMessenger, snapAccountProviderConfig),
  );

  // XRP Ledger provider, gated by the `xrplAccounts` remote feature flag.
  const xrplProvider = new AccountProviderWrapper(
    controllerMessenger,
    new XrplAccountProvider(controllerMessenger, snapAccountProviderConfig),
  );

  const initialRemoteFeatureFlagsState = initMessenger.call(
    'RemoteFeatureFlagController:getState',
  );
  const isXrplEnabledAtStartup = isXrplAccountsEnabled(
    initialRemoteFeatureFlagsState?.remoteFeatureFlags,
  );
  xrplProvider.setEnabled(isXrplEnabledAtStartup);

  const messengerClient = new MultichainAccountService({
    messenger: controllerMessenger,
    providers: [xlmProvider, xrplProvider],
    providerConfigs: {
      [SOL_ACCOUNT_PROVIDER_NAME]: snapAccountProviderConfig,
      [BTC_ACCOUNT_PROVIDER_NAME]: snapAccountProviderConfig,
      [TRX_ACCOUNT_PROVIDER_NAME]: snapAccountProviderConfig,
    },
    config: {
      // @ts-expect-error Controller uses string for names rather than enum
      trace: traceWithNestedFallback,
    },
    ensureOnboardingComplete,
  });

  // Wallets created while the flag was off have no XRP Ledger account yet.
  // Align once at startup when the provider is enabled.
  if (isXrplEnabledAtStartup) {
    messengerClient.alignWallets().catch((error) => {
      console.error(
        'Failed to align wallets at startup for XRP Ledger provider:',
        error,
      );
    });
  }

  const preferencesState = initMessenger.call('PreferencesController:getState');

  initMessenger.subscribe(
    'PreferencesController:stateChange',
    previousValueComparator((prevState, currState) => {
      const { useExternalServices: prevUseExternalServices } = prevState;
      const { useExternalServices: currUseExternalServices } = currState;
      if (prevUseExternalServices !== currUseExternalServices) {
        // Set basic functionality and trigger alignment when enabled
        // This single call handles both provider disable/enable and alignment.
        messengerClient
          .setBasicFunctionality(currUseExternalServices)
          .catch((error) => {
            console.error(
              'Failed to set basic functionality on MultichainAccountService:',
              error,
            );
          });
      }

      return true;
    }, preferencesState),
  );

  // Enable the XRP Ledger provider and align wallets once the flag turns on.
  initMessenger.subscribe(
    'RemoteFeatureFlagController:stateChange',
    previousValueComparator((prevState, currState) => {
      const prevXrplEnabled = isXrplAccountsEnabled(
        prevState?.remoteFeatureFlags,
      );
      const currXrplEnabled = isXrplAccountsEnabled(
        currState?.remoteFeatureFlags,
      );

      if (prevXrplEnabled !== currXrplEnabled) {
        xrplProvider.setEnabled(currXrplEnabled);

        if (currXrplEnabled) {
          // Creates XRP Ledger accounts for existing wallets.
          messengerClient.alignWallets().catch((error) => {
            console.error(
              'Failed to align wallets after enabling XRP Ledger provider:',
              error,
            );
          });
        }
      }

      return true;
    }, initialRemoteFeatureFlagsState),
  );

  return {
    memStateKey: null,
    persistedStateKey: null,
    messengerClient,
  };
};
