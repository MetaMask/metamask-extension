import {
  LEDGER_USB_VENDOR_ID,
  TREZOR_USB_VENDOR_IDS,
} from '../../../shared/constants/hardware-wallets';
import { ENVIRONMENT_TYPE_SIDEPANEL } from '../../../shared/constants/app';
import { getEnvironmentType } from '../../../shared/lib/environment-type';
import { CameraPermissionState } from './constants';
import { HardwareWalletType, HardwareConnectionPermissionState } from './types';

/**
 * Check if WebHID is available in the current browser
 */
export function isWebHidAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.navigator !== 'undefined' &&
    'hid' in window.navigator
  );
}

/**
 * Check if WebUSB is available in the current browser
 */
export function isWebUsbAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.navigator !== 'undefined' &&
    'usb' in window.navigator
  );
}

/**
 * Check if camera APIs are available in the current browser.
 */
export function isCameraAvailable(): boolean {
  if (globalThis.window === undefined) {
    return false;
  }
  const { navigator } = globalThis;
  return (
    navigator.mediaDevices !== undefined &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

/**
 * Query the Permissions API for `camera` and return the live `PermissionStatus` (for `change`
 * listeners). Matches legacy QR `WebcamUtils` behavior: on unsupported APIs or thrown `query`,
 * returns `prompt` with a null status.
 */
export async function queryCameraPermissionWithStatus(): Promise<{
  state: PermissionState;
  permissionStatus: PermissionStatus | null;
}> {
  try {
    const permissionStatus = await globalThis.navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    return {
      state: permissionStatus.state,
      permissionStatus,
    };
  } catch {
    return { state: 'prompt', permissionStatus: null };
  }
}

/** Message for the error thrown by {@link checkCameraPermission} when the probe fails. */
const CAMERA_PERMISSION_PROBE_FAILED_MESSAGE =
  'Unable to determine camera permission state';

/**
 * Shared probe for the browser camera permission. Returns `null` when
 * `permissions.query` throws so callers can map to `Unknown` vs surface an error.
 */
async function queryCameraPermissionDomState(): Promise<PermissionState | null> {
  if (!isCameraAvailable()) {
    return CameraPermissionState.Denied;
  }

  try {
    const { navigator } = globalThis;
    const { permissions } = navigator;
    if (!permissions?.query) {
      return CameraPermissionState.Prompt;
    }

    const result = await permissions.query({
      name: 'camera' as PermissionName,
    });
    return result.state;
  } catch {
    return null;
  }
}

/**
 * Check if a device matches the vendor filters for a specific hardware wallet type
 *
 * @param device - The device to check (HIDDevice or USBDevice)
 * @param walletType - The hardware wallet type to match against
 * @returns true if the device matches the filters for the specified wallet type
 */
function isHardwareWalletDevice(
  device: HIDDevice | USBDevice,
  walletType: HardwareWalletType,
): boolean {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return device.vendorId === Number(LEDGER_USB_VENDOR_ID);
    case HardwareWalletType.Trezor:
      return TREZOR_USB_VENDOR_IDS.some(
        (filter) =>
          device.vendorId === filter.vendorId &&
          device.productId === filter.productId,
      );
    default:
      return false;
  }
}

/**
 * Get the device filters for a specific hardware wallet type
 *
 * @param walletType - The hardware wallet type to get filters for
 * @returns Device filters for WebHID or WebUSB
 */
function getDeviceFilters(
  walletType: HardwareWalletType,
): HIDDeviceFilter[] | USBDeviceFilter[] {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return [{ vendorId: Number(LEDGER_USB_VENDOR_ID) }];
    case HardwareWalletType.Trezor:
      return TREZOR_USB_VENDOR_IDS;
    default:
      return [];
  }
}

/**
 * Check hardware wallet permission based on wallet type
 *
 * Trezor needs no browser permission: the device is owned by Trezor Suite,
 * which the extension reaches through Trezor Connect.
 *
 * @param walletType - The type of hardware wallet (Ledger uses WebHID)
 * @returns Permission state for the specified wallet type
 */
export async function checkHardwareWalletPermission(
  walletType: HardwareWalletType,
): Promise<HardwareConnectionPermissionState> {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return await checkWebHidPermission(walletType);
    case HardwareWalletType.Trezor:
      return HardwareConnectionPermissionState.Granted;
    case HardwareWalletType.Qr:
      return await checkCameraPermissionState();
    default:
      return HardwareConnectionPermissionState.Denied;
  }
}

/**
 * Check camera permission state for hardware-wallet permission UI.
 */
export async function checkCameraPermissionState(): Promise<HardwareConnectionPermissionState> {
  const domState = await queryCameraPermissionDomState();
  if (domState === null) {
    return HardwareConnectionPermissionState.Unknown;
  }

  switch (domState) {
    case CameraPermissionState.Granted:
      return HardwareConnectionPermissionState.Granted;
    case CameraPermissionState.Denied:
      return HardwareConnectionPermissionState.Denied;
    default:
      return HardwareConnectionPermissionState.Prompt;
  }
}

/**
 * Check if WebHID permission is granted by checking for paired devices
 *
 * @param walletType - The hardware wallet type to check for
 */
export async function checkWebHidPermission(
  walletType: HardwareWalletType,
): Promise<HardwareConnectionPermissionState> {
  if (!isWebHidAvailable()) {
    return HardwareConnectionPermissionState.Denied;
  }

  try {
    const devices = await window.navigator.hid.getDevices();

    // Check if any devices matching the wallet type are paired
    const hasDevice = devices.some((device) =>
      isHardwareWalletDevice(device, walletType),
    );

    if (hasDevice) {
      return HardwareConnectionPermissionState.Granted;
    }

    // No paired devices means we need to request permission
    return HardwareConnectionPermissionState.Prompt;
  } catch (error) {
    return HardwareConnectionPermissionState.Unknown;
  }
}

/**
 * Check if WebUSB permission is granted by checking for paired devices
 *
 * @param walletType - The hardware wallet type to check for
 */
export async function checkWebUsbPermission(
  walletType: HardwareWalletType,
): Promise<HardwareConnectionPermissionState> {
  if (!isWebUsbAvailable()) {
    return HardwareConnectionPermissionState.Denied;
  }

  try {
    const devices = await window.navigator.usb.getDevices();

    // Check if any devices matching the wallet type are paired
    const hasDevice = devices.some((device) =>
      isHardwareWalletDevice(device, walletType),
    );

    if (hasDevice) {
      return HardwareConnectionPermissionState.Granted;
    }

    // No paired devices means we need to request permission
    return HardwareConnectionPermissionState.Prompt;
  } catch (error) {
    return HardwareConnectionPermissionState.Unknown;
  }
}

/**
 * Request hardware wallet permission based on wallet type
 *
 * Trezor needs no browser permission: the device is owned by Trezor Suite,
 * which the extension reaches through Trezor Connect.
 *
 * @param walletType - The type of hardware wallet (Ledger uses WebHID)
 * @returns true if permission was granted
 */
export async function requestHardwareWalletPermission(
  walletType: HardwareWalletType,
): Promise<boolean> {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return requestWebHidPermission(walletType);
    case HardwareWalletType.Trezor:
      return true;
    case HardwareWalletType.Qr:
      return requestCameraPermission();
    default:
      return false;
  }
}

/**
 * Opens a temporary video stream for permission or capability checks.
 * Call {@link stopMediaStreamTracks} when finished.
 *
 * @returns Stream from `getUserMedia({ video: true })`.
 * @throws When camera APIs are unavailable or `getUserMedia` rejects (e.g. `NotAllowedError`).
 */
export async function openCameraVideoStream(): Promise<MediaStream> {
  if (!isCameraAvailable()) {
    throw new Error('Camera capture is not available in this context');
  }
  const { navigator } = globalThis;
  return await navigator.mediaDevices.getUserMedia({ video: true });
}

/**
 * Stops every track on a media stream (e.g. after a probe or permission request).
 *
 * @param stream - Stream returned from {@link openCameraVideoStream}.
 */
export function stopMediaStreamTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

/**
 * Request camera permission from the user.
 */
export async function requestCameraPermission(): Promise<boolean> {
  try {
    const stream = await openCameraVideoStream();
    stopMediaStreamTracks(stream);
    return true;
  } catch {
    return false;
  }
}

/**
 * Return browser camera permission state for adapter readiness checks.
 *
 * @throws {Error} When the permission probe fails (equivalent to
 * `HardwareConnectionPermissionState.Unknown` from `checkCameraPermissionState`).
 */
export async function checkCameraPermission(): Promise<PermissionState> {
  const domState = await queryCameraPermissionDomState();
  if (domState === null) {
    throw new Error(CAMERA_PERMISSION_PROBE_FAILED_MESSAGE);
  }
  return domState;
}

/**
 * Canonical WebHID grant entry point: requests permission and returns the
 * granted devices. Must be called from a user gesture (`requestDevice` needs
 * transient activation); the offscreen document sees the grant via
 * `getDevices()` instead.
 *
 * Filters by vendor only, so the picker still matches the device when it
 * re-enumerates with a different productId (e.g. BOLOS vs bootloader).
 *
 * @param walletType - The hardware wallet type to request permission for
 * @returns Granted devices matching `walletType`, or `[]` when unavailable,
 * cancelled, or no matching device is selected.
 */
export async function requestWebHidDevices(
  walletType: HardwareWalletType,
): Promise<HIDDevice[]> {
  if (!isWebHidAvailable()) {
    return [];
  }

  try {
    const devices = await window.navigator.hid.requestDevice({
      filters: getDeviceFilters(walletType) as HIDDeviceFilter[],
    });

    return devices.filter((device) =>
      isHardwareWalletDevice(device, walletType),
    );
  } catch {
    return [];
  }
}

/**
 * Request WebHID permission from the user, showing the browser's device
 * selection dialog.
 *
 * Boolean wrapper over {@link requestWebHidDevices}.
 *
 * @param walletType - The hardware wallet type to request permission for
 */
export async function requestWebHidPermission(
  walletType: HardwareWalletType,
): Promise<boolean> {
  const devices = await requestWebHidDevices(walletType);
  return devices.length > 0;
}

/**
 * Request WebUSB permission from the user
 * This will show the browser's device selection dialog
 *
 * @param walletType - The hardware wallet type to request permission for
 */
export async function requestWebUsbPermission(
  walletType: HardwareWalletType,
): Promise<boolean> {
  if (!isWebUsbAvailable()) {
    return false;
  }

  try {
    const device = await window.navigator.usb.requestDevice({
      filters: getDeviceFilters(walletType) as USBDeviceFilter[],
    });

    const hasDevice = isHardwareWalletDevice(device, walletType);

    return hasDevice;
  } catch {
    return false;
  }
}

/**
 * Get list of connected Ledger devices (WebHID)
 */
export async function getConnectedLedgerDevices(): Promise<HIDDevice[]> {
  if (!isWebHidAvailable()) {
    return [];
  }

  try {
    const devices = await window.navigator.hid.getDevices();
    return devices.filter((device) =>
      isHardwareWalletDevice(device, HardwareWalletType.Ledger),
    );
  } catch (error) {
    return [];
  }
}

/**
 * Get list of connected Trezor devices (WebUSB)
 */
export async function getConnectedTrezorDevices(): Promise<USBDevice[]> {
  if (!isWebUsbAvailable()) {
    return [];
  }

  try {
    const devices = await window.navigator.usb.getDevices();
    return devices.filter((device) =>
      isHardwareWalletDevice(device, HardwareWalletType.Trezor),
    );
  } catch {
    return [];
  }
}

/**
 * Get list of connected devices for a specific hardware wallet type
 *
 * @param walletType - The type of hardware wallet
 * @returns Array of connected devices (HIDDevice[] for Ledger). Always empty
 * for Trezor, whose devices are only visible to Trezor Suite.
 */
export async function getConnectedDevices(
  walletType: HardwareWalletType,
): Promise<HIDDevice[] | USBDevice[]> {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return getConnectedLedgerDevices();
    default:
      return [];
  }
}

/**
 * Subscribe to native WebHID connect/disconnect events
 *
 * @param walletType - The hardware wallet type to filter events for
 * @param onConnect - Callback when a device is connected
 * @param onDisconnect - Callback when a device is disconnected
 * @returns Unsubscribe function to clean up event listeners
 */
export function subscribeToWebHidEvents(
  walletType: HardwareWalletType,
  onConnect: (device: HIDDevice) => void,
  onDisconnect: (device: HIDDevice) => void,
): () => void {
  if (!isWebHidAvailable()) {
    return () => {
      // No-op cleanup
    };
  }

  const handleConnect = (event: HIDConnectionEvent) => {
    // Only notify for devices matching the wallet type
    if (isHardwareWalletDevice(event.device, walletType)) {
      onConnect(event.device);
    }
  };

  const handleDisconnect = (event: HIDConnectionEvent) => {
    // Only notify for devices matching the wallet type
    if (isHardwareWalletDevice(event.device, walletType)) {
      onDisconnect(event.device);
    }
  };

  navigator.hid.addEventListener('connect', handleConnect);
  navigator.hid.addEventListener('disconnect', handleDisconnect);

  // Return cleanup function
  return () => {
    navigator.hid.removeEventListener('connect', handleConnect);
    navigator.hid.removeEventListener('disconnect', handleDisconnect);
  };
}

/**
 * Subscribe to native WebUSB connect/disconnect events
 *
 * @param walletType - The hardware wallet type to filter events for
 * @param onConnect - Synchronous callback when a device is connected; schedule async work inside the callback and attach `.catch()` as needed (no Promise return).
 * @param onDisconnect - Callback when a device is disconnected
 * @returns Unsubscribe function to clean up event listeners
 */
export function subscribeToWebUsbEvents(
  walletType: HardwareWalletType,
  onConnect: (device: USBDevice) => void,
  onDisconnect: (device: USBDevice) => void,
): () => void {
  if (!isWebUsbAvailable()) {
    return () => {
      // No-op cleanup
    };
  }

  const handleConnect = (event: USBConnectionEvent) => {
    // Only notify for devices matching the wallet type
    if (isHardwareWalletDevice(event.device, walletType)) {
      onConnect(event.device);
    }
  };

  const handleDisconnect = (event: USBConnectionEvent) => {
    // Only notify for devices matching the wallet type
    if (isHardwareWalletDevice(event.device, walletType)) {
      onDisconnect(event.device);
    }
  };

  navigator.usb.addEventListener('connect', handleConnect);
  navigator.usb.addEventListener('disconnect', handleDisconnect);

  // Return cleanup function
  return () => {
    navigator.usb.removeEventListener('connect', handleConnect);
    navigator.usb.removeEventListener('disconnect', handleDisconnect);
  };
}

/**
 * Subscribe to hardware wallet connect/disconnect events based on wallet type
 *
 * @param walletType - The type of hardware wallet to subscribe to
 * @param onConnect - Callback for device connection
 * @param onDisconnect - Callback for device disconnection
 * @returns Unsubscribe function to clean up event listeners
 */
export function subscribeToHardwareWalletEvents(
  walletType: HardwareWalletType,
  onConnect: (device: HIDDevice | USBDevice) => void,
  onDisconnect: (device: HIDDevice | USBDevice) => void,
): () => void {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return subscribeToWebHidEvents(walletType, onConnect, onDisconnect);
    default:
      return () => {
        // No-op cleanup
      };
  }
}

/**
 * Returns `true` when the extension is running in an environment where the
 * native browser camera-permission prompt cannot appear (side panel only).
 */
export function isRestrictedCameraEnvironment(): boolean {
  return getEnvironmentType() === ENVIRONMENT_TYPE_SIDEPANEL;
}

/**
 * Opens the current page in a fullscreen tab, preserving the hash route so
 * the user lands on the exact same confirmation / transaction screen.
 *
 * For most flows (e.g. Send) transaction parameters live in background
 * controller state and survive the context switch automatically. Flows whose
 * form data is stored in UI-only Redux (e.g. Swap / Bridge) must supply a
 * `queryString` so the fullscreen tab can restore the values via deep-link
 * query parameters.
 *
 * @param queryString - Optional query string appended to the fullscreen URL.
 */
export function redirectToFullscreen(queryString?: string | null): void {
  const currentUrl = new URL(globalThis.location.href);
  const currentHash = currentUrl.hash;
  const currentRoute = currentHash ? currentHash.substring(1) : null;
  globalThis.platform.openExtensionInBrowser(currentRoute, queryString ?? null);
}

/**
 * Resolves the Continue action within QR recovery flow
 * based on the current camera permission state and the extension environment.
 *
 * @param onRetry - The default retry handler (e.g. calls `ensureDeviceReady`).
 * @param redirectQueryString - Optional query string forwarded to the
 * fullscreen tab so flows with UI-only state (Swap / Bridge) can restore
 * their form parameters via deep-link query params.
 */
export async function handleContinueWithPermissionCheck(
  onRetry: () => Promise<void>,
  redirectQueryString?: string | null,
): Promise<void> {
  let permissionState: PermissionState;
  try {
    permissionState = await checkCameraPermission();
  } catch {
    await onRetry();
    return;
  }

  if (permissionState === CameraPermissionState.Granted) {
    await onRetry();
    return;
  }

  if (permissionState === CameraPermissionState.Prompt) {
    if (isRestrictedCameraEnvironment()) {
      redirectToFullscreen(redirectQueryString);
    } else {
      await onRetry();
    }
  }

  // Permission is still denied — user hasn't changed settings yet.
}
