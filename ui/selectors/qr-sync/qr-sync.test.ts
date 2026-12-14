import {
  QR_SYNC_PHASES,
  QR_SYNC_RESUMABLE_PHASES,
  type QrSyncPhase,
} from '../../../shared/constants/qr-sync';
import { selectIsQrSyncResumable } from './qr-sync';

describe('qr-sync selectors', () => {
  describe('selectIsQrSyncResumable', () => {
    for (const qrSyncPhase of QR_SYNC_RESUMABLE_PHASES) {
      it(`returns true when qrSyncPhase is ${qrSyncPhase}`, () => {
        expect(
          selectIsQrSyncResumable({
            metamask: { qrSyncPhase },
          } as Parameters<typeof selectIsQrSyncResumable>[0]),
        ).toBe(true);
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
      it(`returns false when qrSyncPhase is ${qrSyncPhase}`, () => {
        expect(
          selectIsQrSyncResumable({
            metamask: { qrSyncPhase },
          } as Parameters<typeof selectIsQrSyncResumable>[0]),
        ).toBe(false);
      });
    }

    it('returns false when qrSyncPhase is undefined', () => {
      expect(
        selectIsQrSyncResumable({
          metamask: {},
        } as Parameters<typeof selectIsQrSyncResumable>[0]),
      ).toBe(false);
    });
  });
});
