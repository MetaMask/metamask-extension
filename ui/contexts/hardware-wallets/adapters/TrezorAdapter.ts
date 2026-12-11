import { ErrorCode } from '@metamask/hw-wallet-sdk';
import { createHardwareWalletError } from '../errors';
import {
  DeviceEvent,
  HardwareWalletType,
  type HardwareWalletAdapter,
  type HardwareWalletAdapterOptions,
} from '../types';
import { getMissingCapabilities, isTrezorModelOne } from './trezorUtils';

/**
 * Trezor adapter implementation.
 *
 * Since Trezor Connect 10 the device is owned by Trezor Suite (Desktop, or
 * Suite Web as a fallback on Chromium), which also handles device selection,
 * PIN and passphrase entry. The extension has no device transport of its own,
 * so there is nothing to verify before a request is made: whether Trezor Suite
 * and the device are available is only known once the background keyring
 * forwards the request to Trezor Suite.
 * Actual signing operations happen through MetaMask's normal flow via KeyringController.
 */
export class TrezorAdapter implements HardwareWalletAdapter {
  private options: HardwareWalletAdapterOptions;

  private connected = false;

  constructor(options: HardwareWalletAdapterOptions) {
    this.options = options;
  }

  /**
   * Connect to Trezor device.
   *
   * There is no device connection for the extension to establish; device
   * presence is verified by Trezor Suite during the actual request.
   */
  async connect(): Promise<void> {
    this.connected = true;
  }

  /**
   * Disconnect from Trezor device
   */
  async disconnect(): Promise<void> {
    try {
      this.connected = false;

      this.options.onDeviceEvent({
        event: DeviceEvent.Disconnected,
      });
    } catch (error) {
      this.options.onDisconnect(error);
    }
  }

  /**
   * Check if currently connected
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    this.connected = false;
  }

  /**
   * Ensure the device is connected and ready for signing operations.
   *
   * All device checks (presence, lock state, initialization, session,
   * capabilities) are handled by Trezor Suite during the actual signing flow.
   *
   * @returns true if the device is connected.
   */
  async ensureDeviceReady(): Promise<boolean> {
    if (!this.isConnected()) {
      await this.connect();
    }

    return true;
  }

  /**
   * Validate that the device reports all required capabilities.
   *
   * @param capabilities - Raw capabilities list from device features
   * @param model - The device model identifier
   */
  validateCapabilities(capabilities: unknown, model: string): void {
    const missing = getMissingCapabilities(capabilities);

    // Trezor Model One does not support Solana, but it must still support
    // the other required capabilities.
    const missingForModel = isTrezorModelOne(model)
      ? missing.filter((capability) => capability !== 'Capability_Solana')
      : missing;

    if (missingForModel.length > 0) {
      throw createHardwareWalletError(
        ErrorCode.DeviceMissingCapability,
        HardwareWalletType.Trezor,
        `Trezor device is missing required capabilities: ${missingForModel.join(
          ', ',
        )}.`,
        { metadata: { capabilities, missingCapabilities: missingForModel } },
      );
    }
  }
}
