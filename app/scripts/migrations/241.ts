import {
  array,
  is,
  record,
  string,
  type as superstructType,
  unknown,
} from '@metamask/superstruct';
import { hasProperty } from '@metamask/type-utils';
import type { Migrate } from './types';

export const version = 241;

/**
 * IDs of chains known to support EIP-1559, i.e., those whose blocks have been
 * verified to contain a `baseFeePerGas` field.
 *
 * This list was sourced from built-in and "featured" network lists on both
 * Extension and Mobile as well as constants within the
 * `@metamask/transaction-controller` and `@metamask/controller-utils` packages.
 */
const EIP_1559_SUPPORTING_CHAINS = new Set([
  '0x1', // Ethereum Mainnet
  '0x5', // Goerli
  '0xa', // Optimism
  '0xe', // Flare
  '0x13', // Songbird
  '0x19', // Cronos
  '0x2a', // LUKSO
  '0x32', // XDC Network
  '0x38', // BNB Smart Chain
  '0x61', // BNB Smart Chain Testnet
  '0x64', // Gnosis
  '0x82', // Unichain
  '0x89', // Polygon
  '0x8f', // Monad
  '0xc4', // X Layer
  '0xcc', // opBNB
  '0xe8', // Lens
  '0xfa', // Fantom
  '0xfc', // Fraxtal
  '0x12c', // zkSync Sepolia
  '0x13a', // Filecoin
  '0x144', // zkSync Era
  '0x1a4', // Optimism Goerli
  '0x2ba', // Matchain
  '0x2eb', // Flow EVM
  '0x397', // Mode Testnet
  '0x3dc', // Stable
  '0x3e7', // HyperEVM
  '0x3e9', // Kaia Kairos Testnet
  '0x504', // Moonbeam
  '0x505', // Moonriver
  '0x507', // Moonbase Alpha
  '0x515', // Unichain Sepolia
  '0x531', // Sei
  '0x6f0', // Injective
  '0x74c', // Soneium
  '0x79a', // Soneium Minato Testnet
  '0xab5', // Abstract
  '0x1079', // Tempo Mainnet
  '0x10e6', // MegaETH
  '0x1237', // Robinhood Chain
  '0x1388', // Mantle
  '0x138b', // Mantle Sepolia
  '0x13a7', // Somnia
  '0x13b2', // Arc
  '0x15eb', // opBNB Testnet
  '0x18c6', // MegaETH Testnet V1
  '0x18c7', // MegaETH Testnet V2
  '0x2019', // Kaia
  '0x2105', // Base
  '0x2611', // Plasma
  '0x279f', // Monad Testnet
  '0x290b', // Numbers
  '0x4115', // 0G
  '0x4341', // KONET
  '0x8157', // ApeChain Curtis Testnet
  '0x8173', // ApeChain
  '0x868b', // Mode
  '0xa4b1', // Arbitrum One
  '0xa4ec', // Celo
  '0xa5bf', // Tempo Testnet
  '0xa729', // Etherlink
  '0xa867', // Hemi
  '0xa869', // Avalanche Fuji Testnet
  '0xa86a', // Avalanche C-Chain
  '0xdef1', // Ink
  '0xe705', // Linea Sepolia
  '0xe708', // Linea
  '0xed88', // BOB
  '0x4268', // Holesky
  '0x10b3e', // Henesys
  '0x13882', // Polygon Amoy
  '0x138de', // Berachain
  '0x13e31', // Blast
  '0x14a33', // Base Goerli Testnet
  '0x14a34', // Base Sepolia
  '0x15b38', // Chiliz
  '0x18232', // Plume
  '0x1f019', // Gravity
  '0x66eee', // Arbitrum Sepolia
  '0x82750', // Scroll
  '0x88bb0', // Hoodi
  '0xb67d2', // Katana
  '0xba5ed', // Ink Sepolia
  '0x15f900', // XRPL EVM Sidechain
  '0x161c28', // XRPL EVM Sidechain Testnet
  '0x76adf1', // Zora
  '0xaa36a7', // Sepolia
  '0xaa37dc', // Optimism Sepolia
]);

/**
 * A plain object (its contents will be validated later).
 */
const GenericRecordStruct = record(string(), unknown());

/**
 * An array (its contents will be validated later).
 */
const GenericArrayStruct = array(unknown());

/**
 * The parts of the persisted `NetworkController` state that the migration
 * reads in order to map network client IDs to chain IDs.
 */
const NetworkControllerStruct = superstructType({
  networkConfigurationsByChainId: GenericRecordStruct,
  networksMetadata: GenericRecordStruct,
});

/**
 * A network configuration (we only care about the chain ID and RPC endpoints).
 */
const NetworkConfigurationStruct = superstructType({
  chainId: string(),
  rpcEndpoints: GenericArrayStruct,
});

/**
 * An RPC endpoint (we only care about the network client ID).
 */
const RpcEndpointStruct = superstructType({
  networkClientId: string(),
});

/**
 * Corrects the EIP-1559 support captured for each network within
 * NetworkController state.
 *
 * Some users have outdated NetworkController state: some networks are recorded
 * as not supporting EIP-1559 when in fact they do.
 *
 * This migration uses a list of chains that we've predetermined to support
 * EIP-1559 and ensures that if any of them show up in NetworkController state,
 * that support is reflected in state as well. For any chain that doesn't show
 * up in this list, EIP-1159 support is cleared so that it will be detected
 * when the wallet is initialized.
 *
 * @param versionedData - Versioned MetaMask extension state; what we persist to disk.
 * @param versionedData.meta - Metadata about the state being migrated.
 * @param versionedData.meta.version - The current state version.
 * @param versionedData.data - The persisted MetaMask state, keyed by controller.
 * @param changedKeys - `Set` to track which controller keys were modified by a migration.
 */
export const migrate = ((versionedData, changedKeys) => {
  versionedData.meta.version = version;
  transformState(versionedData.data, changedKeys);
}) satisfies Migrate;

function transformState(
  state: Record<string, unknown>,
  changedKeys: Set<string>,
) {
  const { NetworkController } = state;
  if (!is(NetworkController, NetworkControllerStruct)) {
    return;
  }

  const { networkConfigurationsByChainId, networksMetadata } =
    NetworkController;

  let didChangeNetworkControllerState = false;

  for (const networkConfiguration of Object.values(
    networkConfigurationsByChainId,
  )) {
    if (!is(networkConfiguration, NetworkConfigurationStruct)) {
      continue;
    }

    const chainHasKnownEIP1559Support = EIP_1559_SUPPORTING_CHAINS.has(
      networkConfiguration.chainId.toLowerCase(),
    );

    for (const rpcEndpoint of networkConfiguration.rpcEndpoints) {
      if (!is(rpcEndpoint, RpcEndpointStruct)) {
        continue;
      }

      const networkMetadata = networksMetadata[rpcEndpoint.networkClientId];
      if (!is(networkMetadata, GenericRecordStruct)) {
        continue;
      }

      const didUpdateEIP1559Support = chainHasKnownEIP1559Support
        ? setEIP1559Support(networkMetadata)
        : removeEIP1559Support(networkMetadata);
      didChangeNetworkControllerState ||= didUpdateEIP1559Support;
    }
  }

  if (didChangeNetworkControllerState) {
    changedKeys.add('NetworkController');
  }
}

/**
 * Marks a network client as supporting EIP-1559.
 *
 * @param networkMetadata - The metadata of the network client.
 * @returns Whether the metadata was changed.
 */
function setEIP1559Support(networkMetadata: Record<string, unknown>): boolean {
  const EIPS = getOrCreateEIPSProperty(networkMetadata);

  if (EIPS['1559']) {
    return false;
  }

  EIPS['1559'] = true;
  return true;
}

/**
 * Returns the `EIPS` object of a network client's metadata, adding an empty
 * one if it is missing or malformed.
 *
 * @param networkMetadata - The metadata of the network client.
 * @returns The `EIPS` object, which is attached to the metadata.
 */
function getOrCreateEIPSProperty(
  networkMetadata: Record<string, unknown>,
): Record<string, unknown> {
  if (is(networkMetadata.EIPS, GenericRecordStruct)) {
    return networkMetadata.EIPS;
  }

  const eips = {};
  networkMetadata.EIPS = eips;
  return eips;
}

/**
 * Removes the EIP-1559 flag from a network client's metadata.
 *
 * @param networkMetadata - The metadata of the network client.
 * @returns Whether the metadata was changed.
 */
function removeEIP1559Support(
  networkMetadata: Record<string, unknown>,
): boolean {
  const { EIPS } = networkMetadata;
  if (!is(EIPS, GenericRecordStruct) || !hasProperty(EIPS, '1559')) {
    return false;
  }

  delete EIPS['1559'];
  return true;
}

export default migrate;
