import React from 'react';
import { useLocation } from 'react-router-dom';
import { act } from '@testing-library/react';
import { FeatureId } from '@metamask/bridge-controller';
import configureStore from '../../store/store';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import mockState from '../../../test/data/mock-state.json';
import { getEnvironmentType } from '../../../shared/lib/environment-type';
import { getIsQrSyncEnabled } from '../../../shared/lib/environment';
import {
  ENVIRONMENT_TYPE_FULLSCREEN,
  ENVIRONMENT_TYPE_NOTIFICATION,
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
} from '../../../shared/constants/app';
import {
  QR_SYNC_PHASES,
  QR_SYNC_RESUMABLE_PHASES,
  type QrSyncPhase,
} from '../../../shared/constants/qr-sync';
import {
  BATCH_SELL_REVIEW_ROUTE,
  BATCH_SELL_SELECT_ROUTE,
  CONFIRM_TRANSACTION_ROUTE,
  CROSS_CHAIN_SWAP_ROUTE,
  DEFAULT_ROUTE,
  PREPARE_SWAP_ROUTE,
  SYNC_ACCOUNTS_ROUTE,
} from '../../helpers/constants/routes';
import { resetBridgeController } from '../../ducks/bridge/actions';
import { UPDATE_METAMASK_STATE } from '../../store/actionConstants';
import type { MetaMaskReduxDispatch } from '../../store/store';
import { ConfirmationRouter } from './confirmation-router';

jest.mock('../../../shared/lib/environment-type', () => ({
  ...jest.requireActual('../../../shared/lib/environment-type'),
  getEnvironmentType: jest.fn(),
}));

jest.mock('../../../shared/lib/environment', () => ({
  ...jest.requireActual('../../../shared/lib/environment'),
  getIsQrSyncEnabled: jest.fn(),
}));

jest.mock('../../ducks/bridge/actions', () => ({
  resetBridgeController: jest.fn(() => ({
    type: 'RESET_BRIDGE_CONTROLLER',
  })),
}));

const SWAP_ROUTE = `${CROSS_CHAIN_SWAP_ROUTE}${PREPARE_SWAP_ROUTE}`;
const PENDING_APPROVAL_ID = 'testApprovalId';

const PathnameDisplay = () => {
  const { pathname } = useLocation();
  return <div data-testid="pathname">{pathname}</div>;
};

// A leftover batch-sell quote carries `featureId: 'batch_sell'`, which is what
// distinguishes it from a real in-progress swap quote.
const getMockQuotes = ({
  hasQuotes,
  hasBatchSellQuotes,
}: {
  hasQuotes: boolean;
  hasBatchSellQuotes: boolean;
}) => {
  if (hasBatchSellQuotes) {
    return [{ featureId: FeatureId.BATCH_SELL }];
  }
  return hasQuotes ? [{}] : [];
};

const renderConfirmationRouter = ({
  pathname,
  hasQuotes = false,
  hasBatchSellQuotes = false,
  hasPendingApproval = false,
  environmentType = ENVIRONMENT_TYPE_POPUP,
  isUnlocked = true,
  isQrSyncEnabled = true,
  qrSyncPhase = QR_SYNC_PHASES.IDLE,
}: {
  pathname: string;
  hasQuotes?: boolean;
  hasBatchSellQuotes?: boolean;
  hasPendingApproval?: boolean;
  environmentType?: string;
  isUnlocked?: boolean;
  isQrSyncEnabled?: boolean;
  qrSyncPhase?: QrSyncPhase;
}) => {
  (getEnvironmentType as jest.Mock).mockReturnValue(environmentType);
  (getIsQrSyncEnabled as jest.Mock).mockReturnValue(isQrSyncEnabled);

  const store = configureStore({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      isUnlocked,
      qrSyncPhase,
      ...(hasPendingApproval
        ? {}
        : { pendingApprovals: {}, pendingApprovalCount: 0, approvalFlows: [] }),
      // Batch sell fetches quotes through the bridge controller, so they land in
      // the same state that drives the swap redirect. A single entry is enough.
      // A leftover batch-sell quote carries `featureId: 'batch_sell'`, which is
      // what distinguishes it from a real in-progress swap quote.
      quotes: getMockQuotes({ hasQuotes, hasBatchSellQuotes }),
    },
  });

  const ui = (
    <>
      <ConfirmationRouter />
      <PathnameDisplay />
    </>
  );

  return { ...renderWithProvider(ui, store, pathname), store };
};

describe('ConfirmationRouter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('with bridge quotes in state', () => {
    it('redirects to the swap page from a non-exempted route in the popup', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasQuotes: true,
      });

      // `toHaveTextContent` does a substring match, and every route here
      // contains a `/`, so we compare `textContent` directly for an exact match.
      expect(getByTestId('pathname').textContent).toBe(SWAP_ROUTE);
    });

    it('stays on the batch sell review page', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: BATCH_SELL_REVIEW_ROUTE,
        hasQuotes: true,
      });

      expect(getByTestId('pathname').textContent).toBe(BATCH_SELL_REVIEW_ROUTE);
    });

    it('stays on the batch sell select page', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: BATCH_SELL_SELECT_ROUTE,
        hasQuotes: true,
      });

      expect(getByTestId('pathname').textContent).toBe(BATCH_SELL_SELECT_ROUTE);
    });

    it('does not redirect from a non-exempted route in fullscreen', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasQuotes: true,
        environmentType: ENVIRONMENT_TYPE_FULLSCREEN,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
    });

    it('does not redirect from a non-exempted route in the side panel', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasQuotes: true,
        environmentType: ENVIRONMENT_TYPE_SIDEPANEL,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
    });
  });

  describe('with a leftover batch-sell quote in state', () => {
    // Reproduces closing the popup mid-review and reopening it: the popup
    // cold-mounts at the home route, and the batch-sell quote fetched before
    // closing is still sitting in the (unmocked) BridgeController state.
    it('redirects home instead of the swap page from a non-exempted route in the popup', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasBatchSellQuotes: true,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
    });

    // The batch-sell page's `beforeunload` listener is the primary way this
    // state gets cleared, but it isn't reliable when the popup is dismissed
    // rather than fully unloaded. The router must reset it directly so a
    // leftover quote can't keep hijacking every future popup navigation.
    it('resets the bridge controller so the leftover quote does not keep hijacking future navigations', () => {
      renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasBatchSellQuotes: true,
      });

      expect(resetBridgeController).toHaveBeenCalled();
    });

    it('does not reset the bridge controller when there is nothing to redirect for', () => {
      renderConfirmationRouter({
        pathname: BATCH_SELL_REVIEW_ROUTE,
        hasBatchSellQuotes: true,
      });

      expect(resetBridgeController).not.toHaveBeenCalled();
    });

    // Simulates the real `resetBridgeController` thunk actually clearing the
    // quote from state (via the background state sync), rather than being a
    // pure no-op. Without dispatching a reset, this quote would keep
    // re-triggering the home redirect on every check and the pending
    // approval would never be shown.
    it('still navigates to the pending approval once the leftover quote is cleared', () => {
      (resetBridgeController as jest.Mock).mockImplementation(
        () => (dispatch: MetaMaskReduxDispatch) =>
          dispatch({
            type: UPDATE_METAMASK_STATE,
            value: { quotes: [] },
          }),
      );

      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasBatchSellQuotes: true,
        hasPendingApproval: true,
      });

      expect(getByTestId('pathname').textContent).toBe(
        `${CONFIRM_TRANSACTION_ROUTE}/${PENDING_APPROVAL_ID}`,
      );
    });

    it('stays on the batch sell review page', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: BATCH_SELL_REVIEW_ROUTE,
        hasBatchSellQuotes: true,
      });

      expect(getByTestId('pathname').textContent).toBe(BATCH_SELL_REVIEW_ROUTE);
    });

    it('does not redirect from a non-exempted route in fullscreen', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasBatchSellQuotes: true,
        environmentType: ENVIRONMENT_TYPE_FULLSCREEN,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
    });
  });

  describe('with a pending approval', () => {
    it('navigates to the confirmation from a non-exempted route', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasPendingApproval: true,
      });

      expect(getByTestId('pathname').textContent).toBe(
        `${CONFIRM_TRANSACTION_ROUTE}/${PENDING_APPROVAL_ID}`,
      );
    });

    it('leaves batch sell in place, so the confirmation is shown once the user exits', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: BATCH_SELL_REVIEW_ROUTE,
        hasPendingApproval: true,
      });

      expect(getByTestId('pathname').textContent).toBe(BATCH_SELL_REVIEW_ROUTE);
    });
  });

  describe('resume on popup open', () => {
    it('resumes swap after unlocking', () => {
      const { getByTestId, store } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        hasQuotes: true,
        isUnlocked: false,
      });

      // The unlock redirect would override a resume here
      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);

      act(() => {
        store.dispatch({
          type: UPDATE_METAMASK_STATE,
          value: { isUnlocked: true },
        });
      });

      expect(getByTestId('pathname').textContent).toBe(SWAP_ROUTE);
    });

    it('resumes QR sync after unlocking', () => {
      const { getByTestId, store } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        qrSyncPhase: QR_SYNC_PHASES.AWAITING_OTP_INPUT,
        isUnlocked: false,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);

      act(() => {
        store.dispatch({
          type: UPDATE_METAMASK_STATE,
          value: { isUnlocked: true },
        });
      });

      expect(getByTestId('pathname').textContent).toBe(SYNC_ACCOUNTS_ROUTE);
    });
  });

  describe('with an active QR sync session in state', () => {
    for (const qrSyncPhase of QR_SYNC_RESUMABLE_PHASES) {
      it(`resumes to the sync accounts page in the popup when qrSyncPhase is ${qrSyncPhase}`, () => {
        const { getByTestId } = renderConfirmationRouter({
          pathname: DEFAULT_ROUTE,
          environmentType: ENVIRONMENT_TYPE_POPUP,
          qrSyncPhase,
        });

        expect(getByTestId('pathname').textContent).toBe(SYNC_ACCOUNTS_ROUTE);
      });

      it(`resumes to the sync accounts page in the side panel when qrSyncPhase is ${qrSyncPhase}`, () => {
        const { getByTestId } = renderConfirmationRouter({
          pathname: DEFAULT_ROUTE,
          environmentType: ENVIRONMENT_TYPE_SIDEPANEL,
          qrSyncPhase,
        });

        expect(getByTestId('pathname').textContent).toBe(SYNC_ACCOUNTS_ROUTE);
      });
    }

    const nonResumablePhases: QrSyncPhase[] = [
      QR_SYNC_PHASES.IDLE,
      QR_SYNC_PHASES.DISPLAYING_QR,
      QR_SYNC_PHASES.COMPLETED,
      QR_SYNC_PHASES.CANCELLED,
      QR_SYNC_PHASES.FAILED,
    ];

    for (const qrSyncPhase of nonResumablePhases) {
      it(`stays on the default route in the popup when qrSyncPhase is ${qrSyncPhase}`, () => {
        const { getByTestId } = renderConfirmationRouter({
          pathname: DEFAULT_ROUTE,
          environmentType: ENVIRONMENT_TYPE_POPUP,
          qrSyncPhase,
        });

        expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
      });
    }

    it('does not redirect when QR sync is disabled', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        environmentType: ENVIRONMENT_TYPE_POPUP,
        isQrSyncEnabled: false,
        qrSyncPhase: QR_SYNC_PHASES.AWAITING_OTP_INPUT,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
    });

    it('does not redirect in fullscreen', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        environmentType: ENVIRONMENT_TYPE_FULLSCREEN,
        qrSyncPhase: QR_SYNC_PHASES.AWAITING_OTP_INPUT,
      });

      expect(getByTestId('pathname').textContent).toBe(DEFAULT_ROUTE);
    });

    it('does not hijack a notification window with a pending approval', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: DEFAULT_ROUTE,
        environmentType: ENVIRONMENT_TYPE_NOTIFICATION,
        hasPendingApproval: true,
        qrSyncPhase: QR_SYNC_PHASES.AWAITING_OTP_INPUT,
      });

      expect(getByTestId('pathname').textContent).toBe(
        `${CONFIRM_TRANSACTION_ROUTE}/${PENDING_APPROVAL_ID}`,
      );
    });

    it('stays on the sync accounts page when already there', () => {
      const { getByTestId } = renderConfirmationRouter({
        pathname: SYNC_ACCOUNTS_ROUTE,
        hasQuotes: true,
        hasPendingApproval: true,
        qrSyncPhase: QR_SYNC_PHASES.AWAITING_OTP_INPUT,
      });

      expect(getByTestId('pathname').textContent).toBe(SYNC_ACCOUNTS_ROUTE);
    });
  });
});
