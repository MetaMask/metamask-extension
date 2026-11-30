import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  getApprovalDashboardCoverage,
  type ApprovalDashboardChainResult,
  type ApprovalDashboardRecord,
} from '@metamask/phishing-controller';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { Content, Header, Page } from '../../components/multichain/pages/page';
import { useI18nContext } from '../../hooks/useI18nContext';
import { getIntlLocale } from '../../ducks/locale/locale';
import { GATOR_PERMISSIONS } from '../../helpers/constants/routes';
import { getIsTokenApprovalsDashboardEnabled } from '../../selectors/token-approvals/feature-flags';
import { TOKEN_APPROVALS_PAGE_SIZE } from './constants';
import { useApprovalDashboard } from './hooks/useApprovalDashboard';
import { ApprovalListItem } from './components/approval-list-item';
import {
  getChainName,
  groupApprovalsByRisk,
  RISK_GROUPS,
  type RiskGroup,
} from './utils';

const GROUP_TITLE_KEYS: Record<RiskGroup, string> = {
  malicious: 'tokenApprovalsGroupMalicious',
  warning: 'tokenApprovalsGroupWarning',
  open: 'tokenApprovalsGroupOpen',
};

const chainNames = (results: ApprovalDashboardChainResult[]) =>
  results.map(({ chainId }) => getChainName(chainId)).join(', ');

const ApprovalGroup = ({
  group,
  records,
}: {
  group: RiskGroup;
  records: ApprovalDashboardRecord[];
}) => {
  const t = useI18nContext();
  const [visible, setVisible] = useState(TOKEN_APPROVALS_PAGE_SIZE);

  if (records.length === 0) {
    return null;
  }

  const title = t(GROUP_TITLE_KEYS[group], [records.length]);
  return (
    <section
      aria-label={title}
      className="flex flex-col"
      data-testid={`token-approvals-group-${group}`}
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        className="px-4 pt-2"
      >
        {title}
      </Text>
      {records.slice(0, visible).map((record) => (
        <ApprovalListItem key={record.id} record={record} />
      ))}
      {records.length > visible && (
        <Box paddingHorizontal={4} paddingVertical={2}>
          <Button
            variant={ButtonVariant.Secondary}
            isFullWidth
            onClick={() =>
              setVisible((count) => count + TOKEN_APPROVALS_PAGE_SIZE)
            }
          >
            {t('tokenApprovalsShowMore', [records.length - visible])}
          </Button>
        </Box>
      )}
    </section>
  );
};

// A banner with a retry action when the failure is retryable.
const StatusBanner = ({
  retryable,
  onRetry,
  ...props
}: {
  retryable: boolean;
  onRetry: () => void;
  severity: BannerAlertSeverity;
  title: string;
  description: string;
  'data-testid': string;
}) => {
  const t = useI18nContext();
  return retryable ? (
    <BannerAlert
      {...props}
      actionButtonLabel={t('tokenApprovalsRetry')}
      actionButtonOnClick={onRetry}
    />
  ) : (
    <BannerAlert {...props} />
  );
};

const TokenApprovalsDashboard = () => {
  const t = useI18nContext();
  const navigate = useNavigate();
  const locale = useSelector(getIntlLocale);
  const { address, response, error, isLoading, refresh } =
    useApprovalDashboard();

  const retry = () => refresh();

  const renderBody = () => {
    if (!address) {
      return (
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="p-4"
          data-testid="token-approvals-no-evm-account"
        >
          {t('tokenApprovalsNoEvmAccount')}
        </Text>
      );
    }

    if (!response && error) {
      return (
        <Box padding={4}>
          <StatusBanner
            data-testid="token-approvals-error"
            severity={BannerAlertSeverity.Danger}
            title={t('tokenApprovalsErrorTitle')}
            description={t(
              error.code === 'incompatible_schema'
                ? 'tokenApprovalsErrorIncompatible'
                : 'tokenApprovalsErrorDescription',
            )}
            retryable={error.retryable}
            onRetry={retry}
          />
        </Box>
      );
    }

    if (!response) {
      return (
        <Box
          data-testid="token-approvals-loading"
          role="status"
          aria-label={t('tokenApprovalsLoading')}
          flexDirection={BoxFlexDirection.Column}
          justifyContent={BoxJustifyContent.Center}
          alignItems={BoxAlignItems.Center}
          padding={4}
          className="h-full"
        >
          <Icon
            name={IconName.Loading}
            color={IconColor.IconMuted}
            size={IconSize.Lg}
            className="animate-spin"
          />
        </Box>
      );
    }

    const { records } = response;
    const coverage = getApprovalDashboardCoverage(response);
    const groups = groupApprovalsByRisk(records);
    const unpriced = records.filter(({ exposure }) => !exposure).length;
    const hasIncomplete = coverage.incomplete.length > 0;

    return (
      <Box flexDirection={BoxFlexDirection.Column} gap={2} paddingBottom={4}>
        <Box
          flexDirection={BoxFlexDirection.Column}
          gap={2}
          paddingHorizontal={4}
          paddingTop={4}
          aria-live="polite"
        >
          {error && (
            <StatusBanner
              data-testid="token-approvals-stale"
              severity={BannerAlertSeverity.Warning}
              title={t('tokenApprovalsStaleTitle')}
              description={t('tokenApprovalsStaleDescription', [
                new Date(response.generatedAt).toLocaleString(locale),
              ])}
              retryable={error.retryable}
              onRetry={retry}
            />
          )}
          {hasIncomplete && (
            <StatusBanner
              data-testid="token-approvals-partial"
              severity={BannerAlertSeverity.Warning}
              title={t('tokenApprovalsPartialTitle')}
              description={t('tokenApprovalsPartialDescription', [
                chainNames(coverage.incomplete),
              ])}
              retryable={coverage.retryable}
              onRetry={retry}
            />
          )}
          {coverage.unsupported.length > 0 && (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              data-testid="token-approvals-unsupported"
            >
              {t('tokenApprovalsUnsupported', [
                chainNames(coverage.unsupported),
              ])}
            </Text>
          )}
          {unpriced > 0 && unpriced < records.length && (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              data-testid="token-approvals-valuation-partial"
            >
              {t('tokenApprovalsValuationPartial', [unpriced, records.length])}
            </Text>
          )}
        </Box>

        {records.length === 0 ? (
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="px-4"
            data-testid="token-approvals-empty"
          >
            {t(
              hasIncomplete
                ? 'tokenApprovalsEmptyLoadedNetworks'
                : 'tokenApprovalsEmpty',
            )}
          </Text>
        ) : (
          <>
            {RISK_GROUPS.map((group) => (
              <ApprovalGroup
                key={`${address}-${group}`}
                group={group}
                records={groups[group]}
              />
            ))}
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              className="px-4"
            >
              {t('tokenApprovalsExposureNote')}
            </Text>
          </>
        )}
      </Box>
    );
  };

  return (
    <Page className="main-container" data-testid="token-approvals-page">
      <Header
        className="bg-background-default"
        startAccessory={
          <ButtonIcon
            ariaLabel={t('back')}
            iconName={IconName.ArrowLeft}
            color={IconColor.IconDefault}
            onClick={() => navigate(GATOR_PERMISSIONS)}
            size={ButtonIconSize.Md}
          />
        }
        endAccessory={
          // Nothing to refresh after a failure that retrying can't fix.
          address && (response || error?.retryable) ? (
            <ButtonIcon
              ariaLabel={t('tokenApprovalsRefresh')}
              iconName={IconName.Refresh}
              color={IconColor.IconDefault}
              onClick={() => refresh({ forceFresh: true })}
              isDisabled={isLoading}
              size={ButtonIconSize.Md}
              data-testid="token-approvals-refresh"
            />
          ) : undefined
        }
      >
        {t('tokenApprovals')}
      </Header>
      <Content padding={0}>{renderBody()}</Content>
    </Page>
  );
};

export const TokenApprovalsPage = () => {
  const isEnabled = useSelector(getIsTokenApprovalsDashboardEnabled);
  return isEnabled ? (
    <TokenApprovalsDashboard />
  ) : (
    <Navigate to={GATOR_PERMISSIONS} replace />
  );
};
