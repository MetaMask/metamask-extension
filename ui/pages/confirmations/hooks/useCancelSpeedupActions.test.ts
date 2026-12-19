import { it } from '@jest/globals';
import { renderHook, act } from '@testing-library/react';
import { type TransactionMeta } from '@metamask/transaction-controller';
import { useCancelSpeedupActions } from './useCancelSpeedupActions';

const MOCK_TRANSACTION = {
  id: 'tx-1',
  txParams: { data: '0xa9059cbb' },
} as unknown as TransactionMeta;

const MOCK_PLAIN_TRANSFER = {
  id: 'tx-2',
  txParams: {},
} as unknown as TransactionMeta;

const mockEnsureDeviceReadyOrError = jest.fn();
const mockShowErrorModal = jest.fn();
const mockIsHardwareWalletError = jest.fn();
const mockIsUserRejectedHardwareWalletError = jest.fn();

let mockIsHardwareWalletAccount = false;

jest.mock('../../../contexts/hardware-wallets', () => ({
  useHardwareWalletActions: () => ({
    ensureDeviceReadyOrError: (...args: unknown[]) =>
      mockEnsureDeviceReadyOrError(...args),
  }),
  useHardwareWalletConfig: () => ({
    isHardwareWalletAccount: mockIsHardwareWalletAccount,
  }),
  useHardwareWalletError: () => ({ showErrorModal: mockShowErrorModal }),
  isHardwareWalletError: (...args: unknown[]) =>
    mockIsHardwareWalletError(...args),
  isUserRejectedHardwareWalletError: (...args: unknown[]) =>
    mockIsUserRejectedHardwareWalletError(...args),
}));

describe('useCancelSpeedupActions', () => {
  const mockOnClose = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsHardwareWalletAccount = false;
    mockIsHardwareWalletError.mockReturnValue(false);
    mockIsUserRejectedHardwareWalletError.mockReturnValue(false);
    mockEnsureDeviceReadyOrError.mockResolvedValue(null);
  });

  it('returns null error initially', () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );
    expect(result.current.error).toBeNull();
  });

  it('calls onClose and resolves without setting error on success', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(() => Promise.resolve(), true);
    });

    expect(mockOnClose).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();
  });

  it('calls onClose and sets error state when action rejects', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(
        () => Promise.reject(new Error('tx already confirmed')),
        true,
      );
    });

    expect(mockOnClose).toHaveBeenCalledTimes(1);
    expect(result.current.error).toStrictEqual({
      message: 'tx already confirmed',
      isCancel: true,
    });
  });

  it('sets isCancel to false for speed-up errors', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(
        () => Promise.reject(new Error('gas too low')),
        false,
      );
    });

    expect(result.current.error).toStrictEqual({
      message: 'gas too low',
      isCancel: false,
    });
  });

  it('normalizes non-Error rejection values to a string message', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(
        () => Promise.reject('string rejection'),
        true,
      );
    });

    expect(result.current.error).toStrictEqual({
      message: 'string rejection',
      isCancel: true,
    });
  });

  it('uses String() for arbitrary rejection values', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(
        () => Promise.reject({ code: 400 }),
        false,
      );
    });

    expect(result.current.error).toStrictEqual({
      message: '[object Object]',
      isCancel: false,
    });
  });

  it('clears error when clearError is called', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(
        () => Promise.reject(new Error('boom')),
        true,
      );
    });

    expect(result.current.error).not.toBeNull();

    act(() => {
      result.current.clearError();
    });

    expect(result.current.error).toBeNull();
  });

  it('clears previous error when a subsequent submit succeeds', async () => {
    const { result } = renderHook(() =>
      useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
    );

    await act(async () => {
      await result.current.submitTransaction(
        () => Promise.reject(new Error('first failure')),
        true,
      );
    });

    expect(result.current.error).toStrictEqual({
      message: 'first failure',
      isCancel: true,
    });

    await act(async () => {
      await result.current.submitTransaction(() => Promise.resolve(), false);
    });

    expect(result.current.error).toBeNull();
    expect(mockOnClose).toHaveBeenCalledTimes(2);
  });

  describe('dismissal during preflight', () => {
    it('abandons the submit when the modal closes during the preflight', async () => {
      mockIsHardwareWalletAccount = true;
      let resolvePreflight: (value: unknown) => void = () => undefined;
      mockEnsureDeviceReadyOrError.mockReturnValue(
        new Promise((resolve) => {
          resolvePreflight = resolve;
        }),
      );
      const action = jest.fn(() => Promise.resolve());
      const { result, rerender } = renderHook(
        ({ isModalOpen }) =>
          useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION, isModalOpen),
        { initialProps: { isModalOpen: true } },
      );

      let submit: Promise<void> = Promise.resolve();
      act(() => {
        submit = result.current.submitTransaction(action, true);
      });

      rerender({ isModalOpen: false });

      await act(async () => {
        resolvePreflight(null);
        await submit;
      });

      expect(mockOnClose).not.toHaveBeenCalled();
      expect(action).not.toHaveBeenCalled();
    });

    it('abandons the stale submit when the modal closes and reopens before preflight resolves', async () => {
      mockIsHardwareWalletAccount = true;
      let resolvePreflight: (value: unknown) => void = () => undefined;
      mockEnsureDeviceReadyOrError.mockReturnValue(
        new Promise((resolve) => {
          resolvePreflight = resolve;
        }),
      );
      const staleAction = jest.fn(() => Promise.resolve());
      const { result, rerender } = renderHook(
        ({ isModalOpen }) =>
          useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION, isModalOpen),
        { initialProps: { isModalOpen: true } },
      );

      let submit: Promise<void> = Promise.resolve();
      act(() => {
        submit = result.current.submitTransaction(staleAction, true);
      });

      rerender({ isModalOpen: false });
      rerender({ isModalOpen: true });

      await act(async () => {
        resolvePreflight(null);
        await submit;
      });

      expect(mockOnClose).not.toHaveBeenCalled();
      expect(staleAction).not.toHaveBeenCalled();
      expect(mockShowErrorModal).not.toHaveBeenCalled();
    });

    it('abandons the stale submit when the transaction changes during preflight', async () => {
      mockIsHardwareWalletAccount = true;
      let resolvePreflight: (value: unknown) => void = () => undefined;
      mockEnsureDeviceReadyOrError.mockReturnValue(
        new Promise((resolve) => {
          resolvePreflight = resolve;
        }),
      );
      const staleAction = jest.fn(() => Promise.resolve());
      const { result, rerender } = renderHook(
        ({ transaction }) =>
          useCancelSpeedupActions(mockOnClose, transaction, true),
        { initialProps: { transaction: MOCK_TRANSACTION } },
      );

      let submit: Promise<void> = Promise.resolve();
      act(() => {
        submit = result.current.submitTransaction(staleAction, true);
      });

      rerender({ transaction: MOCK_PLAIN_TRANSFER });

      await act(async () => {
        resolvePreflight(null);
        await submit;
      });

      expect(mockOnClose).not.toHaveBeenCalled();
      expect(staleAction).not.toHaveBeenCalled();
    });

    it('abandons the submit when the component unmounts during preflight', async () => {
      mockIsHardwareWalletAccount = true;
      let resolvePreflight: (value: unknown) => void = () => undefined;
      mockEnsureDeviceReadyOrError.mockReturnValue(
        new Promise((resolve) => {
          resolvePreflight = resolve;
        }),
      );
      const action = jest.fn(() => Promise.resolve());
      const { result, unmount } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION, true),
      );

      let submit: Promise<void> = Promise.resolve();
      act(() => {
        submit = result.current.submitTransaction(action, true);
      });

      unmount();

      await act(async () => {
        resolvePreflight(null);
        await submit;
      });

      expect(mockOnClose).not.toHaveBeenCalled();
      expect(action).not.toHaveBeenCalled();
    });
  });

  describe('hardware wallet', () => {
    it('does not run the device preflight for non-hardware accounts', async () => {
      const action = jest.fn(() => Promise.resolve());
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(action, true);
      });

      expect(mockEnsureDeviceReadyOrError).not.toHaveBeenCalled();
      expect(action).toHaveBeenCalledTimes(1);
    });

    it('runs the device preflight for hardware accounts before signing', async () => {
      mockIsHardwareWalletAccount = true;
      const action = jest.fn(() => Promise.resolve());
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(action, false);
      });

      expect(mockEnsureDeviceReadyOrError).toHaveBeenCalledTimes(1);
      expect(action).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a method call', '0xa9059cbb'],
      ['zero-filled calldata', `0x${'00'.repeat(32)}`],
    ])('requires blind signing when speeding up %s', async (_, data) => {
      mockIsHardwareWalletAccount = true;
      const transaction = {
        ...MOCK_TRANSACTION,
        txParams: { data },
      } as TransactionMeta;
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, transaction),
      );

      await act(async () => {
        await result.current.submitTransaction(() => Promise.resolve(), false);
      });

      expect(mockEnsureDeviceReadyOrError).toHaveBeenCalledWith({
        requireBlindSigning: true,
      });
    });

    it('does not require blind signing when cancelling', async () => {
      mockIsHardwareWalletAccount = true;
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(() => Promise.resolve(), true);
      });

      expect(mockEnsureDeviceReadyOrError).toHaveBeenCalledWith({
        requireBlindSigning: false,
      });
    });

    it.each([
      ['a plain transfer', undefined],
      ['empty calldata', '0x'],
    ])('skips blind signing when speeding up %s', async (_, data) => {
      mockIsHardwareWalletAccount = true;
      const transaction = {
        ...MOCK_PLAIN_TRANSFER,
        txParams: { data },
      } as TransactionMeta;
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, transaction),
      );

      await act(async () => {
        await result.current.submitTransaction(() => Promise.resolve(), false);
      });

      expect(mockEnsureDeviceReadyOrError).toHaveBeenCalledWith({
        requireBlindSigning: false,
      });
    });

    it('shows the hardware error modal and keeps the modal open when the device is not ready', async () => {
      mockIsHardwareWalletAccount = true;
      const deviceError = { code: 'DeviceDisconnected' };
      mockEnsureDeviceReadyOrError.mockResolvedValue(deviceError);
      const action = jest.fn(() => Promise.resolve());
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(action, true);
      });

      expect(mockShowErrorModal).toHaveBeenCalledWith(deviceError, {
        ensureDeviceReadyOptions: { requireBlindSigning: false },
      });
      expect(mockOnClose).not.toHaveBeenCalled();
      expect(action).not.toHaveBeenCalled();
      expect(result.current.error).toBeNull();
    });

    it('passes requireBlindSigning: true to the error modal when speeding up calldata fails preflight', async () => {
      mockIsHardwareWalletAccount = true;
      const deviceError = { code: 'DeviceDisconnected' };
      mockEnsureDeviceReadyOrError.mockResolvedValue(deviceError);
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(() => Promise.resolve(), false);
      });

      expect(mockShowErrorModal).toHaveBeenCalledWith(deviceError, {
        ensureDeviceReadyOptions: { requireBlindSigning: true },
      });
    });

    it('shows the hardware error modal when signing throws a hardware wallet error', async () => {
      const hwError = { code: 'DeviceStateEthAppClosed' };
      mockIsHardwareWalletError.mockReturnValue(true);
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(
          () => Promise.reject(hwError),
          true,
        );
      });

      expect(mockShowErrorModal).toHaveBeenCalledWith(hwError, {
        ensureDeviceReadyOptions: { requireBlindSigning: false },
      });
      expect(result.current.error).toBeNull();
    });

    it('keeps the error toast when signing throws a user rejection', async () => {
      const rejection = new Error('User rejected');
      mockIsHardwareWalletError.mockReturnValue(true);
      mockIsUserRejectedHardwareWalletError.mockReturnValue(true);
      const { result } = renderHook(() =>
        useCancelSpeedupActions(mockOnClose, MOCK_TRANSACTION),
      );

      await act(async () => {
        await result.current.submitTransaction(
          () => Promise.reject(rejection),
          true,
        );
      });

      expect(mockShowErrorModal).not.toHaveBeenCalled();
      expect(result.current.error).toStrictEqual({
        message: 'User rejected',
        isCancel: true,
      });
    });
  });
});
