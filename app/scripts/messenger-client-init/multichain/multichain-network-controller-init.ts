import {
  MultichainNetworkController,
  MultichainNetworkControllerMessenger,
} from '@metamask/multichain-network-controller';
import { MultichainNetworks } from '../../../../shared/constants/multichain/networks';
import { MultichainNativeAssets } from '../../../../shared/constants/multichain/assets';
import {
  MessengerClientInitFunction,
  MessengerClientInitRequest,
} from '../types';
import { MultichainNetworkServiceInit } from './multichain-network-service-init';

/**
 * MultichainNetworkController that always exposes the XRP Ledger network.
 * The controller resets `multichainNetworkConfigurationsByChainId` to the
 * package's list on construction, which does not include XRPL yet, so the
 * entry is added here so the UI can resolve its name.
 */
class ExtensionMultichainNetworkController extends MultichainNetworkController {
  constructor(
    options: ConstructorParameters<typeof MultichainNetworkController>[0],
  ) {
    super(options);

    this.update((state) => {
      state.multichainNetworkConfigurationsByChainId[MultichainNetworks.XRPL] =
        {
          chainId: MultichainNetworks.XRPL,
          name: 'XRP Ledger',
          nativeCurrency: MultichainNativeAssets.XRPL,
          isEvm: false,
        };
    });
  }
}

/**
 * Initialize the Multichain Network controller.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.persistedState - The persisted state of the extension.
 * @returns The initialized controller.
 */
export const MultichainNetworkControllerInit = ({
  controllerMessenger,
  persistedState,
}: MessengerClientInitRequest<MultichainNetworkControllerMessenger> & {
  fetchFunction: typeof fetch;
}): ReturnType<
  MessengerClientInitFunction<
    MultichainNetworkController,
    MultichainNetworkControllerMessenger
  >
> => {
  const networkService = MultichainNetworkServiceInit();

  const messengerClient = new ExtensionMultichainNetworkController({
    messenger: controllerMessenger,
    state: persistedState.MultichainNetworkController,
    networkService,
  });

  return {
    messengerClient,
  };
};
