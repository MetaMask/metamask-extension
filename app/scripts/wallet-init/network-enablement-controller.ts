import {
  BtcScope,
  SolAccountType,
  SolScope,
  TrxScope,
} from '@metamask/keyring-api';
import type { NetworkEnablementController } from '@metamask/network-enablement-controller';
import { KnownCaipNamespace } from '@metamask/utils';
import { CHAIN_IDS } from '../../../shared/constants/network';
import type { RootMessenger } from '../lib/messenger';
import type { MessengerClientPersistedState } from '../messenger-client-init/types';
import {
  getNetworkEnablementControllerInitMessenger,
  type NetworkEnablementControllerInitMessengerActions,
  type NetworkEnablementControllerInitMessengerEvents,
} from './messengers/network-enablement-controller-messenger';

/**
 * Wire the extension-side behavior for the wallet-owned
 * `NetworkEnablementController`.
 *
 * `@metamask/wallet` constructs the controller and runs its `init()` during
 * `wallet.init()`, before `MultichainNetworkController` is registered, so that
 * first call fails. This must be called once the messenger clients are
 * initialized (and before the UI opens) to re-run `init()`, apply the
 * first-run network selection, and subscribe to the account changes that
 * enable the network required by each account type.
 *
 * @param options - Options bag.
 * @param options.networkEnablementController - The wallet-owned controller.
 * @param options.messenger - The root messenger to delegate from.
 * @param options.persistedState - Persisted state, used to detect a first run.
 */
export function setupNetworkEnablementController({
  networkEnablementController,
  messenger,
  persistedState,
}: {
  networkEnablementController: NetworkEnablementController;
  messenger: RootMessenger<
    NetworkEnablementControllerInitMessengerActions,
    NetworkEnablementControllerInitMessengerEvents
  >;
  persistedState: MessengerClientPersistedState;
}): void {
  const initMessenger = getNetworkEnablementControllerInitMessenger(messenger);

  // Adds every configured network missing from the map as disabled, and
  // populates `nativeAssetIdentifiers`. It completes in the background.
  networkEnablementController.init().catch((error) => {
    initMessenger.captureException?.(
      error instanceof Error ? error : new Error(String(error)),
    );
  });

  if (!persistedState.NetworkEnablementController?.enabledNetworkMap) {
    if (process.env.IN_TEST) {
      networkEnablementController.enableNetwork(CHAIN_IDS.LOCALHOST);
    } else {
      networkEnablementController.enableAllPopularNetworks();
    }
  }

  // TODO: Remove this after BIP-44 rollout.
  initMessenger.subscribe(
    'AccountsController:selectedAccountChange',
    (account) => {
      if (account.type === SolAccountType.DataAccount) {
        networkEnablementController.enableNetworkInNamespace(
          SolScope.Mainnet,
          KnownCaipNamespace.Solana,
        );
      }
    },
  );

  initMessenger.subscribe(
    'AccountTreeController:selectedAccountGroupChange',
    () => {
      const solAccounts = initMessenger.call(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        {
          scopes: [SolScope.Mainnet],
        },
      );
      const btcAccounts = initMessenger.call(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        {
          scopes: [BtcScope.Mainnet],
        },
      );
      const trxAccounts = initMessenger.call(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        {
          scopes: [TrxScope.Mainnet],
        },
      );

      const allEnabledNetworks = {};

      for (const network of Object.values(
        networkEnablementController.state.enabledNetworkMap,
      )) {
        Object.assign(allEnabledNetworks, network);
      }

      if (Object.keys(allEnabledNetworks).length === 1) {
        const chainId = Object.keys(allEnabledNetworks)[0];

        let shouldEnableMainnetNetworks = false;
        if (chainId === SolScope.Mainnet && solAccounts.length === 0) {
          shouldEnableMainnetNetworks = true;
        }
        if (chainId === BtcScope.Mainnet && btcAccounts.length === 0) {
          shouldEnableMainnetNetworks = true;
        }
        if (chainId === TrxScope.Mainnet && trxAccounts.length === 0) {
          shouldEnableMainnetNetworks = true;
        }
        if (shouldEnableMainnetNetworks) {
          networkEnablementController.enableNetwork('0x1');
        }
      }
    },
  );
}
