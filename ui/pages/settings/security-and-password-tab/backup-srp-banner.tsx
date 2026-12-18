import React, { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Box } from '@metamask/design-system-react';
import {
  BannerAlert,
  BannerAlertSeverity,
} from '../../../components/component-library';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { getUnbackedUpWallets } from '../../../selectors/multi-srp/multi-srp';
import {
  ONBOARDING_REVIEW_SRP_ROUTE,
  SECURITY_AND_PASSWORD_ROUTE,
} from '../../../helpers/constants/routes';

const BackupSrpBanner = () => {
  const t = useI18nContext();
  const navigate = useNavigate();
  const unbackedUpWallets = useSelector(getUnbackedUpWallets);

  const firstUnbackedUpWallet = unbackedUpWallets[0];

  const handleBackUpNow = useCallback(() => {
    if (!firstUnbackedUpWallet) {
      return;
    }

    const params = new URLSearchParams({
      isFromReminder: 'true',
      isFromSettingsSecurity: 'true',
      keyringId: firstUnbackedUpWallet.keyringId,
      previousPage: SECURITY_AND_PASSWORD_ROUTE,
    });
    navigate(`${ONBOARDING_REVIEW_SRP_ROUTE}/?${params.toString()}`);
  }, [firstUnbackedUpWallet, navigate]);

  if (unbackedUpWallets.length === 0) {
    return null;
  }

  const title =
    unbackedUpWallets.length === 1
      ? t('securityBackupBannerSingleTitle', [firstUnbackedUpWallet.walletName])
      : t('securityBackupBannerMultipleTitle', [
          String(unbackedUpWallets.length),
        ]);

  return (
    <Box paddingHorizontal={4} paddingVertical={2}>
      <BannerAlert
        severity={BannerAlertSeverity.Danger}
        title={title}
        actionButtonLabel={t('backupNow')}
        actionButtonOnClick={handleBackUpNow}
        data-testid="security-backup-srp-banner"
      />
    </Box>
  );
};

export default BackupSrpBanner;
