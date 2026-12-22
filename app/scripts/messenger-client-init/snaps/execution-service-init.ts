import {
  ExecutionService,
  ExecutionServiceMessenger,
  IframeExecutionService,
  OffscreenExecutionService,
} from '@metamask/snaps-controllers';
import { assert } from '@metamask/type-utils';
import { SubjectType } from '@metamask/permission-controller';
import { Duplex } from 'readable-stream';
import { MessengerClientInitFunction } from '../types';
import { isManifestV3 } from '../../../../shared/lib/mv3.utils';

/**
 * Initialize the Snaps execution service.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @param request.offscreenPromise - The promise that resolves when the
 * offscreen document is ready.
 * @param request.setupUntrustedCommunication - The setup function for
 * EIP-1193 and CAIP-25 communication.
 * @returns The initialized controller.
 */
export const ExecutionServiceInit: MessengerClientInitFunction<
  ExecutionService,
  ExecutionServiceMessenger
> = ({
  controllerMessenger,
  offscreenPromise,
  setupUntrustedCommunication,
}) => {
  const useOffscreenDocument =
    isManifestV3 &&
    typeof chrome !== 'undefined' &&
    typeof chrome.offscreen !== 'undefined';

  /**
   * Set up the EIP-1193 and CAIP-25 providers for the given Snap.
   *
   * @param snapId - The ID of the Snap.
   * @param connectionStream - The stream to connect to the Snap.
   */
  function setupSnapProvider(snapId: string, connectionStream: Duplex) {
    setupUntrustedCommunication({
      connectionStream,
      sender: { snapId },
      subjectType: SubjectType.Snap,
    });
  }

  if (useOffscreenDocument) {
    return {
      memStateKey: null,
      persistedStateKey: null,
      messengerClient: new OffscreenExecutionService({
        messenger: controllerMessenger,
        setupSnapProvider,
        offscreenPromise,
      }),
    };
  }

  const iframeUrl = process.env.IFRAME_EXECUTION_ENVIRONMENT_URL;
  assert(iframeUrl, 'Missing iframe URL.');

  return {
    memStateKey: null,
    persistedStateKey: null,
    messengerClient: new IframeExecutionService({
      messenger: controllerMessenger,
      iframeUrl: new URL(iframeUrl),
      setupSnapProvider,
    }),
  };
};
