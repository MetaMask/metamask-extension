import {
  act,
  cleanup,
  fireEvent,
  waitFor,
  screen,
  within,
} from '@testing-library/react';
import thunk from 'redux-thunk';
import React from 'react';
import configureMockStore from 'redux-mock-store';

import { QrScanRequestType } from '@metamask/eth-qr-keyring';
import { ErrorCode, HardwareWalletError } from '@metamask/hw-wallet-sdk';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { tEn } from '../../../../test/lib/i18n-helpers';
import {
  LedgerTransportTypes,
  HardwareDeviceNames,
  LEDGER_LIVE_PATH,
  MEW_PATH,
  BIP44_PATH,
  LATTICE_STANDARD_BIP44_PATH,
  LATTICE_LEDGER_LIVE_PATH,
  LATTICE_MEW_PATH,
  TREZOR_TESTNET_PATH,
} from '../../../../shared/constants/hardware-wallets';
import { mockNetworkState } from '../../../../test/stub/networks';
import { CHAIN_IDS } from '../../../../shared/constants/network';
import { createHardwareWalletError } from '../../../contexts/hardware-wallets/errors';
import { HardwareWalletType } from '../../../contexts/hardware-wallets/types';
import { UPDATE_METAMASK_STATE } from '../../../store/actionConstants';
import configureStore from '../../../store/store';
import ConnectHardwareForm, {
  LEDGER_HD_PATHS,
  LATTICE_HD_PATHS,
  TREZOR_HD_PATHS,
} from '.';

const mockTrackEvent = jest.fn();
const mockShowErrorModal = jest.fn();
const mockDismissErrorModal = jest.fn();
jest.mock(
  '../../../contexts/hardware-wallets/HardwareWalletErrorProvider',
  () => ({
    ...jest.requireActual(
      '../../../contexts/hardware-wallets/HardwareWalletErrorProvider',
    ),
    useHardwareWalletError: () => ({
      showErrorModal: mockShowErrorModal,
      dismissErrorModal: mockDismissErrorModal,
    }),
  }),
);

const mockEnsureDeviceReady = jest.fn();
const mockCreateAdapterForHardwareWalletType = jest.fn(() => ({
  connect: () => Promise.resolve(),
  ensureDeviceReady: mockEnsureDeviceReady,
  destroy: () => undefined,
}));
jest.mock('../../../contexts/hardware-wallets/adapters/factory', () => ({
  createAdapterForHardwareWalletType: () =>
    mockCreateAdapterForHardwareWalletType(),
}));

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: mockTrackEvent,
      createEventBuilder,
    }),
  };
});

const mockConnectHardware = jest.fn();
const mockConnectHardwareAction = jest.fn();
const mockCheckHardwareStatus = jest.fn().mockResolvedValue(false);
const mockForgetDevice = jest.fn().mockResolvedValue(undefined);
const mockUnlockHardwareWalletAccountsAction = jest.fn();
const mockUnlockHardwareWalletAccounts = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../store/actions', () => ({
  connectHardware: (...args: unknown[]) => {
    mockConnectHardwareAction(...args);
    return mockConnectHardware;
  },
  checkHardwareStatus: () => mockCheckHardwareStatus,
  forgetDevice: () => mockForgetDevice,
  showAlert: () => ({ type: 'SHOW_ALERT', payload: '' }),
  hideAlert: () => ({ type: 'HIDE_ALERT' }),
  unlockHardwareWalletAccounts: (...args: unknown[]) => {
    mockUnlockHardwareWalletAccountsAction(...args);
    return mockUnlockHardwareWalletAccounts;
  },
  setHardwareWalletDefaultHdPath: () => ({
    type: 'SET_HARDWARE_WALLET_DEFAULT_HD_PATH',
  }),
}));

jest.mock('../../../selectors', () => ({
  getCurrentChainId: () => '0x1',
  getSelectedAddress: () => '0xselectedAddress',
  getRpcPrefsForCurrentProvider: () => ({}),
  getMetaMaskAccountsConnected: () => [],
  getMetaMaskAccounts: () => {
    return {};
  },
  getActiveQrCodeScanRequest: (state: {
    metamask?: { activeQrCodeScanRequest?: unknown };
  }) => state.metamask?.activeQrCodeScanRequest ?? null,
}));

jest.mock('../../../selectors/multi-srp/multi-srp', () => ({
  getShouldShowSeedPhraseReminder: () => false,
}));

jest.mock('../../../ducks/bridge/selectors', () => ({
  getAllBridgeableNetworks: () => [],
}));

const mockUseNavigate = jest.fn();
let mockLocationKey = 'default';
let mockSearch = '';
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockUseNavigate,
  useSearchParams: () => [new URLSearchParams(mockSearch)],
  useLocation: () => ({
    pathname: '/test',
    key: mockLocationKey,
    search: '',
    hash: '',
    state: null,
  }),
  useParams: () => ({}),
}));

const DEFAULT_HD_PATH = "m/44'/60'/0'/0";

function createMockState(overrides?: Record<string, unknown>) {
  return {
    metamask: {
      ...mockNetworkState({ chainId: CHAIN_IDS.MAINNET }),
      internalAccounts: {
        accounts: {
          accountId: {
            address: '0x0000000000000000000000000000000000000000',
            metadata: { keyring: 'HD Key Tree' },
          },
        },
        selectedAccount: 'accountId',
      },
      keyrings: [
        {
          type: 'HD Key Tree',
          accounts: ['0x0000000000000000000000000000000000000000'],
        },
      ],
      ledgerTransportType: LedgerTransportTypes.webhid,
      activeQrCodeScanRequest: null,
    },
    appState: {
      networkDropdownOpen: false,
      gasIsLoading: false,
      isLoading: false,
      modal: {
        open: false,
        modalState: { name: null, props: {} },
        previousModalState: { name: null },
      },
      chainId: '0x1',
      rpcPrefs: null,
      accounts: [],
      connectedAccounts: [],
      defaultHdPaths: {
        [HardwareDeviceNames.lattice]: DEFAULT_HD_PATH,
        [HardwareDeviceNames.ledger]: DEFAULT_HD_PATH,
        [HardwareDeviceNames.oneKey]: DEFAULT_HD_PATH,
        [HardwareDeviceNames.trezor]: DEFAULT_HD_PATH,
        [HardwareDeviceNames.qr]: DEFAULT_HD_PATH,
      },
      mostRecentOverviewPage: '',
      ledgerTransportType: LedgerTransportTypes.webhid,
    },
    ...overrides,
  };
}

const MOCK_ACCOUNTS = [
  { address: '0xAddress1', balance: null, index: 0 },
  { address: '0xAddress2', balance: null, index: 1 },
  { address: '0xAddress3', balance: null, index: 2 },
  { address: '0xAddress4', balance: null, index: 3 },
  { address: '0xAddress5', balance: null, index: 4 },
];

const DEVICE_LABEL_TO_TESTID: Record<string, string> = {
  [tEn('ledger')]: 'connect-hardware-wallet-ledger',
  [tEn('trezor')]: 'connect-hardware-wallet-trezor',
  [tEn('lattice')]: 'connect-hardware-wallet-lattice',
  [tEn('oneKey')]: 'connect-hardware-wallet-onekey',
  QRCode: 'connect-hardware-wallet-keystone',
};

function connectToDevice(labelText: string) {
  const testId = DEVICE_LABEL_TO_TESTID[labelText];
  const deviceButton = testId
    ? screen.getByTestId(testId)
    : screen.getByText(labelText);
  fireEvent.click(deviceButton);
}

describe('ConnectHardwareForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocationKey = 'default';
    mockSearch = '';
    mockEnsureDeviceReady.mockResolvedValue(true);
    mockCheckHardwareStatus.mockResolvedValue(false);
  });

  describe('QR pair scan completion', () => {
    const pairScanRequest = {
      type: QrScanRequestType.PAIR,
      requestId: 'pair-request-1',
    };

    it('probes hardware status and reconnects after a QR pair scan clears', async () => {
      mockCheckHardwareStatus.mockResolvedValue(true);
      mockConnectHardware.mockResolvedValue([
        {
          address: '0x2222222222222222222222222222222222222222',
          index: 0,
        },
      ]);

      const base = createMockState();
      const store = configureStore({
        ...base,
        metamask: {
          ...base.metamask,
          activeQrCodeScanRequest: pairScanRequest,
        },
      });
      renderWithProvider(<ConnectHardwareForm />, store);

      await act(async () => {
        store.dispatch({
          type: UPDATE_METAMASK_STATE,
          value: { activeQrCodeScanRequest: null },
        });
      });

      await waitFor(() => {
        expect(mockCheckHardwareStatus).toHaveBeenCalled();
      });

      await waitFor(() => {
        expect(mockConnectHardwareAction).toHaveBeenCalledWith(
          HardwareDeviceNames.qr,
          0,
          DEFAULT_HD_PATH,
          false,
          expect.any(Function),
        );
      });
    });
  });

  describe('exported HD path constants', () => {
    it('exports LEDGER_HD_PATHS with correct entries', () => {
      expect(LEDGER_HD_PATHS).toStrictEqual([
        { name: 'Ledger Live', value: LEDGER_LIVE_PATH },
        { name: 'Legacy (MEW / MyCrypto)', value: MEW_PATH },
        {
          name: `BIP44 Standard (e.g. MetaMask, Trezor)`,
          value: BIP44_PATH,
        },
      ]);
    });

    it('exports LATTICE_HD_PATHS with correct entries', () => {
      expect(LATTICE_HD_PATHS).toStrictEqual([
        {
          name: `Standard (${LATTICE_STANDARD_BIP44_PATH})`,
          value: LATTICE_STANDARD_BIP44_PATH,
        },
        {
          name: `Ledger Live (${LATTICE_LEDGER_LIVE_PATH})`,
          value: LATTICE_LEDGER_LIVE_PATH,
        },
        {
          name: `Ledger Legacy (${LATTICE_MEW_PATH})`,
          value: LATTICE_MEW_PATH,
        },
      ]);
    });

    it('exports TREZOR_HD_PATHS with correct entries', () => {
      expect(TREZOR_HD_PATHS).toStrictEqual([
        {
          name: `BIP44 Standard (e.g. MetaMask, Trezor)`,
          value: BIP44_PATH,
        },
        { name: `Legacy (Ledger / MEW / MyCrypto)`, value: MEW_PATH },
        { name: `Trezor Testnets`, value: TREZOR_TESTNET_PATH },
      ]);
    });
  });

  describe('initial render', () => {
    it('render matches snapshot', () => {
      const mockStore = configureMockStore([thunk])(createMockState());
      const { container } = renderWithProvider(
        <ConnectHardwareForm />,
        mockStore,
      );
      expect(container).toMatchSnapshot();
    });

    it('renders SelectHardware when no accounts are loaded', () => {
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);
      expect(screen.getByText(tEn('hardwareWallets'))).toBeInTheDocument();
    });

    it('does not auto-select or auto-connect a device on mount', async () => {
      mockCheckHardwareStatus.mockReset().mockResolvedValue(true);
      mockConnectHardware.mockReset();
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      expect(mockCheckHardwareStatus).not.toHaveBeenCalled();
      expect(mockConnectHardwareAction).not.toHaveBeenCalled();
      expect(screen.getByText(tEn('hardwareWallets'))).toBeInTheDocument();
    });

    it('ignores stale account fetches after a newer device selection starts', async () => {
      let resolveLedgerFetch: (
        value: { address: string; index: number }[],
      ) => void;
      const deferredLedgerFetch = new Promise<
        { address: string; index: number }[]
      >((resolve) => {
        resolveLedgerFetch = resolve;
      });

      mockCheckHardwareStatus.mockReset().mockResolvedValue(false);
      mockConnectHardware
        .mockReset()
        .mockImplementationOnce(() => deferredLedgerFetch)
        .mockResolvedValueOnce([
          {
            address: '0x2222222222222222222222222222222222222222',
            index: 0,
          },
        ]);

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));
      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        const accountItems = screen.getAllByTestId('hw-account-list__item');
        expect(accountItems).toHaveLength(1);
        expect(accountItems[0]).toHaveTextContent('0x22...2222');
      });

      await act(async () => {
        resolveLedgerFetch?.([
          {
            address: '0x1111111111111111111111111111111111111111',
            index: 0,
          },
        ]);
      });

      await waitFor(() => {
        const accountItems = screen.getAllByTestId('hw-account-list__item');
        expect(accountItems).toHaveLength(1);
        expect(accountItems[0]).toHaveTextContent('0x22...2222');
        expect(accountItems[0]).not.toHaveTextContent('0x11...1111');
      });
    });

    it('does not start a duplicate fetch when the same device is selected again while pending', async () => {
      let resolveLedgerFetch: (
        value: { address: string; index: number }[],
      ) => void;
      const deferredLedgerFetch = new Promise<
        { address: string; index: number }[]
      >((resolve) => {
        resolveLedgerFetch = resolve;
      });

      mockCheckHardwareStatus.mockReset().mockResolvedValue(false);
      mockConnectHardware
        .mockReset()
        .mockImplementation(() => deferredLedgerFetch);
      mockConnectHardwareAction.mockClear();

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));
      connectToDevice(tEn('ledger'));

      expect(
        mockConnectHardwareAction.mock.calls.filter(
          (call: unknown[]) => call[0] === HardwareDeviceNames.ledger,
        ),
      ).toHaveLength(1);

      await act(async () => {
        resolveLedgerFetch?.([]);
      });
    });

    it('ignores stale rejected fetches after a newer device selection succeeds', async () => {
      let rejectLedgerFetch: (reason?: Error) => void;
      const deferredLedgerFetch = new Promise<
        { address: string; index: number }[]
      >((_, reject) => {
        rejectLedgerFetch = reject;
      });

      mockCheckHardwareStatus.mockReset().mockResolvedValue(false);
      mockConnectHardware
        .mockReset()
        .mockImplementationOnce(() => deferredLedgerFetch)
        .mockResolvedValueOnce([
          {
            address: '0x2222222222222222222222222222222222222222',
            index: 0,
          },
        ]);

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));
      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        const accountItems = screen.getAllByTestId('hw-account-list__item');
        expect(accountItems).toHaveLength(1);
        expect(accountItems[0]).toHaveTextContent('0x22...2222');
      });

      await act(async () => {
        rejectLedgerFetch?.(new Error('stale ledger error'));
      });

      await waitFor(() => {
        const accountItems = screen.getAllByTestId('hw-account-list__item');
        expect(accountItems).toHaveLength(1);
        expect(accountItems[0]).toHaveTextContent('0x22...2222');
      });

      expect(screen.queryByText('stale ledger error')).not.toBeInTheDocument();
    });

    it('detects Firefox user agent on mount and shows warning for Ledger', async () => {
      jest
        .spyOn(window.navigator, 'userAgent', 'get')
        .mockReturnValue(
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:95.0) Gecko/20100101 Firefox/95.0',
        );

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));
      await waitFor(() => {
        expect(
          screen.getByText(tEn('ledgerFirefoxNotSupportedTitle')),
        ).toBeInTheDocument();
      });

      jest.restoreAllMocks();
    });
  });

  describe('back button', () => {
    it('navigates back when location has a non-default key', () => {
      mockLocationKey = 'abc123';

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      const closeButton = screen.getByTestId('hardware-connect-close-btn');
      fireEvent.click(closeButton);

      expect(mockUseNavigate).toHaveBeenCalledWith(-1);
    });

    it('navigates to choose wallet type page on initial page load', () => {
      mockLocationKey = 'default';

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      const closeButton = screen.getByTestId('hardware-connect-close-btn');
      fireEvent.click(closeButton);

      expect(mockUseNavigate).toHaveBeenCalledWith('/choose-new-wallet-type', {
        replace: true,
        state: { fromFreshTab: true },
      });
    });
  });

  describe('connectToHardwareWallet', () => {
    it('calls connectHardware when a device is selected', async () => {
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(mockConnectHardware).toHaveBeenCalled();
      });
    });

    it('does not call connectHardware again when accounts are already loaded', async () => {
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        expect(
          screen.getAllByText(tEn('selectAnAccount')).length,
        ).toBeGreaterThan(0);
      });

      mockConnectHardware.mockClear();

      const cancelButton = screen.getByText(tEn('cancel'));
      expect(cancelButton).toBeInTheDocument();
    });

    it('transitions to account list on successful connection', async () => {
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getAllByText(tEn('selectAnAccount')).length,
        ).toBeGreaterThan(0);
      });

      expect(screen.getAllByTestId('hw-account-list__item')).toHaveLength(5);
    });
  });

  describe('device query param', () => {
    it('connects to the requested device on mount without requesting WebHID access', async () => {
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      await waitFor(() => {
        expect(screen.getAllByTestId('hw-account-list__item')).toHaveLength(5);
      });
      expect(mockConnectHardwareAction).toHaveBeenCalledTimes(1);
      expect(mockConnectHardwareAction).toHaveBeenCalledWith(
        HardwareDeviceNames.ledger,
        0,
        DEFAULT_HD_PATH,
        false,
        expect.any(Function),
      );
    });

    it('shows the device selection with the error when the connection fails', async () => {
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockConnectHardware.mockRejectedValue(new Error('Mock connection error'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      await waitFor(() => {
        expect(screen.getByText('Mock connection error')).toBeInTheDocument();
      });
      expect(
        screen.getByTestId('connect-hardware-wallet-ledger'),
      ).toBeInTheDocument();
    });

    it('shows the recovery modal instead of connecting when the device is not ready', async () => {
      const deviceError = createHardwareWalletError(
        ErrorCode.AuthenticationDeviceLocked,
        HardwareWalletType.Ledger,
        'Device is locked',
      );
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockEnsureDeviceReady.mockRejectedValue(deviceError);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      await waitFor(() => {
        expect(mockShowErrorModal).toHaveBeenCalledWith(deviceError, {
          ensureDeviceReady: expect.any(Function),
        });
      });
      expect(mockConnectHardwareAction).not.toHaveBeenCalled();
      expect(
        screen.getByTestId('connect-hardware-wallet-ledger'),
      ).toBeInTheDocument();
    });

    it('shows the recovery modal when the device adapter cannot be created', async () => {
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockCreateAdapterForHardwareWalletType.mockImplementationOnce(() => {
        throw new Error('Unsupported transport');
      });
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      await waitFor(() => {
        expect(mockShowErrorModal).toHaveBeenCalledWith(
          expect.any(HardwareWalletError),
          { ensureDeviceReady: expect.any(Function) },
        );
      });
      expect(mockConnectHardwareAction).not.toHaveBeenCalled();
    });

    it('lists the accounts once a retry from the recovery modal finds the device ready', async () => {
      mockSearch = `device=${HardwareDeviceNames.trezor}`;
      mockEnsureDeviceReady.mockRejectedValue(
        createHardwareWalletError(
          ErrorCode.DeviceDisconnected,
          HardwareWalletType.Trezor,
          'Trezor device not found',
        ),
      );
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      await waitFor(() => {
        expect(mockShowErrorModal).toHaveBeenCalled();
      });
      const { ensureDeviceReady } = mockShowErrorModal.mock.calls[0][1];

      // Still not ready
      expect(await ensureDeviceReady()).toBe(false);
      expect(mockConnectHardwareAction).not.toHaveBeenCalled();

      mockEnsureDeviceReady.mockResolvedValue(true);
      let isReady;
      await act(async () => {
        isReady = await ensureDeviceReady();
      });

      expect(isReady).toBe(true);
      await waitFor(() => {
        expect(screen.getAllByTestId('hw-account-list__item')).toHaveLength(5);
      });
      expect(mockConnectHardwareAction).toHaveBeenCalledWith(
        HardwareDeviceNames.trezor,
        0,
        DEFAULT_HD_PATH,
        false,
        expect.any(Function),
      );
    });

    it('dismisses the recovery modal when leaving the page', async () => {
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockEnsureDeviceReady.mockRejectedValue(
        createHardwareWalletError(
          ErrorCode.DeviceDisconnected,
          HardwareWalletType.Ledger,
          'Ledger device not found',
        ),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      const { unmount } = renderWithProvider(
        <ConnectHardwareForm />,
        mockStore,
      );

      await waitFor(() => {
        expect(mockShowErrorModal).toHaveBeenCalled();
      });
      const { ensureDeviceReady } = mockShowErrorModal.mock.calls[0][1];
      unmount();

      expect(mockDismissErrorModal).toHaveBeenCalledTimes(1);

      // A retry from a modal left behind does not connect.
      mockEnsureDeviceReady.mockResolvedValue(true);
      await ensureDeviceReady();
      expect(mockConnectHardwareAction).not.toHaveBeenCalled();
    });

    it('does nothing when the page closes while the check is running', async () => {
      let resolveReady: (isReady: boolean) => void = () => undefined;
      mockEnsureDeviceReady.mockReturnValue(
        new Promise((resolve) => {
          resolveReady = resolve;
        }),
      );
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      const mockStore = configureMockStore([thunk])(createMockState());
      const { unmount } = renderWithProvider(
        <ConnectHardwareForm />,
        mockStore,
      );

      unmount();
      await act(async () => {
        resolveReady(true);
      });

      expect(mockConnectHardwareAction).not.toHaveBeenCalled();
      expect(mockShowErrorModal).not.toHaveBeenCalled();
      expect(mockDismissErrorModal).not.toHaveBeenCalled();
    });

    it('connects to devices without a connection state without checking them', async () => {
      mockSearch = `device=${HardwareDeviceNames.qr}`;
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      await waitFor(() => {
        expect(mockConnectHardwareAction).toHaveBeenCalledWith(
          HardwareDeviceNames.qr,
          0,
          DEFAULT_HD_PATH,
          false,
          expect.any(Function),
        );
      });
      expect(mockEnsureDeviceReady).not.toHaveBeenCalled();
    });

    it('does not override a device picked while the check is running', async () => {
      let resolveReady: (isReady: boolean) => void = () => undefined;
      mockEnsureDeviceReady.mockReturnValue(
        new Promise((resolve) => {
          resolveReady = resolve;
        }),
      );
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));
      await waitFor(() => {
        expect(screen.getAllByTestId('hw-account-list__item')).toHaveLength(5);
      });

      await act(async () => {
        resolveReady(true);
      });

      expect(mockConnectHardwareAction).toHaveBeenCalledTimes(1);
      expect(mockConnectHardwareAction).toHaveBeenCalledWith(
        HardwareDeviceNames.trezor,
        0,
        DEFAULT_HD_PATH,
        true,
        expect.any(Function),
      );
    });

    it('does not show the recovery modal when the check fails after a device is picked', async () => {
      let rejectReady: (error: Error) => void = () => undefined;
      mockEnsureDeviceReady.mockReturnValue(
        new Promise((_resolve, reject) => {
          rejectReady = reject;
        }),
      );
      mockSearch = `device=${HardwareDeviceNames.ledger}`;
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));
      await waitFor(() => {
        expect(screen.getAllByTestId('hw-account-list__item')).toHaveLength(5);
      });

      await act(async () => {
        rejectReady(
          createHardwareWalletError(
            ErrorCode.AuthenticationDeviceLocked,
            HardwareWalletType.Ledger,
            'Device is locked',
          ),
        );
      });

      expect(mockShowErrorModal).not.toHaveBeenCalled();
      expect(screen.getAllByTestId('hw-account-list__item')).toHaveLength(5);
    });

    it('ignores unknown devices', () => {
      mockSearch = 'device=unknown';
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      expect(mockConnectHardwareAction).not.toHaveBeenCalled();
      expect(screen.getByText(tEn('hardwareWallets'))).toBeInTheDocument();
    });
  });

  describe('getPage error handling', () => {
    it('shows the acknowledge-only modal instead of inline text for DeviceMultipleConnected', async () => {
      const blockedError = createHardwareWalletError(
        ErrorCode.DeviceMultipleConnected,
        HardwareWalletType.Ledger,
      );
      mockConnectHardware.mockRejectedValue(blockedError);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(mockShowErrorModal).toHaveBeenCalledWith(
          expect.objectContaining({ code: ErrorCode.DeviceMultipleConnected }),
        );
      });
      expect(
        screen.queryByText(blockedError.userMessage),
      ).not.toBeInTheDocument();
    });

    it('displays a generic error message', async () => {
      mockConnectHardware.mockRejectedValue(new Error('Something went wrong'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        expect(
          screen.getByText(tEn('hardwareWalletErrorUnknownErrorTitle')),
        ).toBeInTheDocument();
      });
    });

    it('displays ledgerLocked error for LEDGER_LOCKED', async () => {
      mockConnectHardware.mockRejectedValue(new Error('LEDGER_LOCKED'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(screen.getByText(tEn('ledgerLocked'))).toBeInTheDocument();
      });
    });

    it('displays ledgerLocked error for LEDGER_WRONG_APP', async () => {
      mockConnectHardware.mockRejectedValue(new Error('LEDGER_WRONG_APP'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(screen.getByText(tEn('ledgerLocked'))).toBeInTheDocument();
      });
    });

    it('displays ledgerTimeout error for timeout errors', async () => {
      mockConnectHardware.mockRejectedValue(
        new Error('Connection timeout occurred'),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(screen.getByText(tEn('ledgerTimeout'))).toBeInTheDocument();
      });
    });

    it('displays the generic timeout error for non-Ledger timeout errors', async () => {
      mockConnectHardware.mockRejectedValue(
        new Error('Trezor getPublicKey timed out after 120000 ms'),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        expect(
          screen.getByText(tEn('hardwareWalletConnectionTimeout')),
        ).toBeInTheDocument();
      });
      expect(screen.queryByText(tEn('ledgerTimeout'))).not.toBeInTheDocument();
    });

    it('displays U2F error message for non-Firefox browser', async () => {
      mockConnectHardware.mockRejectedValue(new Error('U2F Error'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getByText(
            'We had trouble connecting to your ledger, try reviewing',
            { exact: false },
          ),
        ).toBeInTheDocument();
      });
    });

    it('displays Firefox Not Supported warning when clicking Ledger on Firefox', async () => {
      jest
        .spyOn(window.navigator, 'userAgent', 'get')
        .mockReturnValue(
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:95.0) Gecko/20100101 Firefox/95.0',
        );

      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getByText(tEn('ledgerFirefoxNotSupportedTitle')),
        ).toBeInTheDocument();
      });

      jest.restoreAllMocks();
    });

    it('sets browserSupported to false for "Window blocked" error', async () => {
      mockConnectHardware.mockRejectedValue(new Error('Window blocked'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getByText(tEn('browserNotSupported')),
        ).toBeInTheDocument();
      });
    });

    it('displays QRHardwarePubkeyAccountOutOfRange for keystone pubkey error', async () => {
      mockConnectHardware.mockRejectedValue(
        new Error('KeystoneError#pubkey_account.no_expected_account'),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getByText(tEn('QRHardwarePubkeyAccountOutOfRange')),
        ).toBeInTheDocument();
      });
    });

    it('displays youNeedToAllowCameraAccess when QR camera permission was denied', async () => {
      mockConnectHardware.mockRejectedValue(
        createHardwareWalletError(
          ErrorCode.PermissionCameraDenied,
          HardwareWalletType.Qr,
        ),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice('QRCode');

      await waitFor(() => {
        expect(
          screen.getByText(tEn('youNeedToAllowCameraAccess')),
        ).toBeInTheDocument();
      });
    });

    it('displays youNeedToAllowCameraAccess when QR camera permission prompt was dismissed', async () => {
      mockConnectHardware.mockRejectedValue(
        createHardwareWalletError(
          ErrorCode.PermissionCameraPromptDismissed,
          HardwareWalletType.Qr,
        ),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice('QRCode');

      await waitFor(() => {
        expect(
          screen.getByText(tEn('youNeedToAllowCameraAccess')),
        ).toBeInTheDocument();
      });
    });

    it('ignores "Window closed" error silently', async () => {
      mockConnectHardware.mockRejectedValue(new Error('Window closed'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(mockConnectHardware).toHaveBeenCalled();
      });

      expect(screen.queryByText('Window closed')).not.toBeInTheDocument();
    });

    it('ignores "Popup closed" error silently', async () => {
      mockConnectHardware.mockRejectedValue(new Error('Popup closed'));
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(mockConnectHardware).toHaveBeenCalled();
      });

      expect(screen.queryByText('Popup closed')).not.toBeInTheDocument();
    });

    it('ignores KeystoneError#sync_cancel error silently', async () => {
      mockConnectHardware.mockRejectedValue(
        new Error('KeystoneError#sync_cancel'),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(mockConnectHardware).toHaveBeenCalled();
      });

      expect(
        screen.queryByText('KeystoneError#sync_cancel'),
      ).not.toBeInTheDocument();
    });

    it('displays mapped message when ledger error code is found', async () => {
      mockConnectHardware.mockRejectedValue(
        new Error('Error with code 0x6501'),
      );
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getByText(
            'Ethereum app is out of date. Please update it to continue.',
          ),
        ).toBeInTheDocument();
      });
    });
  });

  describe('Ledger account import error handling', () => {
    for (const errorType of ['hardware wallet error', 'serialized RPC error']) {
      it(`shows the acknowledge-only modal for a multiple-device ${errorType}`, async () => {
        const blockedError = createHardwareWalletError(
          ErrorCode.DeviceMultipleConnected,
          HardwareWalletType.Ledger,
        );
        const error =
          errorType === 'hardware wallet error'
            ? blockedError
            : {
                code: -32603,
                message: blockedError.message,
                data: {
                  code: blockedError.code,
                  severity: blockedError.severity,
                  category: blockedError.category,
                  userMessage: blockedError.userMessage,
                },
              };
        mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
        mockUnlockHardwareWalletAccounts.mockRejectedValueOnce(error);
        const mockStore = configureMockStore([thunk])(createMockState());
        renderWithProvider(<ConnectHardwareForm />, mockStore);

        connectToDevice(tEn('ledger'));
        const account = (
          await screen.findAllByTestId('hw-account-list__item')
        )[0];
        fireEvent.click(within(account).getByRole('checkbox'));
        fireEvent.click(screen.getByText(tEn('unlock')));

        await waitFor(() => {
          expect(mockShowErrorModal).toHaveBeenCalledWith(
            expect.objectContaining({
              code: ErrorCode.DeviceMultipleConnected,
            }),
          );
        });
        expect(
          screen.queryByText(blockedError.userMessage),
        ).not.toBeInTheDocument();
        expect(mockUseNavigate).not.toHaveBeenCalled();
      });
    }
  });

  describe('account list interactions', () => {
    let mockStore: ReturnType<ReturnType<typeof configureMockStore>>;

    beforeEach(async () => {
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        expect(
          screen.getAllByText(tEn('selectAnAccount')).length,
        ).toBeGreaterThan(0);
      });
    });

    describe('onAccountChange', () => {
      it('toggles account selection when clicking a checkbox', () => {
        const checkboxes = screen.getAllByTestId('hw-account-list__item');
        expect(checkboxes).toHaveLength(5);

        const firstCheckbox = checkboxes[0].querySelector(
          'input[type="checkbox"]',
        );
        if (firstCheckbox) {
          fireEvent.click(firstCheckbox);
        }
      });
    });

    describe('onUnlockAccounts', () => {
      it('disables unlock button when no accounts are selected', () => {
        const unlockButton = screen.getByRole('button', {
          name: tEn('unlock'),
        });
        expect(unlockButton).toBeDisabled();
      });

      it('navigates to home page on successful unlock', async () => {
        const checkboxes = screen.getAllByTestId('hw-account-list__item');
        const firstCheckbox = checkboxes[0].querySelector(
          'input[type="checkbox"]',
        );
        if (firstCheckbox) {
          fireEvent.click(firstCheckbox);
        }

        const unlockButton = screen.getByText(tEn('unlock'));
        fireEvent.click(unlockButton);

        await waitFor(() => {
          expect(mockUnlockHardwareWalletAccounts).toHaveBeenCalled();
        });

        await waitFor(() => {
          expect(mockUseNavigate).toHaveBeenCalledWith('/');
        });
      });

      it('displays error when unlockHardwareWalletAccounts fails', async () => {
        mockUnlockHardwareWalletAccounts.mockRejectedValueOnce(
          new Error('Unlock failed'),
        );

        const checkboxes = screen.getAllByTestId('hw-account-list__item');
        const firstCheckbox = checkboxes[0].querySelector(
          'input[type="checkbox"]',
        );
        if (firstCheckbox) {
          fireEvent.click(firstCheckbox);
        }

        const unlockButton = screen.getByText(tEn('unlock'));
        fireEvent.click(unlockButton);

        await waitFor(() => {
          expect(screen.getByText('Unlock failed')).toBeInTheDocument();
        });
      });

      it('passes a null hd path fallback when no path is selected', async () => {
        mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
        cleanup();

        const storeWithEmptyPath = configureMockStore([thunk])(
          createMockState({
            appState: {
              ...createMockState().appState,
              defaultHdPaths: {
                [HardwareDeviceNames.lattice]: DEFAULT_HD_PATH,
                [HardwareDeviceNames.ledger]: DEFAULT_HD_PATH,
                [HardwareDeviceNames.oneKey]: DEFAULT_HD_PATH,
                [HardwareDeviceNames.trezor]: '',
              },
            },
          }),
        );

        renderWithProvider(<ConnectHardwareForm />, storeWithEmptyPath);

        connectToDevice(tEn('trezor'));

        await waitFor(() => {
          expect(
            screen.getAllByText(tEn('selectAnAccount')).length,
          ).toBeGreaterThan(0);
        });

        const checkboxes = screen.getAllByTestId('hw-account-list__item');
        const firstCheckbox = checkboxes[0].querySelector(
          'input[type="checkbox"]',
        );
        if (firstCheckbox) {
          fireEvent.click(firstCheckbox);
        }

        fireEvent.click(
          screen.getByTestId('connect-hardware-account-list-unlock-btn'),
        );

        await waitFor(() => {
          expect(mockUnlockHardwareWalletAccountsAction).toHaveBeenCalledWith(
            [0],
            HardwareDeviceNames.trezor,
            null,
            '',
          );
        });
      });
    });

    describe('onCancel', () => {
      it('returns to device selection view on cancel', async () => {
        const cancelButton = screen.getByTestId(
          'connect-hardware-account-list-cancel-btn',
        );
        fireEvent.click(cancelButton);

        await waitFor(() => {
          expect(screen.getByText(tEn('hardwareWallets'))).toBeInTheDocument();
        });
      });
    });

    describe('onForgetDevice', () => {
      it('resets state and goes back to device selection on success', async () => {
        const forgetButton = screen.getByTestId(
          'hardware-forget-device-button',
        );
        fireEvent.click(forgetButton);

        await waitFor(() => {
          expect(mockForgetDevice).toHaveBeenCalled();
        });

        await waitFor(() => {
          expect(screen.getByText(tEn('hardwareWallets'))).toBeInTheDocument();
        });
      });

      it('displays error when forgetDevice fails', async () => {
        mockForgetDevice.mockRejectedValueOnce(new Error('Forget failed'));

        const forgetButton = screen.getByTestId(
          'hardware-forget-device-button',
        );
        fireEvent.click(forgetButton);

        await waitFor(() => {
          expect(screen.getByText('Forget failed')).toBeInTheDocument();
        });
      });
    });

    describe('pagination', () => {
      it('disables Previous button on the first page', () => {
        expect(
          screen.getByTestId('hw-list-pagination__prev-button'),
        ).toBeDisabled();
      });
    });
  });

  describe('QR Hardware Wallet', () => {
    it('calls connectHardware when Keystone wallet option is clicked', async () => {
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice('QRCode');

      await waitFor(() => {
        expect(mockConnectHardwareAction).toHaveBeenCalled();
      });
    });
  });

  describe('showTemporaryAlert', () => {
    it('dispatches showAlert on first hardware connection', async () => {
      mockConnectHardware.mockResolvedValue(MOCK_ACCOUNTS);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('ledger'));

      await waitFor(() => {
        expect(
          screen.getAllByText(tEn('selectAnAccount')).length,
        ).toBeGreaterThan(0);
      });

      const showAlertAction = mockStore
        .getActions()
        .find((action: { type: string }) => action.type === 'SHOW_ALERT');
      expect(showAlertAction).toBeDefined();
    });
  });

  describe('onAccountRestriction', () => {
    it('displays ledgerAccountRestriction error when Next is clicked with fewer than 5 accounts', async () => {
      const threeAccounts = MOCK_ACCOUNTS.slice(0, 3);
      mockConnectHardware.mockResolvedValue(threeAccounts);
      const mockStore = configureMockStore([thunk])(createMockState());
      renderWithProvider(<ConnectHardwareForm />, mockStore);

      connectToDevice(tEn('trezor'));

      await waitFor(() => {
        expect(
          screen.getAllByText(tEn('selectAnAccount')).length,
        ).toBeGreaterThan(0);
      });

      const nextButton = screen.getByText(`${tEn('next')} >`);
      fireEvent.click(nextButton);

      expect(
        screen.getByText(tEn('ledgerAccountRestriction')),
      ).toBeInTheDocument();
    });

    describe('Ledger error handling (toHardwareWalletError)', () => {
      it('displays SDK userMessage when Ledger error has a mapped status code (e.g. 0x6a83 wrong app)', async () => {
        mockConnectHardware.mockRejectedValue(
          new Error('Ledger device: UNKNOWN_ERROR (0x6a83)'),
        );
        const mockStore = configureMockStore([thunk])(createMockState());

        renderWithProvider(<ConnectHardwareForm />, mockStore);

        connectToDevice(tEn('ledger'));

        await waitFor(() => {
          expect(
            screen.getByText(
              'Ethereum app is closed. Please open it to continue.',
            ),
          ).toBeInTheDocument();
        });
      });

      it('displays original error message when Ledger error maps to Unknown or ConnectionClosed (e.g. no app open)', async () => {
        const appClosedMessage = 'Ledger: App closed or connection issue';
        mockConnectHardware.mockRejectedValue(new Error(appClosedMessage));
        const mockStore = configureMockStore([thunk])(createMockState());

        renderWithProvider(<ConnectHardwareForm />, mockStore);

        connectToDevice(tEn('ledger'));

        await waitFor(() => {
          expect(screen.getByText(appClosedMessage)).toBeInTheDocument();
        });
      });
    });
  });
});
