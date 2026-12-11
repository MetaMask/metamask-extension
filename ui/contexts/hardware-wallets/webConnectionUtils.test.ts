import {
  LEDGER_USB_VENDOR_ID,
  TREZOR_USB_VENDOR_IDS,
} from '../../../shared/constants/hardware-wallets';
import {
  ENVIRONMENT_TYPE_FULLSCREEN,
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
} from '../../../shared/constants/app';
import { getEnvironmentType } from '../../../shared/lib/environment-type';
import { CameraPermissionState } from './constants';
import { HardwareWalletType, HardwareConnectionPermissionState } from './types';
import {
  isWebHidAvailable,
  isWebUsbAvailable,
  isCameraAvailable,
  openCameraVideoStream,
  queryCameraPermissionWithStatus,
  stopMediaStreamTracks,
  checkHardwareWalletPermission,
  checkWebHidPermission,
  checkWebUsbPermission,
  checkCameraPermissionState,
  checkCameraPermission,
  requestHardwareWalletPermission,
  requestWebHidPermission,
  requestWebHidDevices,
  requestWebUsbPermission,
  requestCameraPermission,
  getConnectedLedgerDevices,
  getConnectedTrezorDevices,
  getConnectedDevices,
  subscribeToWebHidEvents,
  subscribeToWebUsbEvents,
  subscribeToHardwareWalletEvents,
  isRestrictedCameraEnvironment,
  redirectToFullscreen,
  handleContinueWithPermissionCheck,
} from './webConnectionUtils';

jest.mock('../../../shared/lib/environment-type', () => ({
  getEnvironmentType: jest.fn(() => 'fullscreen'),
}));
const mockGetEnvironmentType = jest.mocked(getEnvironmentType);

// Default device identifiers for testing
const DEFAULT_LEDGER_VENDOR_ID = Number(LEDGER_USB_VENDOR_ID);
const DEFAULT_TREZOR_VENDOR_ID = TREZOR_USB_VENDOR_IDS[0].vendorId;
const DEFAULT_TREZOR_PRODUCT_ID = TREZOR_USB_VENDOR_IDS[0].productId;

// Mock device interface that allows property assignment
type MockHIDDevice = Partial<HIDDevice> & {
  productId: number;
  vendorId: number;
  productName: string;
  deviceName: string;
  opened: boolean;
};

// Event handler type for mocked addEventListener
type MockEventHandler = (event: { device: HIDDevice | USBDevice }) => void;

describe('webConnectionUtils', () => {
  // Save original navigator and window properties
  let originalNavigatorHid: HID | undefined;
  let originalNavigatorUsb: USB | undefined;
  let originalWindow: Window | undefined;

  // Helper functions for creating mock devices
  const createMockHIDDevice = (
    vendorId?: number,
    productId = 0x0001,
  ): MockHIDDevice =>
    ({
      vendorId: vendorId ?? DEFAULT_LEDGER_VENDOR_ID,
      productId,
      productName: 'Test Device',
      deviceName: 'Test Device',
      opened: true,
    }) as MockHIDDevice;

  const createMockUSBDevice = (vendorId?: number, productId?: number) =>
    ({
      vendorId: vendorId ?? DEFAULT_TREZOR_VENDOR_ID,
      productId: productId ?? DEFAULT_TREZOR_PRODUCT_ID,
      productName: 'Test Device',
      deviceName: 'Test Device',
      opened: true,
    }) as unknown as USBDevice;

  // Helper function to extract event handler from mock
  const getMockEventHandler = (
    mockCalls: [
      string,
      EventListenerOrEventListenerObject | null,
      (boolean | AddEventListenerOptions)?,
    ][],
    eventType: string,
  ): MockEventHandler => {
    const call = mockCalls.find((mockCall) => mockCall[0] === eventType);
    return call?.[1] as unknown as MockEventHandler;
  };

  // Helper function to setup default navigator mock
  const setupDefaultNavigator = () => {
    // Ensure window.navigator exists
    if (!window.navigator) {
      Object.defineProperty(window, 'navigator', {
        value: {},
        writable: true,
        configurable: true,
      });
    }

    // Save originals
    originalNavigatorHid = window.navigator.hid;
    originalNavigatorUsb = window.navigator.usb;

    // Mock HID
    Object.defineProperty(window.navigator, 'hid', {
      value: {
        getDevices: jest.fn(),
        requestDevice: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      },
      configurable: true,
    });

    // Mock USB
    Object.defineProperty(window.navigator, 'usb', {
      value: {
        getDevices: jest.fn(),
        requestDevice: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      },
      configurable: true,
    });

    Object.defineProperty(window.navigator, 'mediaDevices', {
      value: {
        getUserMedia: jest.fn(),
      },
      configurable: true,
    });

    Object.defineProperty(window.navigator, 'permissions', {
      value: {
        query: jest.fn(),
      },
      configurable: true,
    });
  };

  // Helper function to restore navigator
  const restoreNavigator = () => {
    if (window.navigator && typeof window.navigator === 'object') {
      if (originalNavigatorHid !== undefined) {
        try {
          Object.defineProperty(window.navigator, 'hid', {
            value: originalNavigatorHid,
            configurable: true,
          });
        } catch (error) {
          // Ignore errors during restoration
        }
      }
      if (originalNavigatorUsb !== undefined) {
        try {
          Object.defineProperty(window.navigator, 'usb', {
            value: originalNavigatorUsb,
            configurable: true,
          });
        } catch (error) {
          // Ignore errors during restoration
        }
      }
    }
  };

  // Helper functions for window manipulation in tests
  const setupUndefinedWindow = () => {
    originalWindow = global.window;
    delete (globalThis as { window?: Window }).window;
  };

  const restoreWindow = () => {
    if (typeof originalWindow !== 'undefined') {
      (globalThis as { window?: Window }).window = originalWindow;
    }
  };

  // Helper functions to get properly typed mocked navigator objects
  const getMockedHid = (): jest.Mocked<HID> => {
    return window.navigator.hid as jest.Mocked<HID>;
  };

  const getMockedUsb = (): jest.Mocked<USB> => {
    return window.navigator.usb as jest.Mocked<USB>;
  };

  const getMockedMediaDevices = (): {
    getUserMedia: jest.Mock;
  } => {
    return window.navigator.mediaDevices as unknown as {
      getUserMedia: jest.Mock;
    };
  };

  const getMockedPermissions = (): {
    query: jest.Mock;
  } => {
    return window.navigator.permissions as unknown as { query: jest.Mock };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setupDefaultNavigator();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  afterAll(() => {
    restoreNavigator();
  });

  describe('isWebHidAvailable', () => {
    it('returns true when WebHID is available', () => {
      const result = isWebHidAvailable();

      expect(result).toBe(true);
    });

    it('returns false when window is undefined', () => {
      setupUndefinedWindow();

      const result = isWebHidAvailable();

      expect(result).toBe(false);

      restoreWindow();
    });

    it('returns false when navigator is undefined', () => {
      Object.defineProperty(window, 'navigator', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const result = isWebHidAvailable();

      expect(result).toBe(false);
    });

    it('returns false when hid property is not available', () => {
      // Temporarily remove hid property
      const originalHid = window.navigator.hid;
      delete (window.navigator as { hid?: HID }).hid;

      const result = isWebHidAvailable();

      expect(result).toBe(false);

      // Restore hid property
      Object.defineProperty(window.navigator, 'hid', {
        value: originalHid,
        configurable: true,
      });
    });
  });

  describe('isWebUsbAvailable', () => {
    it('returns true when WebUSB is available', () => {
      const result = isWebUsbAvailable();

      expect(result).toBe(true);
    });

    it('returns false when window is undefined', () => {
      setupUndefinedWindow();

      const result = isWebUsbAvailable();

      expect(result).toBe(false);

      restoreWindow();
    });

    it('returns false when navigator is undefined', () => {
      Object.defineProperty(window, 'navigator', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const result = isWebUsbAvailable();

      expect(result).toBe(false);
    });

    it('returns false when usb property is not available', () => {
      // Temporarily remove usb property
      const originalUsb = window.navigator.usb;
      delete (window.navigator as { usb?: USB }).usb;

      const result = isWebUsbAvailable();

      expect(result).toBe(false);

      // Restore usb property
      Object.defineProperty(window.navigator, 'usb', {
        value: originalUsb,
        configurable: true,
      });
    });
  });

  describe('isCameraAvailable', () => {
    it('returns true when camera APIs are available', () => {
      expect(isCameraAvailable()).toBe(true);
    });

    it('returns false when window is undefined', () => {
      setupUndefinedWindow();

      expect(isCameraAvailable()).toBe(false);

      restoreWindow();
    });

    it('returns false when mediaDevices is not available', () => {
      Object.defineProperty(window.navigator, 'mediaDevices', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      expect(isCameraAvailable()).toBe(false);
    });

    it('returns false when getUserMedia is not a function', () => {
      Object.defineProperty(window.navigator, 'mediaDevices', {
        value: {},
        writable: true,
        configurable: true,
      });

      expect(isCameraAvailable()).toBe(false);
    });
  });

  describe('checkHardwareWalletPermission', () => {
    it('returns Granted when Ledger devices are paired', async () => {
      (window.navigator.hid.getDevices as jest.Mock).mockResolvedValue([
        createMockHIDDevice(),
      ]);

      const result = await checkHardwareWalletPermission(
        HardwareWalletType.Ledger,
      );

      expect(result).toBe(HardwareConnectionPermissionState.Granted);
    });

    it('returns Granted for Trezor without checking for paired devices', async () => {
      (window.navigator.usb.getDevices as jest.Mock).mockResolvedValue([]);

      const result = await checkHardwareWalletPermission(
        HardwareWalletType.Trezor,
      );

      expect(result).toBe(HardwareConnectionPermissionState.Granted);
      expect(window.navigator.usb.getDevices).not.toHaveBeenCalled();
    });

    it('returns Denied for unsupported wallet type', async () => {
      const result = await checkHardwareWalletPermission(
        'unsupported' as HardwareWalletType,
      );

      expect(result).toBe(HardwareConnectionPermissionState.Denied);
    });

    it('returns camera permission state for QR wallet type', async () => {
      getMockedPermissions().query.mockResolvedValue({
        state: CameraPermissionState.Granted,
      });

      const result = await checkHardwareWalletPermission(HardwareWalletType.Qr);

      expect(result).toBe(HardwareConnectionPermissionState.Granted);
    });
  });

  describe('queryCameraPermissionWithStatus', () => {
    it('returns state and permissionStatus when supported', async () => {
      const permissionStatus = { state: 'denied' as PermissionState };
      getMockedPermissions().query.mockResolvedValue(permissionStatus);

      await expect(queryCameraPermissionWithStatus()).resolves.toStrictEqual({
        state: 'denied',
        permissionStatus,
      });
    });

    it('falls back to prompt when query throws', async () => {
      getMockedPermissions().query.mockRejectedValue(new Error('unsupported'));

      await expect(queryCameraPermissionWithStatus()).resolves.toStrictEqual({
        state: 'prompt',
        permissionStatus: null,
      });
    });
  });

  describe('openCameraVideoStream', () => {
    it('throws when camera APIs are unavailable', async () => {
      Object.defineProperty(window.navigator, 'mediaDevices', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      await expect(openCameraVideoStream()).rejects.toThrow(
        'Camera capture is not available in this context',
      );
    });

    it('returns the stream from getUserMedia', async () => {
      const mockStream = { getTracks: () => [] } as unknown as MediaStream;
      getMockedMediaDevices().getUserMedia.mockResolvedValue(mockStream);

      await expect(openCameraVideoStream()).resolves.toBe(mockStream);
      expect(getMockedMediaDevices().getUserMedia).toHaveBeenCalledWith({
        video: true,
      });
    });
  });

  describe('stopMediaStreamTracks', () => {
    it('stops every track', () => {
      const stop = jest.fn();
      stopMediaStreamTracks({
        getTracks: () => [{ stop }],
      } as unknown as MediaStream);
      expect(stop).toHaveBeenCalledTimes(1);
    });
  });

  describe('camera permission helpers', () => {
    it('checkCameraPermissionState returns Granted when camera permission is granted', async () => {
      getMockedPermissions().query.mockResolvedValue({
        state: CameraPermissionState.Granted,
      });

      await expect(checkCameraPermissionState()).resolves.toBe(
        HardwareConnectionPermissionState.Granted,
      );
    });

    it('checkCameraPermissionState returns Denied when camera permission is denied', async () => {
      getMockedPermissions().query.mockResolvedValue({
        state: CameraPermissionState.Denied,
      });

      await expect(checkCameraPermissionState()).resolves.toBe(
        HardwareConnectionPermissionState.Denied,
      );
    });

    it('checkCameraPermissionState returns Prompt when permission state is prompt', async () => {
      getMockedPermissions().query.mockResolvedValue({
        state: CameraPermissionState.Prompt,
      });

      await expect(checkCameraPermissionState()).resolves.toBe(
        HardwareConnectionPermissionState.Prompt,
      );
    });

    it('checkCameraPermission returns prompt when permissions API is unavailable', async () => {
      // Camera capture APIs must remain available; otherwise isCameraAvailable() short-circuits
      // to denied and this test would not exercise the permissions branch.
      expect(isCameraAvailable()).toBe(true);

      Object.defineProperty(window.navigator, 'permissions', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      await expect(checkCameraPermission()).resolves.toBe(
        CameraPermissionState.Prompt,
      );
    });

    it('checkCameraPermission returns prompt when permissions.query is missing', async () => {
      expect(isCameraAvailable()).toBe(true);

      Object.defineProperty(window.navigator, 'permissions', {
        value: {},
        writable: true,
        configurable: true,
      });

      await expect(checkCameraPermission()).resolves.toBe(
        CameraPermissionState.Prompt,
      );
    });

    it('checkCameraPermission returns denied when camera APIs are unavailable', async () => {
      Object.defineProperty(window.navigator, 'mediaDevices', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      expect(isCameraAvailable()).toBe(false);

      await expect(checkCameraPermission()).resolves.toBe(
        CameraPermissionState.Denied,
      );
    });

    it('checkCameraPermissionState returns Unknown when permissions.query rejects', async () => {
      getMockedPermissions().query.mockRejectedValue(new Error('query failed'));

      await expect(checkCameraPermissionState()).resolves.toBe(
        HardwareConnectionPermissionState.Unknown,
      );
    });

    it('checkCameraPermission rejects when permissions.query rejects', async () => {
      getMockedPermissions().query.mockRejectedValue(new Error('query failed'));

      await expect(checkCameraPermission()).rejects.toThrow(
        'Unable to determine camera permission state',
      );
    });

    it('requestCameraPermission returns true and closes stream tracks on success', async () => {
      const stop = jest.fn();
      const mockTrack = { stop } as unknown as MediaStreamTrack;
      getMockedMediaDevices().getUserMedia.mockResolvedValue({
        getTracks: () => [mockTrack],
      });

      await expect(requestCameraPermission()).resolves.toBe(true);
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it('requestCameraPermission returns false when user denies camera access', async () => {
      getMockedMediaDevices().getUserMedia.mockRejectedValue(
        new Error('Permission denied'),
      );

      await expect(requestCameraPermission()).resolves.toBe(false);
    });

    it('requestCameraPermission returns false when camera APIs are unavailable', async () => {
      Object.defineProperty(window.navigator, 'mediaDevices', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      await expect(requestCameraPermission()).resolves.toBe(false);
    });
  });

  describe('checkWebHidPermission', () => {
    it('returns Granted when paired Ledger devices exist', async () => {
      (window.navigator.hid.getDevices as jest.Mock).mockResolvedValue([
        createMockHIDDevice(),
      ]);

      const result = await checkWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(HardwareConnectionPermissionState.Granted);
      expect(window.navigator.hid.getDevices).toHaveBeenCalled();
    });

    it('returns Prompt when no paired Ledger devices exist', async () => {
      (window.navigator.hid.getDevices as jest.Mock).mockResolvedValue([]);

      const result = await checkWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(HardwareConnectionPermissionState.Prompt);
      expect(window.navigator.hid.getDevices).toHaveBeenCalled();
    });

    it('returns Prompt when paired devices exist but are not Ledger', async () => {
      getMockedHid().getDevices.mockResolvedValue([
        createMockHIDDevice(0x1234) as HIDDevice, // Wrong vendor ID
      ]);

      const result = await checkWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(HardwareConnectionPermissionState.Prompt);
      expect(getMockedHid().getDevices).toHaveBeenCalled();
    });

    it('returns Denied when WebHID is not available', async () => {
      // Temporarily remove hid property
      const originalHid = window.navigator.hid;
      delete (window.navigator as { hid?: HID }).hid;

      const result = await checkWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(HardwareConnectionPermissionState.Denied);

      // Restore hid property
      Object.defineProperty(window.navigator, 'hid', {
        value: originalHid,
        configurable: true,
      });
    });

    it('returns Unknown when getDevices throws error', async () => {
      const error = new Error('Permission denied');
      getMockedHid().getDevices.mockRejectedValue(error);

      const result = await checkWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(HardwareConnectionPermissionState.Unknown);
    });
  });

  describe('checkWebUsbPermission', () => {
    it('returns Granted when paired Trezor devices exist', async () => {
      getMockedUsb().getDevices.mockResolvedValue([createMockUSBDevice()]);

      const result = await checkWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(HardwareConnectionPermissionState.Granted);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('returns Prompt when no paired Trezor devices exist', async () => {
      getMockedUsb().getDevices.mockResolvedValue([]);

      const result = await checkWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(HardwareConnectionPermissionState.Prompt);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('returns Prompt when paired devices exist but are not Trezor', async () => {
      getMockedUsb().getDevices.mockResolvedValue([
        createMockUSBDevice(0x1234), // Wrong vendor ID
      ]);

      const result = await checkWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(HardwareConnectionPermissionState.Prompt);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('returns Denied when WebUSB is not available', async () => {
      // Temporarily remove usb property
      const originalUsb = window.navigator.usb;
      delete (window.navigator as { usb?: USB }).usb;

      const result = await checkWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(HardwareConnectionPermissionState.Denied);

      // Restore usb property
      Object.defineProperty(window.navigator, 'usb', {
        value: originalUsb,
        configurable: true,
      });
    });

    it('returns Unknown when getDevices throws error', async () => {
      const error = new Error('Permission denied');
      getMockedUsb().getDevices.mockRejectedValue(error);

      const result = await checkWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(HardwareConnectionPermissionState.Unknown);
    });
  });

  describe('requestHardwareWalletPermission', () => {
    it('returns true when user selects Ledger device', async () => {
      const mockDevice = createMockHIDDevice() as HIDDevice;
      (window.navigator.hid.requestDevice as jest.Mock).mockResolvedValue([
        mockDevice,
      ]);

      const result = await requestHardwareWalletPermission(
        HardwareWalletType.Ledger,
      );

      expect(result).toBe(true);
    });

    it('returns true for Trezor without prompting for a device', async () => {
      const result = await requestHardwareWalletPermission(
        HardwareWalletType.Trezor,
      );

      expect(result).toBe(true);
      expect(window.navigator.usb.requestDevice).not.toHaveBeenCalled();
    });

    it('returns false for unsupported wallet type', async () => {
      const result = await requestHardwareWalletPermission(
        'unsupported' as HardwareWalletType,
      );

      expect(result).toBe(false);
    });

    it('returns true when camera permission is granted for QR wallet type', async () => {
      getMockedMediaDevices().getUserMedia.mockResolvedValue({
        getTracks: () => [],
      });

      const result = await requestHardwareWalletPermission(
        HardwareWalletType.Qr,
      );

      expect(result).toBe(true);
    });
  });

  describe('requestWebHidPermission', () => {
    it('returns true when user selects Ledger device', async () => {
      const mockDevice = createMockHIDDevice() as HIDDevice;
      getMockedHid().requestDevice.mockResolvedValue([mockDevice]);

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(true);
      expect(getMockedHid().requestDevice).toHaveBeenCalledWith({
        filters: [{ vendorId: Number(LEDGER_USB_VENDOR_ID) }],
      });
    });

    it('returns false when user selects non-Ledger device', async () => {
      const mockDevice = createMockHIDDevice(0x1234) as HIDDevice; // Wrong vendor ID
      getMockedHid().requestDevice.mockResolvedValue([mockDevice]);

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(false);
      expect(getMockedHid().requestDevice).toHaveBeenCalledWith({
        filters: [{ vendorId: Number(LEDGER_USB_VENDOR_ID) }],
      });
    });

    it('returns false when user cancels dialog', async () => {
      const error = new Error('User cancelled the requestDevice() chooser.');
      getMockedHid().requestDevice.mockRejectedValue(error);

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(false);
    });

    it('returns false when user denies permission', async () => {
      const error = new Error('Permission denied');
      getMockedHid().requestDevice.mockRejectedValue(error);

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(false);
    });

    it('returns false and logs error when requestDevice throws non-user-cancellation error', async () => {
      const error = new Error('Unexpected error');
      getMockedHid().requestDevice.mockRejectedValue(error);

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(false);
    });

    it('returns false when WebHID is not available', async () => {
      Object.defineProperty(window.navigator, 'hid', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(false);
    });
  });

  describe('requestWebHidDevices', () => {
    it('returns the granted Ledger devices', async () => {
      const mockDevice = createMockHIDDevice() as HIDDevice;
      getMockedHid().requestDevice.mockResolvedValue([mockDevice]);

      const devices = await requestWebHidDevices(HardwareWalletType.Ledger);

      expect(devices).toEqual([mockDevice]);
      expect(getMockedHid().requestDevice).toHaveBeenCalledWith({
        filters: [{ vendorId: Number(LEDGER_USB_VENDOR_ID) }],
      });
    });

    it('filters out granted devices that do not match the wallet type', async () => {
      const ledgerDevice = createMockHIDDevice() as HIDDevice;
      const otherDevice = createMockHIDDevice(0x1234) as HIDDevice;
      getMockedHid().requestDevice.mockResolvedValue([
        ledgerDevice,
        otherDevice,
      ]);

      const devices = await requestWebHidDevices(HardwareWalletType.Ledger);

      expect(devices).toEqual([ledgerDevice]);
    });

    it('returns an empty array when the user cancels the picker', async () => {
      getMockedHid().requestDevice.mockRejectedValue(
        new Error('User cancelled the requestDevice() chooser.'),
      );

      await expect(
        requestWebHidDevices(HardwareWalletType.Ledger),
      ).resolves.toEqual([]);
    });

    it('returns an empty array when WebHID is not available', async () => {
      const originalHid = window.navigator.hid;
      const { requestDevice } = getMockedHid();
      delete (window.navigator as { hid?: HID }).hid;

      await expect(
        requestWebHidDevices(HardwareWalletType.Ledger),
      ).resolves.toEqual([]);
      expect(requestDevice).not.toHaveBeenCalled();

      Object.defineProperty(window.navigator, 'hid', {
        value: originalHid,
        configurable: true,
      });
    });
  });

  describe('requestWebUsbPermission', () => {
    it('returns true when user selects Trezor device', async () => {
      const mockDevice = createMockUSBDevice();
      getMockedUsb().requestDevice.mockResolvedValue(mockDevice);

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(true);
      expect(getMockedUsb().requestDevice).toHaveBeenCalledWith({
        filters: TREZOR_USB_VENDOR_IDS,
      });
    });

    it('returns false when user selects non-Trezor device', async () => {
      const mockDevice = createMockUSBDevice(0x1234); // Wrong vendor ID
      getMockedUsb().requestDevice.mockResolvedValue(mockDevice);

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(false);
      expect(getMockedUsb().requestDevice).toHaveBeenCalledWith({
        filters: TREZOR_USB_VENDOR_IDS,
      });
    });

    it('returns false when user cancels dialog', async () => {
      const error = new Error('User cancelled the requestDevice() chooser.');
      getMockedUsb().requestDevice.mockRejectedValue(error);

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(false);
    });

    it('returns false when user denies permission', async () => {
      const error = new Error('Permission denied');
      getMockedUsb().requestDevice.mockRejectedValue(error);

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(false);
    });

    it('returns false and logs error when requestDevice throws non-user-cancellation error', async () => {
      const error = new Error('Unexpected error');
      getMockedUsb().requestDevice.mockRejectedValue(error);

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(false);
    });

    it('returns false when WebUSB is not available', async () => {
      Object.defineProperty(window.navigator, 'usb', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(false);
    });
  });

  describe('getConnectedLedgerDevices', () => {
    it('returns filtered Ledger devices from getDevices', async () => {
      const ledgerDevice = createMockHIDDevice() as HIDDevice;
      const otherDevice = createMockHIDDevice(0x1234) as HIDDevice;
      getMockedHid().getDevices.mockResolvedValue([ledgerDevice, otherDevice]);

      const result = await getConnectedLedgerDevices();

      expect(result).toEqual([ledgerDevice]);
      expect(getMockedHid().getDevices).toHaveBeenCalled();
    });

    it('returns empty array when no Ledger devices are connected', async () => {
      getMockedHid().getDevices.mockResolvedValue([]);

      const result = await getConnectedLedgerDevices();

      expect(result).toEqual([]);
      expect(getMockedHid().getDevices).toHaveBeenCalled();
    });

    it('returns empty array when WebHID is not available', async () => {
      Object.defineProperty(window.navigator, 'hid', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const result = await getConnectedLedgerDevices();

      expect(result).toEqual([]);
    });

    it('returns empty array and logs error when getDevices throws', async () => {
      const error = new Error('Device access error');
      getMockedHid().getDevices.mockRejectedValue(error);

      const result = await getConnectedLedgerDevices();

      expect(result).toEqual([]);
    });
  });

  describe('getConnectedTrezorDevices', () => {
    it('returns filtered Trezor devices from getDevices', async () => {
      const trezorDevice = createMockUSBDevice();
      const otherDevice = createMockUSBDevice(0x1234);
      getMockedUsb().getDevices.mockResolvedValue([trezorDevice, otherDevice]);

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([trezorDevice]);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('returns empty array when no Trezor devices are connected', async () => {
      getMockedUsb().getDevices.mockResolvedValue([]);

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([]);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('returns empty array when WebUSB is not available', async () => {
      Object.defineProperty(window.navigator, 'usb', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([]);
    });

    it('returns empty array and logs error when getDevices throws', async () => {
      const error = new Error('Device access error');
      getMockedUsb().getDevices.mockRejectedValue(error);

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([]);
    });
  });

  describe('getConnectedDevices', () => {
    it('returns Ledger devices for Ledger wallet type', async () => {
      const ledgerDevice = createMockHIDDevice();
      (window.navigator.hid.getDevices as jest.Mock).mockResolvedValue([
        ledgerDevice,
      ]);

      const result = await getConnectedDevices(HardwareWalletType.Ledger);

      expect(result).toEqual([ledgerDevice]);
    });

    it('returns no devices for Trezor wallet type', async () => {
      const trezorDevice = createMockUSBDevice();
      (window.navigator.usb.getDevices as jest.Mock).mockResolvedValue([
        trezorDevice,
      ]);

      const result = await getConnectedDevices(HardwareWalletType.Trezor);

      expect(result).toEqual([]);
    });

    it('returns empty array for unsupported wallet type', async () => {
      const result = await getConnectedDevices(
        'unsupported' as HardwareWalletType,
      );

      expect(result).toEqual([]);
    });
  });

  describe('subscribeToWebHidEvents', () => {
    let mockOnConnect: jest.Mock;
    let mockOnDisconnect: jest.Mock;
    let unsubscribe: () => void;

    beforeEach(() => {
      mockOnConnect = jest.fn();
      mockOnDisconnect = jest.fn();
    });

    afterEach(() => {
      if (unsubscribe) {
        unsubscribe();
      }
    });

    it('returns unsubscribe function when WebHID is available', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );

      expect(typeof unsubscribe).toBe('function');
      expect(getMockedHid().addEventListener).toHaveBeenCalledWith(
        'connect',
        expect.any(Function),
      );
      expect(getMockedHid().addEventListener).toHaveBeenCalledWith(
        'disconnect',
        expect.any(Function),
      );
    });

    it('calls onConnect callback when Ledger device connects', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );
      const ledgerDevice = createMockHIDDevice() as HIDDevice;

      // Get the connect event handler that was registered
      const connectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'connect',
      );

      // Simulate a connect event
      connectHandler({ device: ledgerDevice });

      expect(mockOnConnect).toHaveBeenCalledWith(ledgerDevice);
      expect(mockOnConnect).toHaveBeenCalledTimes(1);
    });

    it('ignores non-Ledger devices on connect', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );
      const nonLedgerDevice = createMockHIDDevice(0x1234) as HIDDevice;

      const connectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'connect',
      );

      connectHandler({ device: nonLedgerDevice });

      expect(mockOnConnect).not.toHaveBeenCalled();
    });

    it('calls onDisconnect callback when Ledger device disconnects', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );
      const ledgerDevice = createMockHIDDevice() as HIDDevice;

      const disconnectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'disconnect',
      );

      disconnectHandler({ device: ledgerDevice });

      expect(mockOnDisconnect).toHaveBeenCalledWith(ledgerDevice);
      expect(mockOnDisconnect).toHaveBeenCalledTimes(1);
    });

    it('ignores non-Ledger devices on disconnect', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );
      const nonLedgerDevice = createMockHIDDevice(0x1234) as HIDDevice;

      const disconnectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'disconnect',
      );

      disconnectHandler({ device: nonLedgerDevice });

      expect(mockOnDisconnect).not.toHaveBeenCalled();
    });

    it('handles multiple Ledger devices correctly', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );
      const ledgerDevice1 = createMockHIDDevice(
        DEFAULT_LEDGER_VENDOR_ID,
        0x0001,
      ) as HIDDevice;
      const ledgerDevice2 = createMockHIDDevice(
        DEFAULT_LEDGER_VENDOR_ID,
        0x0002,
      ) as HIDDevice;

      const connectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'connect',
      );

      connectHandler({ device: ledgerDevice1 });
      connectHandler({ device: ledgerDevice2 });

      expect(mockOnConnect).toHaveBeenCalledWith(ledgerDevice1);
      expect(mockOnConnect).toHaveBeenCalledWith(ledgerDevice2);
      expect(mockOnConnect).toHaveBeenCalledTimes(2);
    });

    it('returns no-op function when WebHID is not available', () => {
      // Temporarily remove hid property
      const originalHid = window.navigator.hid;
      delete (window.navigator as { hid?: HID }).hid;

      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );

      expect(typeof unsubscribe).toBe('function');

      // Should not have called addEventListener since HID is not available
      expect(
        (originalHid as jest.Mocked<HID>).addEventListener,
      ).not.toHaveBeenCalled();

      // Restore hid property
      Object.defineProperty(window.navigator, 'hid', {
        value: originalHid,
        configurable: true,
      });
    });

    it('unsubscribes by removing event listeners', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );

      unsubscribe();

      expect(getMockedHid().removeEventListener).toHaveBeenCalledWith(
        'connect',
        expect.any(Function),
      );
      expect(getMockedHid().removeEventListener).toHaveBeenCalledWith(
        'disconnect',
        expect.any(Function),
      );
    });

    it('unsubscribe removes the correct event listeners', () => {
      unsubscribe = subscribeToWebHidEvents(
        HardwareWalletType.Ledger,
        mockOnConnect,
        mockOnDisconnect,
      );

      // Get the handlers that were added
      const connectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'connect',
      );
      const disconnectHandler = getMockEventHandler(
        getMockedHid().addEventListener.mock.calls,
        'disconnect',
      );

      unsubscribe();

      // Verify that removeEventListener was called with the same handlers
      expect(getMockedHid().removeEventListener).toHaveBeenCalledWith(
        'connect',
        connectHandler,
      );
      expect(getMockedHid().removeEventListener).toHaveBeenCalledWith(
        'disconnect',
        disconnectHandler,
      );
    });
  });

  describe('subscribeToWebUsbEvents', () => {
    let mockOnConnect: jest.Mock;
    let mockOnDisconnect: jest.Mock;
    let unsubscribe: () => void;

    beforeEach(() => {
      mockOnConnect = jest.fn();
      mockOnDisconnect = jest.fn();
    });

    afterEach(() => {
      if (unsubscribe) {
        unsubscribe();
      }
    });

    it('returns unsubscribe function when WebUSB is available', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );

      expect(typeof unsubscribe).toBe('function');
      expect(getMockedUsb().addEventListener).toHaveBeenCalledWith(
        'connect',
        expect.any(Function),
      );
      expect(getMockedUsb().addEventListener).toHaveBeenCalledWith(
        'disconnect',
        expect.any(Function),
      );
    });

    it('calls onConnect callback when Trezor device connects', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );
      const trezorDevice = createMockUSBDevice() as USBDevice;

      const connectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'connect',
      );

      connectHandler({ device: trezorDevice });

      expect(mockOnConnect).toHaveBeenCalledWith(trezorDevice);
      expect(mockOnConnect).toHaveBeenCalledTimes(1);
    });

    it('propagates synchronous errors from onConnect', () => {
      const thrownError = new Error('connect failed');
      mockOnConnect.mockImplementation(() => {
        throw thrownError;
      });

      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );
      const trezorDevice = createMockUSBDevice() as USBDevice;

      const connectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'connect',
      );

      expect(() => connectHandler({ device: trezorDevice })).toThrow(
        thrownError,
      );
      expect(mockOnConnect).toHaveBeenCalledWith(trezorDevice);
    });

    it('ignores non-Trezor devices on connect', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );
      const nonTrezorDevice = createMockUSBDevice(0x1234);

      const connectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'connect',
      );

      connectHandler({ device: nonTrezorDevice });

      expect(mockOnConnect).not.toHaveBeenCalled();
    });

    it('calls onDisconnect callback when Trezor device disconnects', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );
      const trezorDevice = createMockUSBDevice() as USBDevice;

      const disconnectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'disconnect',
      );

      disconnectHandler({ device: trezorDevice });

      expect(mockOnDisconnect).toHaveBeenCalledWith(trezorDevice);
      expect(mockOnDisconnect).toHaveBeenCalledTimes(1);
    });

    it('ignores non-Trezor devices on disconnect', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );
      const nonTrezorDevice = createMockUSBDevice(0x1234);

      const disconnectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'disconnect',
      );

      disconnectHandler({ device: nonTrezorDevice });

      expect(mockOnDisconnect).not.toHaveBeenCalled();
    });

    it('handles multiple Trezor devices correctly', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );
      const trezorDevice1 = createMockUSBDevice();
      const trezorDevice2 = createMockUSBDevice(
        TREZOR_USB_VENDOR_IDS[1].vendorId,
        TREZOR_USB_VENDOR_IDS[1].productId,
      );

      const connectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'connect',
      );

      connectHandler({ device: trezorDevice1 });
      connectHandler({ device: trezorDevice2 });

      expect(mockOnConnect).toHaveBeenCalledWith(trezorDevice1);
      expect(mockOnConnect).toHaveBeenCalledWith(trezorDevice2);
      expect(mockOnConnect).toHaveBeenCalledTimes(2);
    });

    it('returns no-op function when WebUSB is not available', () => {
      // Temporarily remove usb property
      const originalUsb = window.navigator.usb;
      delete (window.navigator as { usb?: USB }).usb;

      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );

      expect(typeof unsubscribe).toBe('function');

      // Should not have called addEventListener since USB is not available
      expect(
        (originalUsb as jest.Mocked<USB>).addEventListener,
      ).not.toHaveBeenCalled();

      // Restore usb property
      Object.defineProperty(window.navigator, 'usb', {
        value: originalUsb,
        configurable: true,
      });
    });

    it('unsubscribes by removing event listeners', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );

      unsubscribe();

      expect(getMockedUsb().removeEventListener).toHaveBeenCalledWith(
        'connect',
        expect.any(Function),
      );
      expect(getMockedUsb().removeEventListener).toHaveBeenCalledWith(
        'disconnect',
        expect.any(Function),
      );
    });

    it('unsubscribe removes the correct event listeners', () => {
      unsubscribe = subscribeToWebUsbEvents(
        HardwareWalletType.Trezor,
        mockOnConnect,
        mockOnDisconnect,
      );

      const connectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'connect',
      );
      const disconnectHandler = getMockEventHandler(
        getMockedUsb().addEventListener.mock.calls,
        'disconnect',
      );

      unsubscribe();

      expect(getMockedUsb().removeEventListener).toHaveBeenCalledWith(
        'connect',
        connectHandler,
      );
      expect(getMockedUsb().removeEventListener).toHaveBeenCalledWith(
        'disconnect',
        disconnectHandler,
      );
    });
  });

  describe('subscribeToHardwareWalletEvents', () => {
    it('returns a no-op unsubscribe for Trezor wallet type', () => {
      const unsubscribe = subscribeToHardwareWalletEvents(
        HardwareWalletType.Trezor,
        jest.fn(),
        jest.fn(),
      );

      expect(() => unsubscribe()).not.toThrow();
      expect(getMockedUsb().addEventListener).not.toHaveBeenCalled();
    });

    it('returns a no-op unsubscribe for QR wallet type', () => {
      const mockOnConnect = jest.fn();
      const mockOnDisconnect = jest.fn();

      const unsubscribe = subscribeToHardwareWalletEvents(
        HardwareWalletType.Qr,
        mockOnConnect,
        mockOnDisconnect,
      );

      expect(typeof unsubscribe).toBe('function');
      expect(() => unsubscribe()).not.toThrow();
      expect(getMockedHid().addEventListener).not.toHaveBeenCalled();
      expect(getMockedUsb().addEventListener).not.toHaveBeenCalled();
    });
  });

  describe('getConnectedLedgerDevices', () => {
    it('filters Ledger devices correctly in getConnectedLedgerDevices', async () => {
      const ledgerDevice = createMockHIDDevice() as HIDDevice;
      const nonLedgerDevice = createMockHIDDevice(0x1234) as HIDDevice;
      const anotherLedgerDevice = createMockHIDDevice(
        Number(LEDGER_USB_VENDOR_ID),
        0x0002,
      ) as HIDDevice;
      getMockedHid().getDevices.mockResolvedValue([
        ledgerDevice,
        nonLedgerDevice,
        anotherLedgerDevice,
      ]);

      const result = await getConnectedLedgerDevices();

      expect(result).toEqual([ledgerDevice, anotherLedgerDevice]);
      expect(getMockedHid().getDevices).toHaveBeenCalled();
    });

    it('filters Trezor devices correctly in getConnectedTrezorDevices', async () => {
      const trezorDevice1 = createMockUSBDevice();
      const trezorDevice2 = createMockUSBDevice(
        TREZOR_USB_VENDOR_IDS[1].vendorId,
        TREZOR_USB_VENDOR_IDS[1].productId,
      );
      const nonTrezorDevice = createMockUSBDevice(0x1234);
      getMockedUsb().getDevices.mockResolvedValue([
        trezorDevice1,
        nonTrezorDevice,
        trezorDevice2,
      ]);

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([trezorDevice1, trezorDevice2]);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('matches Trezor devices with correct vendor and product IDs', async () => {
      // Test multiple Trezor models
      const trezorOne = createMockUSBDevice();
      const trezorT = createMockUSBDevice(
        TREZOR_USB_VENDOR_IDS[1].vendorId,
        TREZOR_USB_VENDOR_IDS[1].productId,
      );

      getMockedUsb().getDevices.mockResolvedValue([trezorOne, trezorT]);

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([trezorOne, trezorT]);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });

    it('rejects Trezor devices with matching vendor but wrong product ID', async () => {
      const fakeTrezorDevice = createMockUSBDevice(
        TREZOR_USB_VENDOR_IDS[0].vendorId,
        0x9999, // Wrong product ID
      );
      getMockedUsb().getDevices.mockResolvedValue([fakeTrezorDevice]);

      const result = await getConnectedTrezorDevices();

      expect(result).toEqual([]);
      expect(getMockedUsb().getDevices).toHaveBeenCalled();
    });
  });

  describe('requestWebHidPermission - additional error handling', () => {
    it('handles error message with "denied" substring', async () => {
      const error = new Error('Permission request was denied by user');
      getMockedHid().requestDevice.mockRejectedValue(error);

      const result = await requestWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(false);
    });

    it('handles various cancellation error message formats', async () => {
      const cancellationMessages = [
        'User cancelled the requestDevice() chooser.',
        'The user cancelled the dialog',
        'Request cancelled',
        'cancelled',
      ];

      for (const message of cancellationMessages) {
        const error = new Error(message);
        getMockedHid().requestDevice.mockRejectedValue(error);

        const result = await requestWebHidPermission(HardwareWalletType.Ledger);

        expect(result).toBe(false);
      }
    });
  });

  describe('requestWebUsbPermission - additional error handling', () => {
    it('handles error message with "denied" substring', async () => {
      const error = new Error('Permission request was denied by user');
      getMockedUsb().requestDevice.mockRejectedValue(error);

      const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(false);
    });

    it('handles various cancellation error message formats', async () => {
      const cancellationMessages = [
        'User cancelled the requestDevice() chooser.',
        'The user cancelled the dialog',
        'Request cancelled',
        'cancelled',
      ];

      for (const message of cancellationMessages) {
        const error = new Error(message);
        getMockedUsb().requestDevice.mockRejectedValue(error);

        const result = await requestWebUsbPermission(HardwareWalletType.Trezor);

        expect(result).toBe(false);
      }
    });
  });

  describe('edge cases and additional coverage', () => {
    it('handles multiple Ledger devices with different product IDs', async () => {
      const ledgerDevice1 = createMockHIDDevice(undefined, 0x0001) as HIDDevice;
      const ledgerDevice2 = createMockHIDDevice(undefined, 0x0002) as HIDDevice;
      const ledgerDevice3 = createMockHIDDevice(undefined, 0x0003) as HIDDevice;
      getMockedHid().getDevices.mockResolvedValue([
        ledgerDevice1,
        ledgerDevice2,
        ledgerDevice3,
      ]);

      const result = await getConnectedLedgerDevices();

      expect(result).toEqual([ledgerDevice1, ledgerDevice2, ledgerDevice3]);
      expect(result).toHaveLength(3);
    });

    it('handles empty device arrays gracefully', async () => {
      getMockedHid().getDevices.mockResolvedValue([]);
      getMockedUsb().getDevices.mockResolvedValue([]);

      const ledgerResult = await getConnectedLedgerDevices();
      const trezorResult = await getConnectedTrezorDevices();

      expect(ledgerResult).toEqual([]);
      expect(trezorResult).toEqual([]);
    });

    it('handles mixed device arrays with multiple vendors', async () => {
      const devices = [
        createMockHIDDevice() as HIDDevice,
        createMockHIDDevice(0x05ac) as HIDDevice, // invalid vendor ID
        createMockHIDDevice(0x04b8) as HIDDevice, // invalid vendor ID
        createMockHIDDevice(0x046d) as HIDDevice, // invalid vendor ID
      ];
      getMockedHid().getDevices.mockResolvedValue(devices);

      const result = await getConnectedLedgerDevices();

      expect(result).toHaveLength(1);
      expect(result[0].vendorId).toBe(Number(LEDGER_USB_VENDOR_ID));
    });

    it('checkWebHidPermission returns Prompt when mixed devices exist but no Ledger', async () => {
      const nonLedgerDevices = [
        createMockHIDDevice(0x05ac) as HIDDevice, // invalid vendor ID
        createMockHIDDevice(0x04b8) as HIDDevice, // invalid vendor ID
      ];
      getMockedHid().getDevices.mockResolvedValue(nonLedgerDevices);

      const result = await checkWebHidPermission(HardwareWalletType.Ledger);

      expect(result).toBe(HardwareConnectionPermissionState.Prompt);
    });

    it('checkWebUsbPermission returns Prompt when mixed devices exist but no Trezor', async () => {
      const nonTrezorDevices = [
        createMockUSBDevice(0x05ac), // invalid vendor ID
        createMockUSBDevice(0x04b8), // invalid vendor ID
      ];
      getMockedUsb().getDevices.mockResolvedValue(nonTrezorDevices);

      const result = await checkWebUsbPermission(HardwareWalletType.Trezor);

      expect(result).toBe(HardwareConnectionPermissionState.Prompt);
    });
  });

  describe('camera environment and fullscreen redirect utilities', () => {
    describe('isRestrictedCameraEnvironment', () => {
      it('returns true for side panel', () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        expect(isRestrictedCameraEnvironment()).toBe(true);
      });

      it('returns false for popup', () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_POPUP);
        expect(isRestrictedCameraEnvironment()).toBe(false);
      });

      it('returns false for fullscreen', () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_FULLSCREEN);
        expect(isRestrictedCameraEnvironment()).toBe(false);
      });
    });

    describe('redirectToFullscreen', () => {
      let mockOpenExtensionInBrowser: jest.Mock;
      let originalLocation: Location;

      beforeEach(() => {
        mockOpenExtensionInBrowser = jest.fn();
        (globalThis as Record<string, unknown>).platform = {
          ...globalThis.platform,
          openExtensionInBrowser: mockOpenExtensionInBrowser,
        };
        originalLocation = globalThis.location;
      });

      afterEach(() => {
        Object.defineProperty(globalThis, 'location', {
          value: originalLocation,
          writable: true,
        });
      });

      it('opens fullscreen with current hash route', () => {
        Object.defineProperty(globalThis, 'location', {
          value: {
            href: 'chrome-extension://id/home.html#/confirm-transaction/42',
          },
          writable: true,
        });

        redirectToFullscreen();

        expect(mockOpenExtensionInBrowser).toHaveBeenCalledWith(
          '/confirm-transaction/42',
          null,
        );
      });

      it('passes null when there is no hash', () => {
        Object.defineProperty(globalThis, 'location', {
          value: { href: 'chrome-extension://id/home.html' },
          writable: true,
        });

        redirectToFullscreen();

        expect(mockOpenExtensionInBrowser).toHaveBeenCalledWith(null, null);
      });

      it('forwards query string for bridge/swap params', () => {
        Object.defineProperty(globalThis, 'location', {
          value: {
            href: 'chrome-extension://id/home.html#/cross-chain/swaps/prepare-bridge-page',
          },
          writable: true,
        });

        redirectToFullscreen('from=eip155%3A1%2Fslip44%3A60&amount=1000');

        expect(mockOpenExtensionInBrowser).toHaveBeenCalledWith(
          '/cross-chain/swaps/prepare-bridge-page',
          'from=eip155%3A1%2Fslip44%3A60&amount=1000',
        );
      });

      it('passes null queryString when none provided', () => {
        Object.defineProperty(globalThis, 'location', {
          value: {
            href: 'chrome-extension://id/home.html#/cross-chain/swaps/prepare-bridge-page',
          },
          writable: true,
        });

        redirectToFullscreen(null);

        expect(mockOpenExtensionInBrowser).toHaveBeenCalledWith(
          '/cross-chain/swaps/prepare-bridge-page',
          null,
        );
      });
    });

    describe('handleContinueWithPermissionCheck', () => {
      let mockOpenExtensionInBrowser: jest.Mock;
      let onRetry: jest.Mock;

      beforeEach(() => {
        mockOpenExtensionInBrowser = jest.fn();
        (globalThis as Record<string, unknown>).platform = {
          ...globalThis.platform,
          openExtensionInBrowser: mockOpenExtensionInBrowser,
        };
        onRetry = jest.fn().mockResolvedValue(undefined);
        Object.defineProperty(globalThis, 'location', {
          value: {
            href: 'chrome-extension://id/home.html#/confirm-transaction/1',
          },
          writable: true,
        });
      });

      it('calls onRetry when permission is granted (any environment)', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Granted,
        } as unknown as PermissionStatus);

        await handleContinueWithPermissionCheck(onRetry);

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(mockOpenExtensionInBrowser).not.toHaveBeenCalled();
      });

      it('redirects to fullscreen when permission is prompt and in side panel', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Prompt,
        } as unknown as PermissionStatus);

        await handleContinueWithPermissionCheck(onRetry);

        expect(mockOpenExtensionInBrowser).toHaveBeenCalledTimes(1);
        expect(onRetry).not.toHaveBeenCalled();
      });

      it('forwards redirectQueryString to fullscreen redirect', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Prompt,
        } as unknown as PermissionStatus);

        const queryString = 'from=eip155%3A1%2Fslip44%3A60&amount=1000';
        await handleContinueWithPermissionCheck(onRetry, queryString);

        expect(mockOpenExtensionInBrowser).toHaveBeenCalledWith(
          expect.any(String),
          queryString,
        );
        expect(onRetry).not.toHaveBeenCalled();
      });

      it('does not forward queryString when permission is granted', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Granted,
        } as unknown as PermissionStatus);

        await handleContinueWithPermissionCheck(onRetry, 'from=something');

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(mockOpenExtensionInBrowser).not.toHaveBeenCalled();
      });

      it('calls onRetry when permission is prompt and in popup (popup can show native prompt)', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_POPUP);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Prompt,
        } as unknown as PermissionStatus);

        await handleContinueWithPermissionCheck(onRetry);

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(mockOpenExtensionInBrowser).not.toHaveBeenCalled();
      });

      it('calls onRetry when permission is prompt and in fullscreen', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_FULLSCREEN);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Prompt,
        } as unknown as PermissionStatus);

        await handleContinueWithPermissionCheck(onRetry);

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(mockOpenExtensionInBrowser).not.toHaveBeenCalled();
      });

      it('does nothing when permission is denied', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        getMockedPermissions().query.mockResolvedValue({
          state: CameraPermissionState.Denied,
        } as unknown as PermissionStatus);

        await handleContinueWithPermissionCheck(onRetry);

        expect(onRetry).not.toHaveBeenCalled();
        expect(mockOpenExtensionInBrowser).not.toHaveBeenCalled();
      });

      it('falls through to onRetry when permission check throws', async () => {
        mockGetEnvironmentType.mockReturnValue(ENVIRONMENT_TYPE_SIDEPANEL);
        getMockedPermissions().query.mockRejectedValue(
          new Error('Not supported'),
        );

        await handleContinueWithPermissionCheck(onRetry);

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(mockOpenExtensionInBrowser).not.toHaveBeenCalled();
      });
    });
  });
});
