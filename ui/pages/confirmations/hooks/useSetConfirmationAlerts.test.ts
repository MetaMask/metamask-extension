import { getMockPersonalSignConfirmStateForRequest } from '../../../../test/data/confirmations/helper';
import { renderHookWithConfirmContextProvider } from '../../../../test/lib/confirmations/render-helpers';
import { unapprovedPersonalSignMsg } from '../../../../test/data/confirmations/personal_sign';
import {
  Alert,
  clearAlerts,
  updateAlerts,
} from '../../../ducks/confirm-alerts/confirm-alerts';
import { Severity } from '../../../helpers/constants/design-system';
import { useDispatch } from '../../../store/hooks';
import useSetConfirmationAlerts from './useSetConfirmationAlerts';
import useConfirmationAlerts from './useConfirmationAlerts';
import { useIsMaxTokenFeePending } from './send/useIsMaxTokenFeePending';

jest.mock('../../../store/hooks', () => ({
  useDispatch: jest.fn(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
}));
jest.mock('./send/useIsMaxTokenFeePending');
jest.mock('./useConfirmationAlerts', () => ({
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: jest.fn(),
}));

const alerts: Alert[] = [
  { key: 'Contract', severity: Severity.Info, message: 'Alert Info' },
];
const alertsMock = { [unapprovedPersonalSignMsg.id]: alerts };

const mockState = getMockPersonalSignConfirmStateForRequest(
  unapprovedPersonalSignMsg,
  {
    metamask: {},
    confirmAlerts: {
      alerts: alertsMock,
      confirmed: { [unapprovedPersonalSignMsg.id]: { Contract: false } },
    },
  },
);

describe('useSetConfirmationAlerts', () => {
  const useIsMaxTokenFeePendingMock = jest.mocked(useIsMaxTokenFeePending);

  beforeEach(() => {
    useIsMaxTokenFeePendingMock.mockReturnValue(false);
  });

  it('holds back alerts while a max token amount is being adjusted', () => {
    const mockDispatch = jest.fn();
    (useDispatch as jest.Mock).mockReturnValue(mockDispatch);
    (useConfirmationAlerts as jest.Mock).mockReturnValue(alerts);
    useIsMaxTokenFeePendingMock.mockReturnValue(true);

    renderHookWithConfirmContextProvider(
      () => useSetConfirmationAlerts(),
      mockState,
    );

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(
      updateAlerts(unapprovedPersonalSignMsg.id, []),
    );
  });

  it('updates confirmation alerts', () => {
    const mockDispatch = jest.fn();
    (useDispatch as jest.Mock).mockReturnValue(mockDispatch);
    (useConfirmationAlerts as jest.Mock).mockReturnValue(alerts);

    renderHookWithConfirmContextProvider(
      () => useSetConfirmationAlerts(),
      mockState,
    );

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(
      updateAlerts(unapprovedPersonalSignMsg.id, alerts),
    );
  });

  it('clears confirmation alerts on unmount', () => {
    const mockDispatch = jest.fn();
    (useDispatch as jest.Mock).mockReturnValue(mockDispatch);

    const { unmount } = renderHookWithConfirmContextProvider(
      () => useSetConfirmationAlerts(),
      mockState,
    );

    unmount();

    expect(mockDispatch).toHaveBeenCalledWith(
      clearAlerts(unapprovedPersonalSignMsg.id),
    );
  });
});
