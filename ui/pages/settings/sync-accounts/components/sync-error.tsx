import React from 'react';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonVariant,
  Text,
  TextAlign,
  TextColor,
  TextVariant,
  FontWeight,
  BoxFlexDirection,
  BoxAlignItems,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { selectQrSyncError } from '../../../../selectors/qr-sync/qr-sync';
import { QrSyncErrorCodes } from '../../../../../shared/constants/qr-sync';

type QrSyncErrorCode = (typeof QrSyncErrorCodes)[keyof typeof QrSyncErrorCodes];

type SyncErrorProps = {
  onRetry: () => void;
  onCancel: () => void;
};

// Codes present in QR_SYNC_ERROR_PHASE_OVERRIDES (e.g. QR_EXPIRED, OTP_EXPIRED)
// are routed back to an earlier step and never reach this screen, so they are
// intentionally omitted here.
const ERROR_CODE_TO_MESSAGE_KEY: Partial<Record<QrSyncErrorCode, string>> = {
  [QrSyncErrorCodes.CHANNEL_DISCONNECTED]: 'add_device_error_connection',
  [QrSyncErrorCodes.SESSION_EXPIRED]: 'add_device_error_expired',
  [QrSyncErrorCodes.OTP_INVALID]: 'add_device_error_invalid_code',
  [QrSyncErrorCodes.SYNC_REJECTED]: 'add_device_error_rejected',
  [QrSyncErrorCodes.SYNC_FAILED]: 'add_device_error_sync_failed',
  [QrSyncErrorCodes.UNKNOWN]: 'add_device_error_generic',
};

const SyncError = ({ onRetry, onCancel }: SyncErrorProps) => {
  const t = useI18nContext();
  const qrSyncError = useSelector(selectQrSyncError);

  const messageKey = qrSyncError
    ? (ERROR_CODE_TO_MESSAGE_KEY[qrSyncError.code] ??
      'add_device_error_generic')
    : 'add_device_error_generic';

  return (
    <Box
      alignItems={BoxAlignItems.Center}
      flexDirection={BoxFlexDirection.Column}
      paddingBottom={4}
      className="flex-1"
    >
      <Box
        // `w-full` gives the illustration a definite width to shrink within,
        // so `max-w-full` on the 370px image doesn't depend on the parent
        // layout when the popup or side panel is narrow.
        className="w-full min-w-0 flex-1 justify-center text-center"
        flexDirection={BoxFlexDirection.Column}
        alignItems={BoxAlignItems.Center}
        gap={6}
        data-testid="qr-sync-error-content"
      >
        <img
          src="./images/mfa-failure.svg"
          alt=""
          width={370}
          height={64}
          className="mx-auto h-auto max-w-full"
          data-testid="qr-sync-error-icon"
        />
        <Box
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Center}
          gap={1}
        >
          <Text
            variant={TextVariant.HeadingLg}
            color={TextColor.TextDefault}
            fontWeight={FontWeight.Bold}
            textAlign={TextAlign.Center}
          >
            {t('add_device_error_title')}
          </Text>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            fontWeight={FontWeight.Medium}
            textAlign={TextAlign.Center}
          >
            {t(messageKey)}
          </Text>
        </Box>
      </Box>
      <Box flexDirection={BoxFlexDirection.Column} gap={2} className="w-full">
        <Button className="w-full" onClick={onRetry}>
          {t('add_device_try_again')}
        </Button>
        <Button
          className="w-full"
          variant={ButtonVariant.Secondary}
          onClick={onCancel}
        >
          {t('cancel')}
        </Button>
      </Box>
    </Box>
  );
};

export default SyncError;
