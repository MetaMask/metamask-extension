import React from 'react';
import { renderHook, render, act } from '@testing-library/react';
import configureStore from 'redux-mock-store';
import { KeyringTypes } from '@metamask/keyring-controller';
import { ErrorCode } from '@metamask/hw-wallet-sdk';
import { createMemoryRouterWrapper } from '../../../test/lib/render-helpers-navigate';
import {
  showModal,
  hideModal,
  closeCurrentNotificationWindow,
} from '../../store/actions';
import {
  CONFIRM_TRANSACTION_ROUTE,
  CONFIRMATION_V_NEXT_ROUTE,
  CROSS_CHAIN_SWAP_ROUTE,
  AWAITING_SIGNATURES_ROUTE,
  HARDWARE_WALLET_REPAIR_ROUTE,
} from '../../helpers/constants/routes';
import { createHardwareWalletError } from './errors';
import {
  HardwareWalletErrorProvider,
  useHardwareWalletError,
} from './HardwareWalletErrorProvider';
import { HardwareWalletType, ConnectionStatus } from './types';
import { HARDWARE_WALLET_ERROR_MODAL_NAME } from './constants';

const mockStore = configureStore([]);

jest.mock('../../store/actions');
const mockConnectionState: { current: { status: string; error?: unknown } } = {
  current: { status: 'ready' },
};

const mockClearError = jest.fn();

jest.mock('./HardwareWalletContext', () => ({
  HardwareWalletProvider: ({ children }: { children: React.ReactNode }) =>
    children,
  useHardwareWalletConfig: () => ({ isHardwareWalletAccount: true }),
  useHardwareWalletState: () => ({
    connectionState: mockConnectionState.current,
  }),
  useHardwareWalletActions: () => ({
    ensureDeviceReady: jest.fn().mockResolvedValue(true),
    clearError: mockClearError,
  }),
}));

const mockRecordBlocker = jest.fn().mockResolvedValue(undefined);

jest.mock('../../hooks/useAppReview', () => ({
  useAppReview: () => ({
    recordBlocker: mockRecordBlocker,
  }),
}));

const mockShowModal = showModal as jest.Mock;
const mockHideModal = hideModal as jest.Mock;
const mockCloseCurrentNotificationWindow =
  closeCurrentNotificationWindow as jest.Mock;

// Mock showModal to return a proper action object
mockShowModal.mockImplementation((payload) => ({
  type: 'MODAL_OPEN',
  payload,
}));

// Mock hideModal to return a proper action object
mockHideModal.mockImplementation(() => ({
  type: 'MODAL_CLOSE',
}));

mockCloseCurrentNotificationWindow.mockImplementation(() => ({
  type: 'CLOSE_NOTIFICATION_WINDOW',
}));

const createMockState = (
  keyringType: string | null = KeyringTypes.ledger,
  address = '0x123',
  isHardwareWalletModalVisible = false,
) => ({
  metamask: {
    internalAccounts: {
      accounts: {
        'account-1': {
          id: 'account-1',
          address,
          metadata: {
            keyring: {
              type: keyringType,
            },
          },
        },
      },
      selectedAccount: 'account-1',
    },
  },
  appState: {
    modal: {
      modalState: {
        name: isHardwareWalletModalVisible
          ? HARDWARE_WALLET_ERROR_MODAL_NAME
          : null,
      },
    },
  },
});

const createWrapper = (
  store: ReturnType<typeof mockStore>,
  initialRoute: string = CONFIRM_TRANSACTION_ROUTE,
) => {
  const MemoryRouter = createMemoryRouterWrapper({
    initialEntries: [initialRoute],
    store,
  });

  return ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
      <HardwareWalletErrorProvider>{children}</HardwareWalletErrorProvider>
    </MemoryRouter>
  );
};

const renderHardwareWalletErrorHook = (
  store: ReturnType<typeof mockStore>,
  initialRoute?: string,
) =>
  renderHook(() => useHardwareWalletError(), {
    wrapper: createWrapper(store, initialRoute),
  });

describe('HardwareWalletErrorProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConnectionState.current = { status: 'ready' };
  });

  describe('useHardwareWalletError', () => {
    it('throws error when used outside provider', () => {
      const HookConsumer = () => {
        useHardwareWalletError();
        return null;
      };

      const consoleError = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);

      try {
        expect(() => render(<HookConsumer />)).toThrow(
          'useHardwareWalletError must be used within HardwareWalletErrorProvider',
        );
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  describe('error modal functionality', () => {
    it('shows error modal when showErrorModal is called', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error);
      });

      expect(mockShowModal).toHaveBeenCalledWith({
        name: HARDWARE_WALLET_ERROR_MODAL_NAME,
        error,
        onRetry: expect.any(Function),
        onCancel: expect.any(Function),
        onRepairDevice: expect.any(Function),
        isOpen: true,
      });
    });

    it('forwards a target device readiness check to the error modal', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);
      const error = createHardwareWalletError(
        ErrorCode.DeviceDisconnected,
        HardwareWalletType.Ledger,
        'Device not found',
      );
      const ensureDeviceReady = jest.fn();

      act(() => {
        result.current.showErrorModal(error, { ensureDeviceReady });
      });

      expect(mockShowModal).toHaveBeenCalledWith(
        expect.objectContaining({ error, ensureDeviceReady }),
      );
    });

    it('forwards ensureDeviceReadyOptions to the error modal while preserving selected-device cleanup', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);
      const error = createHardwareWalletError(
        ErrorCode.DeviceDisconnected,
        HardwareWalletType.Ledger,
        'Device not found',
      );
      const ensureDeviceReadyOptions = { requireBlindSigning: false };

      act(() => {
        result.current.showErrorModal(error, { ensureDeviceReadyOptions });
      });

      expect(mockShowModal).toHaveBeenCalledWith(
        expect.objectContaining({ error, ensureDeviceReadyOptions }),
      );

      const { onCancel } = mockShowModal.mock.calls[0][0];
      act(() => {
        onCancel();
      });

      expect(mockHideModal).toHaveBeenCalled();
      expect(mockClearError).toHaveBeenCalledTimes(1);
    });

    it('does not clear the selected account device error when a target device modal is cancelled', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error, { ensureDeviceReady: jest.fn() });
      });
      const { onCancel } = mockShowModal.mock.calls[0][0];
      act(() => {
        onCancel();
      });

      expect(mockHideModal).toHaveBeenCalled();
      expect(mockClearError).not.toHaveBeenCalled();
    });

    it('does not clear the selected account device error when a target device modal is dismissed', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error, { ensureDeviceReady: jest.fn() });
      });
      act(() => {
        result.current.dismissErrorModal();
      });

      expect(mockHideModal).toHaveBeenCalled();
      expect(mockClearError).not.toHaveBeenCalled();
    });

    it('clears the selected account device error again once a regular modal follows a target device modal', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error, { ensureDeviceReady: jest.fn() });
      });
      act(() => {
        result.current.showErrorModal(error);
      });
      act(() => {
        result.current.dismissErrorModal();
      });

      expect(mockClearError).toHaveBeenCalledTimes(1);
    });

    it('opens the repair page with the wallet type query parameter', () => {
      const openExtensionInBrowser = jest.fn();
      globalThis.platform = { openExtensionInBrowser } as never;
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Trezor,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error);
      });

      const { onRepairDevice } = (showModal as jest.Mock).mock.calls[0][0];

      act(() => {
        onRepairDevice(HardwareWalletType.Trezor);
      });

      expect(openExtensionInBrowser).toHaveBeenCalledWith(
        HARDWARE_WALLET_REPAIR_ROUTE,
        `walletType=${HardwareWalletType.Trezor}`,
      );
    });

    it('does not show manually triggered error modal when suppression is enabled', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.setErrorModalSuppressed(true);
      });

      act(() => {
        result.current.showErrorModal(error);
      });

      expect(mockShowModal).not.toHaveBeenCalled();
    });

    it('hides manually triggered modal when suppression is enabled', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error);
      });

      expect(mockShowModal).toHaveBeenCalled();

      act(() => {
        result.current.setErrorModalSuppressed(true);
      });

      expect(mockHideModal).toHaveBeenCalled();
    });

    it('hides redux-visible hardware wallet modal when suppression is enabled', () => {
      const store = mockStore(createMockState(undefined, undefined, true));
      const { result } = renderHardwareWalletErrorHook(store);

      act(() => {
        result.current.setErrorModalSuppressed(true);
      });

      expect(mockHideModal).toHaveBeenCalled();
    });

    it('dismisses error modal when dismissErrorModal is called', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      // First show a modal
      act(() => {
        result.current.showErrorModal(error);
      });

      // Then dismiss it
      act(() => {
        result.current.dismissErrorModal();
      });

      expect(mockHideModal).toHaveBeenCalled();
    });

    it('reports modal visibility state', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      expect(result.current.isErrorModalVisible).toBe(false);

      act(() => {
        result.current.showErrorModal(error);
      });

      expect(result.current.isErrorModalVisible).toBe(true);

      act(() => {
        result.current.dismissErrorModal();
      });

      expect(result.current.isErrorModalVisible).toBe(false);
    });

    it('calls onRetry callback when retry is triggered', async () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error);
      });

      const { onRetry } = (showModal as jest.Mock).mock.calls[0][0];

      await act(async () => {
        await onRetry();
      });

      expect(mockHideModal).not.toHaveBeenCalled();
    });

    it('calls onCancel callback when cancel is triggered', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.showErrorModal(error);
      });

      const { onCancel } = (showModal as jest.Mock).mock.calls[0][0];

      act(() => {
        onCancel();
      });

      expect(hideModal).toHaveBeenCalled();
    });

    it('shows modal for user cancellation errors when called manually', () => {
      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store);

      const userCancelError = createHardwareWalletError(
        ErrorCode.UserCancelled,
        HardwareWalletType.Ledger,
        'User cancelled',
      );

      act(() => {
        result.current.showErrorModal(userCancelError);
      });

      expect(mockShowModal).toHaveBeenCalledWith({
        name: HARDWARE_WALLET_ERROR_MODAL_NAME,
        error: userCancelError,
        onRetry: expect.any(Function),
        onCancel: expect.any(Function),
        onRepairDevice: expect.any(Function),
        isOpen: true,
      });
    });

    it('hides modal on unmount when modal is open', () => {
      const store = mockStore(createMockState());
      const { result, unmount } = renderHardwareWalletErrorHook(store);

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      // Show a modal
      act(() => {
        result.current.showErrorModal(error);
      });

      expect(mockShowModal).toHaveBeenCalled();

      // Clear mock calls before unmount
      mockHideModal.mockClear();

      // Unmount the component
      act(() => {
        unmount();
      });

      // Verify that hideModal was called
      expect(mockHideModal).toHaveBeenCalled();
    });

    it('does not hide modal on unmount when modal is not open', () => {
      const store = mockStore(createMockState());
      const { unmount } = renderHardwareWalletErrorHook(store);

      // Clear mock calls before unmount
      mockHideModal.mockClear();

      // Unmount the component without showing a modal
      act(() => {
        unmount();
      });

      // Verify that hideModal was not called
      expect(mockHideModal).not.toHaveBeenCalled();
    });
  });

  describe('route-based error filtering', () => {
    it('does not auto-show errors on the home page', () => {
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      const store = mockStore(createMockState());
      renderHardwareWalletErrorHook(store, '/');

      // Auto-show should NOT trigger on the home page
      expect(mockShowModal).not.toHaveBeenCalled();
    });

    it('auto-shows errors on the confirm-transaction page', () => {
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      const store = mockStore(createMockState());
      renderHardwareWalletErrorHook(store, CONFIRM_TRANSACTION_ROUTE);

      expect(mockShowModal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: HARDWARE_WALLET_ERROR_MODAL_NAME,
          error,
        }),
      );
    });

    it('does not auto-show errors when suppression is enabled', () => {
      const store = mockStore(createMockState());
      const { result, rerender } = renderHardwareWalletErrorHook(
        store,
        CONFIRM_TRANSACTION_ROUTE,
      );

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      act(() => {
        result.current.setErrorModalSuppressed(true);
      });

      mockShowModal.mockClear();
      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      act(() => {
        rerender();
      });

      expect(mockShowModal).not.toHaveBeenCalled();
    });

    it('does not auto-show errors on the bridge page', () => {
      // Bridge/quote pages are no longer auto-show routes: a locked Ledger
      // during quote browsing must not pop the modal. Lock validation happens
      // at submit time (ensureDeviceReady), and signing has its own route.
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      const store = mockStore(createMockState());
      renderHardwareWalletErrorHook(store, CROSS_CHAIN_SWAP_ROUTE);

      expect(mockShowModal).not.toHaveBeenCalled();
    });

    it('does not auto-show errors on cross-chain sub-routes', () => {
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      const store = mockStore(createMockState());
      renderHardwareWalletErrorHook(
        store,
        `${CROSS_CHAIN_SWAP_ROUTE}/swaps/prepare-bridge-page`,
      );

      expect(mockShowModal).not.toHaveBeenCalled();
    });

    it('auto-shows errors on the confirmation vNext page', () => {
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      const store = mockStore(createMockState());
      renderHardwareWalletErrorHook(store, CONFIRMATION_V_NEXT_ROUTE);

      expect(mockShowModal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: HARDWARE_WALLET_ERROR_MODAL_NAME,
          error,
        }),
      );
    });

    it('auto-shows errors on the awaiting signatures page', () => {
      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      mockConnectionState.current = {
        status: ConnectionStatus.ErrorState,
        error,
      };

      const store = mockStore(createMockState());
      renderHardwareWalletErrorHook(store, AWAITING_SIGNATURES_ROUTE);

      expect(mockShowModal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: HARDWARE_WALLET_ERROR_MODAL_NAME,
          error,
        }),
      );
    });

    it('still allows manual showErrorModal on any page', () => {
      mockConnectionState.current = { status: 'ready' };

      const store = mockStore(createMockState());
      const { result } = renderHardwareWalletErrorHook(store, '/');

      const error = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );

      // Manual showErrorModal should work regardless of route
      act(() => {
        result.current.showErrorModal(error);
      });

      expect(mockShowModal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: HARDWARE_WALLET_ERROR_MODAL_NAME,
          error,
        }),
      );
    });
  });
});
