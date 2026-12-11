import { getDefaultQrSyncControllerState } from '../../../app/scripts/controllers/qr-sync/metadata';
import { selectQrSyncIsOnboardingCompleted } from './qr-sync';

describe('qr-sync selectors', () => {
  describe('selectQrSyncIsOnboardingCompleted', () => {
    it('returns false when syncOffer is null', () => {
      const state = {
        metamask: getDefaultQrSyncControllerState(),
      };

      expect(selectQrSyncIsOnboardingCompleted(state)).toBe(false);
    });

    it('returns true when syncOffer.isOnboardingCompleted is true', () => {
      const state = {
        metamask: {
          ...getDefaultQrSyncControllerState(),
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
          ...getDefaultQrSyncControllerState(),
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
