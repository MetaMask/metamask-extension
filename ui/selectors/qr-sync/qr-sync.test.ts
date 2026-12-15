// eslint-disable-next-line import-x/no-restricted-paths
import { QrSyncConnectionStatus } from '../../../app/scripts/controllers/qr-sync/constants';
import { QR_SYNC_PHASES } from '../../../shared/constants/qr-sync';
import { selectQrSyncIsOnboardingCompleted } from './qr-sync';

const DefaultQrSyncState = {
  qrSyncPhase: QR_SYNC_PHASES.IDLE,
  qrSyncConnectionStatus: QrSyncConnectionStatus.DISCONNECTED,
  qrSyncSessionId: null,
  qrSyncCreatedAt: null,
  qrSyncExpiresAt: null,
  qrSyncUpdatedAt: null,
  qrSyncQrPayload: null,
  syncOffer: null,
  qrSyncSelectedAccountGroupIds: [],
  qrSyncError: null,
};

describe('qr-sync selectors', () => {
  describe('selectQrSyncIsOnboardingCompleted', () => {
    it('returns false when syncOffer is null', () => {
      const state = {
        metamask: DefaultQrSyncState,
      };

      expect(selectQrSyncIsOnboardingCompleted(state)).toBe(false);
    });

    it('returns true when syncOffer.isOnboardingCompleted is true', () => {
      const state = {
        metamask: {
          ...DefaultQrSyncState,
          syncOffer: {
            sessionId: 'session-1',
            isOnboardingCompleted: true,
          },
        },
      };

      expect(selectQrSyncIsOnboardingCompleted(state)).toBe(true);
    });

    it('returns false when syncOffer.isOnboardingCompleted is false', () => {
      const state = {
        metamask: {
          ...DefaultQrSyncState,
          syncOffer: {
            sessionId: 'session-1',
            isOnboardingCompleted: false,
          },
        },
      };

      expect(selectQrSyncIsOnboardingCompleted(state)).toBe(false);
    });
  });
});
