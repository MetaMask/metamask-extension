import {
  OffscreenCommunicationTarget,
  KnownOrigins,
} from '../../../../shared/constants/offscreen-communication';
import { LatticeKeyringCompat } from '../lattice-keyring-compat';

/**
 * This keyring extends the default keyring but uses a overwritten _getCreds
 * method to alter the mechanism by which the device is connected to. The main
 * reason for this is because in MV3 the window method to open a new tab will
 * not execute in the service worker as there is no DOM. The original keyring
 * _getCreds method calls into window.open to open a new window for the lattice
 * connector. The solution here is to split the keyring execution so that the
 * portion that requires a normal functioning DOM is executed in the offscreen
 * document. The lattice.ts file in the offscreen directory is responsible for
 * the latter half of the original keyrings execution. The main difference in
 * the first half that this overwritten method is responsible for is just to
 * use the chrome.runtime.sendMessage method to send a message to the offscreen
 * document which picks up on the execution of opening the new window to the
 * lattice connector. Note that this file differs from the ledger and trezor
 * offscreen bridges because this keyring requires no bridge to function
 * appropriately.
 */
class LatticeKeyringOffscreen extends LatticeKeyringCompat {
  static type: string;

  constructor(opts = {}) {
    super(opts);
  }

  async _getCreds(): Promise<
    | {
        deviceID: string;
        password: string;
        endpoint?: string;
      }
    | undefined
  > {
    try {
      // If we already have credentials cached
      if (this._hasCreds()) {
        return undefined;
      }

      // If we are not aware of what Lattice we should be talking to,
      // we need to open a window that lets the user go through the
      // pairing or connection process.
      const name = this.appName ? this.appName : 'Unknown';
      const url = `${KnownOrigins.lattice}?keyring=${name}&forceLogin=true`;

      // send a msg to the render process to open lattice connector
      // and collect the credentials
      const creds = await new Promise<{
        deviceID: string;
        password: string;
        endpoint?: string;
      }>((resolve, reject) => {
        chrome.runtime.sendMessage(
          {
            target: OffscreenCommunicationTarget.latticeOffscreen,
            params: {
              url,
            },
          },
          (response) => {
            if (chrome.runtime.lastError) {
              reject(chrome.runtime.lastError);
              return;
            }

            if (response?.error) {
              reject(response.error);
              return;
            }

            resolve(response?.result);
          },
        );
      });

      if (!creds?.deviceID || !creds?.password) {
        throw new Error('Invalid credentials returned from Lattice.');
      }

      return creds;
      // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31973
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      throw new Error(err);
    }
  }
}

LatticeKeyringOffscreen.type = LatticeKeyringCompat.type;

export { LatticeKeyringOffscreen };
