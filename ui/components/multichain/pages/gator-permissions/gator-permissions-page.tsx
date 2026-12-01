import React, { Fragment, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
  BoxAlignItems,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { Content, Header, Page } from '../page';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import {
  DEFAULT_ROUTE,
  PERMISSIONS,
  TOKEN_APPROVALS_ROUTE,
  TOKEN_TRANSFER_ROUTE,
} from '../../../../helpers/constants/routes';
import { useGatorPermissions } from '../../../../hooks/gator-permissions/useGatorPermissions';
import {
  AppState,
  getAggregatedGatorPermissionsCountAcrossAllChains,
  getTotalUniqueSitesCount,
} from '../../../../selectors/gator-permissions/gator-permissions';
import { getIsTokenApprovalsDashboardEnabled } from '../../../../selectors/token-approvals/feature-flags';
import { useGlobalMenuRouteTransition } from '../../../../pages/routes/global-menu-route-transition';
import { transitionForward } from '../../../ui/transition';
import {
  PermissionsEmptyState,
  PermissionsHubSection,
  type HubSection,
} from './components';

export const GatorPermissionsPage = () => {
  const t = useI18nContext();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const runCloseTransition = useGlobalMenuRouteTransition();

  const totalGatorPermissions = useSelector((state: AppState) =>
    getAggregatedGatorPermissionsCountAcrossAllChains(state, 'token-transfer'),
  );
  const totalSitesConnections = useSelector(getTotalUniqueSitesCount);
  const isTokenApprovalsEnabled = useSelector(
    getIsTokenApprovalsDashboardEnabled,
  );
  const { loading } = useGatorPermissions();

  const from = searchParams.get('from') ?? DEFAULT_ROUTE;

  // Each hub section is a heading with its rows; only visible ones render.
  // Token approvals are listed whenever enabled: their count is only known
  // after loading them.
  const allSections: HubSection[] = [
    {
      key: 'dapps',
      title: t('dapps'),
      visible: totalSitesConnections > 0,
      rows: [
        {
          label: t('connections'),
          total: totalSitesConnections,
          route: PERMISSIONS,
        },
      ],
    },
    {
      key: 'assets',
      title: t('assets'),
      visible: totalGatorPermissions > 0,
      rows: [
        {
          label: t('tokenTransfer'),
          total: totalGatorPermissions,
          route: TOKEN_TRANSFER_ROUTE,
        },
      ],
    },
    {
      key: 'approvals',
      title: t('tokenApprovalsHubSection'),
      visible: isTokenApprovalsEnabled,
      rows: [{ label: t('tokenApprovals'), route: TOKEN_APPROVALS_ROUTE }],
    },
  ];
  const sections = allSections.filter(({ visible }) => visible);

  // If only sites permissions exist, redirect to sites page directly
  const shouldRedirect =
    !loading && sections.length === 1 && sections[0].key === 'dapps';

  useEffect(() => {
    if (shouldRedirect) {
      navigate(`${PERMISSIONS}?from=${encodeURIComponent(from)}`, {
        replace: true,
      });
    }
  }, [shouldRedirect, navigate, from]);

  const handleBack = () => {
    if (from === DEFAULT_ROUTE) {
      runCloseTransition(() => navigate(-1));
    } else {
      navigate(DEFAULT_ROUTE);
    }
  };

  if (shouldRedirect) {
    return null;
  }

  const hasPermissions = !loading && sections.length > 0;

  const renderContent = () => {
    if (loading) {
      return (
        <Box
          data-testid="gator-permissions-loading"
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

    if (hasPermissions) {
      return (
        <Box
          data-testid="permission-list"
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Baseline}
          paddingVertical={4}
          gap={4}
          className="w-full bg-background-default"
        >
          {sections.map(({ key, title, rows }, index) => (
            <Fragment key={key}>
              {index > 0 && (
                <Box className="w-full px-4">
                  <hr className="m-0 w-full border-0 border-t border-muted" />
                </Box>
              )}
              <PermissionsHubSection
                title={title}
                rows={rows}
                onSelect={(route) => transitionForward(() => navigate(route))}
              />
            </Fragment>
          ))}
        </Box>
      );
    }

    return (
      <Box
        data-testid="no-connections"
        flexDirection={BoxFlexDirection.Column}
        justifyContent={BoxJustifyContent.Center}
        padding={4}
        className="h-full"
      >
        <PermissionsEmptyState />
      </Box>
    );
  };

  return (
    <Page
      className="main-container"
      data-testid="parent-selector-gator-permissions"
    >
      <Header
        className="bg-background-default"
        startAccessory={
          <ButtonIcon
            ariaLabel={t('back')}
            iconName={IconName.ArrowLeft}
            color={IconColor.IconDefault}
            onClick={handleBack}
            size={ButtonIconSize.Md}
          />
        }
        textProps={{ 'data-testid': 'gator-permissions-page-title' }}
      >
        {t('permissions')}
      </Header>
      <Content padding={0}>{renderContent()}</Content>
    </Page>
  );
};
