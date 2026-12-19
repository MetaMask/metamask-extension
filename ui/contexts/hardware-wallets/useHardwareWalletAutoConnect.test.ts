import { renderHook, waitFor } from '@testing-library/react';
import { type HardwareWalletError } from '@metamask/hw-wallet-sdk';
import {
  CONFIRM_TRANSACTION_ROUTE,
  CROSS_CHAIN_SWAP_ROUTE,
  DEFAULT_ROUTE,
  HARDWARE_WALLET_REPAIR_ROUTE,
} from '../../helpers/constants/routes';
import { createMemoryRouterWrapper } from '../../../test/lib/render-helpers-navigate';
import { useHardwareWalletAutoConnect } from './useHardwareWalletAutoConnect';
import {
  HardwareWalletType,
  HardwareConnectionPermissionState,
  ConnectionStatus,
} from './types';
import { ConnectionState } from './connectionState';
import {
  type HardwareWalletState,
  type HardwareWalletRefs,
} from './HardwareWalletStateManager';
import * as webConnectionUtils from './webConnectionUtils';

jest.mock('./webConnectionUtils');

const createMockState = (
  overrides: Partial<HardwareWalletState> = {},
): HardwareWalletState => ({
  hardwareConnectionPermissionState: HardwareConnectionPermissionState.Granted,
  connectionState: { status: ConnectionStatus.Disconnected },
  walletType: HardwareWalletType.Ledger,
  isHardwareWalletAccount: true,
  accountAddress: '0x123',
  ...overrides,
});

const createMockRefs = (
  overrides: Partial<HardwareWalletRefs> = {},
): HardwareWalletRefs => ({
  abortControllerRef: {
    current: overrides.abortControllerRef?.current ?? new AbortController(),
  },
  adapterRef: { current: null },
  connectingPromiseRef: { current: null },
  ensureDeviceReadyPromiseRef: { current: new Map() },
  isConnectingRef: { current: false },
  hasAutoConnectedRef: { current: false },
  lastConnectedAccountRef: { current: null },
  isEnsuringDeviceReadyRef: { current: false },
  currentConnectionIdRef: { current: null },
  connectRef: { current: null },
  walletTypeRef: { current: null },
  previousWalletTypeRef: { current: null },
  isSigningInProgressRef: { current: false },
  ...overrides,
});

const createWrapper = (
  initialEntries: string[] = [CONFIRM_TRANSACTION_ROUTE],
) => createMemoryRouterWrapper({ initialEntries });

describe('useHardwareWalletAutoConnect', () => {
  let mockSetHardwareConnectionPermissionState: jest.Mock;
  let mockUpdateConnectionState: jest.Mock;
  let mockHandleDisconnect: jest.Mock;
  let mockConnectRef: jest.Mock;
  let mockResetAutoConnectState: jest.Mock;
  let mockSetAutoConnected: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    mockSetHardwareConnectionPermissionState = jest.fn();
    mockUpdateConnectionState = jest.fn();
    mockHandleDisconnect = jest.fn();
    mockConnectRef = jest.fn();
    mockResetAutoConnectState = jest.fn();
    mockSetAutoConnected = jest.fn();

    (
      webConnectionUtils.checkHardwareWalletPermission as jest.Mock
    ).mockResolvedValue(HardwareConnectionPermissionState.Granted);
    (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([]);
  });

  const setupHook = (
    stateOverrides: Partial<HardwareWalletState> = {},
    refsOverrides: Partial<HardwareWalletRefs> = {},
    initialEntries: string[] = [CONFIRM_TRANSACTION_ROUTE],
  ) => {
    return renderHook(
      () =>
        useHardwareWalletAutoConnect({
          state: createMockState(stateOverrides),
          refs: createMockRefs(refsOverrides),
          setHardwareConnectionPermissionState:
            mockSetHardwareConnectionPermissionState,
          updateConnectionState: mockUpdateConnectionState,
          hardwareConnectionPermissionState:
            HardwareConnectionPermissionState.Granted,
          isWebHidAvailable: true,
          isWebUsbAvailable: false,
          handleDisconnect: mockHandleDisconnect,
          resetAutoConnectState: mockResetAutoConnectState,
          setAutoConnected: mockSetAutoConnected,
        }),
      { wrapper: createWrapper(initialEntries) },
    );
  };

  describe('native device connect/disconnect subscriptions', () => {
    it('subscribes to WebHID events for Ledger wallet with granted permissions', () => {
      setupHook();

      expect(webConnectionUtils.subscribeToWebHidEvents).toHaveBeenCalledWith(
        HardwareWalletType.Ledger,
        expect.any(Function),
        expect.any(Function),
      );
      expect(webConnectionUtils.subscribeToWebUsbEvents).not.toHaveBeenCalled();
    });

    it('subscribes to WebUSB events for Trezor wallet with granted permissions', () => {
      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState({ walletType: HardwareWalletType.Trezor }),
            refs: createMockRefs(),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: true,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      expect(webConnectionUtils.subscribeToWebUsbEvents).toHaveBeenCalledWith(
        HardwareWalletType.Trezor,
        expect.any(Function),
        expect.any(Function),
      );
      expect(webConnectionUtils.subscribeToWebHidEvents).not.toHaveBeenCalled();
    });

    it('does not subscribe when not a hardware wallet account', () => {
      setupHook({ isHardwareWalletAccount: false });

      expect(webConnectionUtils.subscribeToWebHidEvents).not.toHaveBeenCalled();
      expect(webConnectionUtils.subscribeToWebUsbEvents).not.toHaveBeenCalled();
    });

    it('does not subscribe when permissions are not granted', () => {
      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState(),
            refs: createMockRefs(),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Denied,
            isWebHidAvailable: true,
            isWebUsbAvailable: false,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      expect(webConnectionUtils.subscribeToWebHidEvents).not.toHaveBeenCalled();
    });

    it('does not subscribe when WebHID is not available for Ledger', () => {
      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState(),
            refs: createMockRefs(),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: false,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      expect(webConnectionUtils.subscribeToWebHidEvents).not.toHaveBeenCalled();
    });

    it('handles native device connect event', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValueOnce(false).mockReturnValue(true),
        destroy: jest.fn(),
      };

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: mockConnectRef },
        },
      );

      // Get the connect callback from the subscription (index 1 since index 0 is walletType)
      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      const mockDevice = { productId: 123 } as HIDDevice;

      await connectCallback(mockDevice);

      expect(
        webConnectionUtils.checkHardwareWalletPermission,
      ).toHaveBeenCalledWith(HardwareWalletType.Ledger);
      expect(mockConnectRef).toHaveBeenCalled();
      expect(mockSetAutoConnected).toHaveBeenCalledWith('0x123');
    });

    it('handles native Trezor device connect event through WebUSB', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValueOnce(false).mockReturnValue(true),
        destroy: jest.fn(),
      };

      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState({ walletType: HardwareWalletType.Trezor }),
            refs: createMockRefs({
              adapterRef: { current: mockAdapter },
              connectRef: { current: mockConnectRef },
            }),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: true,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebUsbEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      await connectCallback({ productId: 123 } as USBDevice);

      expect(
        webConnectionUtils.checkHardwareWalletPermission,
      ).toHaveBeenCalledWith(HardwareWalletType.Trezor);
      expect(mockConnectRef).toHaveBeenCalled();
      expect(mockSetAutoConnected).toHaveBeenCalledWith('0x123');
    });

    it('handles native device connect event when connect function throws', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      const mockConnectRefWithError = jest
        .fn()
        .mockRejectedValue(new Error('Connection failed'));

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: mockConnectRefWithError },
        },
      );

      // Get the connect callback from the subscription (index 1 since index 0 is walletType)
      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      const mockDevice = { productId: 123 } as HIDDevice;

      await expect(connectCallback(mockDevice)).resolves.toBeUndefined();

      expect(
        webConnectionUtils.checkHardwareWalletPermission,
      ).toHaveBeenCalledWith(HardwareWalletType.Ledger);
      expect(mockConnectRefWithError).toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('clears silent native connect failures outside hardware routes', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest
          .fn()
          .mockReturnValueOnce(false)
          .mockReturnValue(false),
        destroy: jest.fn(),
      };

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: mockConnectRef },
        },
        [DEFAULT_ROUTE],
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      await connectCallback({ productId: 123 } as HIDDevice);

      expect(mockConnectRef).toHaveBeenCalled();
      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('clears silent native connect failures on hardware wallet routes', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest
          .fn()
          .mockReturnValueOnce(false)
          .mockReturnValue(false),
        destroy: jest.fn(),
      };

      const mockConnectRefWithError = jest
        .fn()
        .mockRejectedValue(new Error('Connection failed'));

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: mockConnectRefWithError },
        },
        [`${CROSS_CHAIN_SWAP_ROUTE}/swaps`],
      );

      // Get the connect callback from the subscription (index 1 since index 0 is walletType)
      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      await connectCallback({ productId: 123 } as HIDDevice);

      expect(mockConnectRefWithError).toHaveBeenCalled();
      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('ignores native connect when permission check returns denied', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      (
        webConnectionUtils.checkHardwareWalletPermission as jest.Mock
      ).mockResolvedValue(HardwareConnectionPermissionState.Denied);

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: mockConnectRef },
        },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      await connectCallback({ productId: 123 } as HIDDevice);

      expect(mockSetHardwareConnectionPermissionState).toHaveBeenCalledWith(
        HardwareConnectionPermissionState.Denied,
      );
      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockUpdateConnectionState).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('resets to disconnected when native connect resolves without connecting on a hardware wallet route (real connect() failure signature)', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: mockConnectRef },
        },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      await connectCallback({ productId: 123 } as HIDDevice);

      expect(mockConnectRef).toHaveBeenCalled();
      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('does not reset connection state when native connect rejects after unmount', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      let rejectConnect: (error: Error) => void = () => undefined;
      const pendingConnect = new Promise<HardwareWalletError | null>(
        (_, reject) => {
          rejectConnect = reject;
        },
      );
      const connectFn = jest.fn(() => pendingConnect);

      const { unmount } = setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          connectRef: { current: connectFn },
        },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      const connectPromise = connectCallback({ productId: 123 } as HIDDevice);

      await waitFor(() => {
        expect(connectFn).toHaveBeenCalled();
      });

      unmount();
      rejectConnect(new Error('Connection failed'));

      await connectPromise;

      expect(mockUpdateConnectionState).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('does not refresh permission state when the device disconnects after unmount', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      let resolvePermission:
        | ((value: HardwareConnectionPermissionState) => void)
        | undefined;
      (
        webConnectionUtils.checkHardwareWalletPermission as jest.Mock
      ).mockImplementation(
        () =>
          new Promise<HardwareConnectionPermissionState>((resolve) => {
            resolvePermission = resolve;
          }),
      );

      const { unmount } = setupHook(
        {},
        { adapterRef: { current: mockAdapter } },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      disconnectCallback({ productId: 123 } as HIDDevice);

      await waitFor(() => {
        expect(mockHandleDisconnect).toHaveBeenCalled();
      });

      unmount();
      resolvePermission?.(HardwareConnectionPermissionState.Granted);

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });

      expect(mockSetHardwareConnectionPermissionState).not.toHaveBeenCalled();
    });

    it('swallows permission refresh failures after native disconnect', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      (
        webConnectionUtils.checkHardwareWalletPermission as jest.Mock
      ).mockRejectedValue(new Error('Permission check failed'));

      setupHook({}, { adapterRef: { current: mockAdapter } });

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      disconnectCallback({ productId: 123 } as HIDDevice);

      await waitFor(() => {
        expect(mockHandleDisconnect).toHaveBeenCalled();
      });

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });

      expect(mockSetHardwareConnectionPermissionState).not.toHaveBeenCalled();
    });

    it('handles native device disconnect event', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      setupHook({}, { adapterRef: { current: mockAdapter } });

      // Get the disconnect callback from the subscription (index 2 since index 0 is walletType)
      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      const mockDevice = { productId: 123 } as HIDDevice;

      disconnectCallback(mockDevice);

      await waitFor(() => {
        expect(mockHandleDisconnect).toHaveBeenCalled();
        expect(
          webConnectionUtils.checkHardwareWalletPermission,
        ).toHaveBeenCalledWith(HardwareWalletType.Ledger);
      });
    });

    it('handles native Trezor device disconnect event through WebUSB', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState({ walletType: HardwareWalletType.Trezor }),
            refs: createMockRefs({
              adapterRef: { current: mockAdapter },
            }),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: true,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebUsbEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      disconnectCallback({ productId: 123 } as USBDevice);

      await waitFor(() => {
        expect(mockHandleDisconnect).toHaveBeenCalled();
        expect(
          webConnectionUtils.checkHardwareWalletPermission,
        ).toHaveBeenCalledWith(HardwareWalletType.Trezor);
      });
    });

    it('skips teardown when signing is in progress (Trezor SDK session close workaround)', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState({ walletType: HardwareWalletType.Trezor }),
            refs: createMockRefs({
              adapterRef: { current: mockAdapter },
              isSigningInProgressRef: { current: true },
            }),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: true,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebUsbEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      disconnectCallback({ productId: 123 } as USBDevice);

      expect(mockHandleDisconnect).not.toHaveBeenCalled();
    });

    it('ignores disconnect when not connected', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      setupHook({}, { adapterRef: { current: mockAdapter } });

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      const mockDevice = { productId: 123 } as HIDDevice;

      disconnectCallback(mockDevice);

      expect(mockHandleDisconnect).not.toHaveBeenCalled();
    });

    it('ignores disconnect when there is no tracked adapter', async () => {
      setupHook();

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      disconnectCallback({ productId: 123 } as HIDDevice);

      expect(mockHandleDisconnect).not.toHaveBeenCalled();
      expect(mockSetHardwareConnectionPermissionState).not.toHaveBeenCalled();
    });

    it('ignores native connect events while ensureDeviceReady is in flight', async () => {
      setupHook(
        {},
        {
          connectRef: { current: mockConnectRef },
          isEnsuringDeviceReadyRef: { current: true },
        },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      await connectCallback({ productId: 123 } as HIDDevice);

      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockSetHardwareConnectionPermissionState).not.toHaveBeenCalled();
    });

    it('ignores native disconnect events while ensureDeviceReady is in flight', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      setupHook(
        {},
        {
          adapterRef: { current: mockAdapter },
          isEnsuringDeviceReadyRef: { current: true },
        },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const disconnectCallback = subscribeCall[2];

      disconnectCallback({ productId: 123 } as HIDDevice);

      expect(mockHandleDisconnect).not.toHaveBeenCalled();
      expect(mockSetHardwareConnectionPermissionState).not.toHaveBeenCalled();
    });

    it('ignores native connect events if ensureDeviceReady starts during permission check', async () => {
      let resolvePermission:
        | ((value: HardwareConnectionPermissionState) => void)
        | undefined;
      (
        webConnectionUtils.checkHardwareWalletPermission as jest.Mock
      ).mockImplementation(
        () =>
          new Promise<HardwareConnectionPermissionState>((resolve) => {
            resolvePermission = resolve;
          }),
      );

      const refs = createMockRefs({
        connectRef: { current: mockConnectRef },
      });

      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState(),
            refs,
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: true,
            isWebUsbAvailable: false,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      const subscribeCall = (
        webConnectionUtils.subscribeToWebHidEvents as jest.Mock
      ).mock.calls[0];
      const connectCallback = subscribeCall[1];

      const connectPromise = connectCallback({ productId: 123 } as HIDDevice);
      refs.isEnsuringDeviceReadyRef.current = true;

      resolvePermission?.(HardwareConnectionPermissionState.Granted);
      await connectPromise;

      expect(mockUpdateConnectionState).not.toHaveBeenCalledWith(
        ConnectionState.connected(),
      );
      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockSetHardwareConnectionPermissionState).not.toHaveBeenCalled();
    });

    it('unsubscribes from events on cleanup', () => {
      const mockUnsubscribe = jest.fn();
      (webConnectionUtils.subscribeToWebHidEvents as jest.Mock).mockReturnValue(
        mockUnsubscribe,
      );

      const { unmount } = setupHook();

      unmount();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('unsubscribes from WebUSB events for Trezor on cleanup', () => {
      const mockUnsubscribe = jest.fn();
      (webConnectionUtils.subscribeToWebUsbEvents as jest.Mock).mockReturnValue(
        mockUnsubscribe,
      );

      const { unmount } = renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState({ walletType: HardwareWalletType.Trezor }),
            refs: createMockRefs(),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: true,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      unmount();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('subscribes to WebHID events for Ledger when not on a hardware wallet route', () => {
      setupHook({}, {}, [DEFAULT_ROUTE]);

      expect(webConnectionUtils.subscribeToWebHidEvents).toHaveBeenCalledWith(
        HardwareWalletType.Ledger,
        expect.any(Function),
        expect.any(Function),
      );
      expect(webConnectionUtils.subscribeToWebUsbEvents).not.toHaveBeenCalled();
    });
  });

  describe('auto-connection effect', () => {
    const setupAutoConnectHook = (
      stateOverrides: Partial<HardwareWalletState> = {},
      refsOverrides: Partial<HardwareWalletRefs> = {},
      initialEntries: string[] = [CONFIRM_TRANSACTION_ROUTE],
    ) => {
      const defaultAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValueOnce(false).mockReturnValue(true),
        destroy: jest.fn(),
      };
      const refs = createMockRefs({
        adapterRef: { current: defaultAdapter },
        connectRef: { current: mockConnectRef },
        ...refsOverrides,
      });
      const hook = renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState(stateOverrides),
            refs,
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: true,
            isWebUsbAvailable: false,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper(initialEntries) },
      );
      return { hook, refs };
    };

    it('auto-connects when hardware wallet account detected with permissions', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      mockConnectRef.mockResolvedValue(undefined);

      setupAutoConnectHook();

      await waitFor(() => {
        expect(mockSetAutoConnected).toHaveBeenCalledWith('0x123');
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.connected(),
      );
      expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalledWith(
        HardwareWalletType.Ledger,
      );
      expect(mockConnectRef).toHaveBeenCalled();
    });

    it('auto-connects Trezor when a paired device is discovered', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValueOnce(false).mockReturnValue(true),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState({ walletType: HardwareWalletType.Trezor }),
            refs: createMockRefs({
              adapterRef: { current: mockAdapter },
              connectRef: { current: mockConnectRef },
            }),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Granted,
            isWebHidAvailable: false,
            isWebUsbAvailable: true,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      await waitFor(() => {
        expect(mockSetAutoConnected).toHaveBeenCalledWith('0x123');
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.connected(),
      );
      expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalledWith(
        HardwareWalletType.Trezor,
      );
      expect(mockConnectRef).toHaveBeenCalled();
    });

    it('does not auto-connect when permissions are not granted', () => {
      renderHook(
        () =>
          useHardwareWalletAutoConnect({
            state: createMockState(),
            refs: createMockRefs(),
            setHardwareConnectionPermissionState:
              mockSetHardwareConnectionPermissionState,
            updateConnectionState: mockUpdateConnectionState,
            hardwareConnectionPermissionState:
              HardwareConnectionPermissionState.Denied,
            isWebHidAvailable: true,
            isWebUsbAvailable: false,
            handleDisconnect: mockHandleDisconnect,
            resetAutoConnectState: mockResetAutoConnectState,
            setAutoConnected: mockSetAutoConnected,
          }),
        { wrapper: createWrapper() },
      );

      expect(mockConnectRef).not.toHaveBeenCalled();
    });

    it('does not auto-connect for non-hardware wallet accounts', () => {
      setupAutoConnectHook({ isHardwareWalletAccount: false });

      expect(mockConnectRef).not.toHaveBeenCalled();
    });

    it('skips auto-connect if already auto-connected for same account', () => {
      setupAutoConnectHook(
        {},
        {
          hasAutoConnectedRef: { current: true },
          lastConnectedAccountRef: { current: '0x123' },
        },
      );

      expect(mockConnectRef).not.toHaveBeenCalled();
    });

    it('does not auto-connect on the hardware wallet repair route', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook({}, {}, [HARDWARE_WALLET_REPAIR_ROUTE]);

      await waitFor(() => {
        expect(webConnectionUtils.getConnectedDevices).not.toHaveBeenCalled();
      });
      expect(mockConnectRef).not.toHaveBeenCalled();
    });

    it('auto-connects outside confirmation routes', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValueOnce(false).mockReturnValue(true),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
        [DEFAULT_ROUTE],
      );

      await waitFor(() => {
        expect(mockSetAutoConnected).toHaveBeenCalledWith('0x123');
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.connected(),
      );
      expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalledWith(
        HardwareWalletType.Ledger,
      );
      expect(mockConnectRef).toHaveBeenCalled();
    });

    it('clears silent auto-connect failures outside hardware routes', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
        [DEFAULT_ROUTE],
      );

      await waitFor(() => {
        expect(mockConnectRef).toHaveBeenCalled();
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('clears silent auto-connect failures on hardware wallet routes', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      mockConnectRef.mockRejectedValue(new Error('Connection failed'));

      setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
        [CONFIRM_TRANSACTION_ROUTE],
      );

      await waitFor(() => {
        expect(mockConnectRef).toHaveBeenCalled();
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('resets to disconnected when auto-connect resolves without connecting on a hardware wallet route (real connect() failure signature)', async () => {
      // connect() resolves even on failure; the hook must still reset.
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      mockConnectRef.mockResolvedValue(undefined);

      setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
        [CONFIRM_TRANSACTION_ROUTE],
      );

      await waitFor(() => {
        expect(mockConnectRef).toHaveBeenCalled();
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('auto-connects when account changes', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          lastConnectedAccountRef: { current: '0x456' }, // Different account
        },
      );

      await waitFor(() => {
        expect(mockSetAutoConnected).toHaveBeenCalledWith('0x123');
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.connected(),
      );
      expect(mockConnectRef).toHaveBeenCalled();
    });

    it('does not auto-connect when already connected', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(true),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
      );

      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('does not auto-connect when currently connecting', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          isConnectingRef: { current: true },
        },
      );

      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('handles device discovery failure gracefully', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockRejectedValue(
        new Error('Discovery failed'),
      );

      setupHook();

      // Should not throw, just log error
      await waitFor(() => {
        expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalled();
      });

      expect(mockConnectRef).not.toHaveBeenCalled();
    });

    it('cancels pending auto-connect on unmount', async () => {
      let resolveDevices: (devices: HIDDevice[]) => void = () => undefined;
      const devicesPromise = new Promise<HIDDevice[]>((resolve) => {
        resolveDevices = resolve;
      });

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockReturnValue(
        devicesPromise,
      );

      mockConnectRef.mockResolvedValue(undefined);

      const { hook } = setupAutoConnectHook();

      // Unmount before the promise resolves
      hook.unmount();

      // Now resolve the promise
      resolveDevices([{ productId: 123 } as HIDDevice]);

      // Wait a tick to ensure the promise resolution is processed
      await waitFor(() => {
        expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalled();
      });

      // Since we unmounted before resolution, connect should not be called
      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('does not mark as auto-connected when connection fails', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      mockConnectRef.mockRejectedValue(new Error('Connection failed'));

      setupAutoConnectHook();

      await waitFor(() => {
        expect(mockConnectRef).toHaveBeenCalled();
      });

      expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalledWith(
        HardwareWalletType.Ledger,
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('does not auto-connect when connectRef.current is null', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          connectRef: { current: null },
        },
      );

      // Wait for potential auto-connect to complete
      await waitFor(() => {
        expect(webConnectionUtils.getConnectedDevices).toHaveBeenCalledWith(
          HardwareWalletType.Ledger,
        );
      });

      // Verify no connection attempt was made and no auto-connected state was set
      expect(mockConnectRef).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('marks auto-connected with null when account address is missing', async () => {
      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook({ accountAddress: null });

      await waitFor(() => {
        expect(mockSetAutoConnected).toHaveBeenCalledWith(null);
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.connected(),
      );
    });

    it('resets to disconnected when auto-connect resolves without a connected device on a hardware wallet route', async () => {
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
      );

      await waitFor(() => {
        expect(mockConnectRef).toHaveBeenCalled();
      });

      expect(mockUpdateConnectionState).toHaveBeenCalledWith(
        ConnectionState.disconnected(),
      );
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });

    it('does not reset connection state when auto-connect rejects after unmount', async () => {
      // Always-disconnected adapter so neither the subscription effect nor the
      // auto-connect effect can report a connected state before unmount.
      const mockAdapter = {
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isConnected: jest.fn().mockReturnValue(false),
        destroy: jest.fn(),
      };

      (webConnectionUtils.getConnectedDevices as jest.Mock).mockResolvedValue([
        { productId: 123 },
      ]);

      let rejectConnect: (error: Error) => void = () => undefined;
      mockConnectRef.mockReturnValue(
        new Promise<void>((_, reject) => {
          rejectConnect = reject;
        }),
      );

      const { hook } = setupAutoConnectHook(
        {},
        {
          adapterRef: { current: mockAdapter },
        },
      );

      await waitFor(() => {
        expect(mockConnectRef).toHaveBeenCalled();
      });

      expect(mockUpdateConnectionState).not.toHaveBeenCalled();

      hook.unmount();
      rejectConnect(new Error('Connection failed'));

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });

      expect(mockUpdateConnectionState).not.toHaveBeenCalled();
      expect(mockSetAutoConnected).not.toHaveBeenCalled();
    });
  });
});
