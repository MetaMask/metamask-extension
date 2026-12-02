import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector, useStore } from 'react-redux';

import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextFieldSearch,
  TextVariant as DsrTextVariant,
} from '@metamask/design-system-react';
import { TextVariant } from '../../../helpers/constants/design-system';

import { transitionBack } from '../../../components/ui/transition';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { MultichainAccountList } from '../../../components/multichain-accounts/multichain-account-list';
import { useAccountListSearch } from '../../../components/multichain-accounts/hooks/useAccountListSearch';
import {
  getAccountListStats,
  getAccountTree,
  getSelectedAccountGroup,
} from '../../../selectors/multichain-accounts/account-tree';
import type { MultichainAccountsState } from '../../../selectors/multichain-accounts/account-tree.types';
import {
  getAllPermittedAccountsForCurrentTab,
  getShowDefaultAddressPreference,
} from '../../../selectors';
import {
  DEFAULT_ROUTE,
  PREVIOUS_ROUTE,
  CHOOSE_NEW_WALLET_TYPE_PAGE_ROUTE,
} from '../../../helpers/constants/routes';
import { useAccountsOperationsLoadingStates } from '../../../hooks/accounts/useAccountsOperationsLoadingStates';
import {
  Footer,
  Header,
  Page,
} from '../../../components/multichain/pages/page';
import { useAssetsUpdateAllAccountBalances } from '../../../hooks/useAssetsUpdateAllAccountBalances';
import { useSyncSRPs } from '../../../hooks/social-sync/useSyncSRPs';
import { ScrollContainer } from '../../../contexts/scroll-container';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
  MetaMetricsManageAccountsSource,
} from '../../../../shared/constants/metametrics';
import { useAnalytics } from '../../../hooks/useAnalytics';
import type { AccountListLocationState } from './account-list.types';

export const AccountList = () => {
  const t = useI18nContext();
  const navigate = useNavigate();
  const location = useLocation();
  const accountTree = useSelector(getAccountTree);
  const { wallets } = accountTree;
  const selectedAccountGroup = useSelector(getSelectedAccountGroup);
  const permittedAccounts = useSelector(getAllPermittedAccountsForCurrentTab);
  const showDefaultAddress = useSelector(getShowDefaultAddressPreference);
  // The metrics counts below are read from the store at click time so they
  // reflect the moment the manage view opened. They are not used during render.
  const store = useStore<MultichainAccountsState>();
  const { trackEvent, createEventBuilder } = useAnalytics();

  const {
    isAccountTreeSyncingInProgress,
    loadingMessage: accountOperationLoadingMessage,
  } = useAccountsOperationsLoadingStates();

  const addWalletButtonLabel = useMemo(() => {
    if (isAccountTreeSyncingInProgress) {
      return accountOperationLoadingMessage;
    }
    return t('addWallet');
  }, [isAccountTreeSyncingInProgress, accountOperationLoadingMessage, t]);
  // Update balances for all accounts when component mounts
  // This ensures all account balances are visible without requiring user interaction
  useAssetsUpdateAllAccountBalances();

  // Sync SRPs for social login flow
  // TODO: Move this logic on the background side, so we don't trigger this sync
  // every time the account list is being opened.
  // See: https://github.com/MetaMask/metamask-extension/issues/36639
  useSyncSRPs();

  const hasMultipleWallets = useMemo(
    () => Object.keys(wallets).length > 1,
    [wallets],
  );

  const {
    searchPattern,
    onSearchBarChange,
    clearSearch,
    filteredWallets,
    hasFilteredWallets,
    isInSearchMode,
  } = useAccountListSearch(wallets);

  const handleNavigateToChooseNewWalletType = useCallback(() => {
    navigate(CHOOSE_NEW_WALLET_TYPE_PAGE_ROUTE);
  }, [navigate]);

  // When opened in a fresh tab (e.g. redirected from side panel/popup for
  // hardware wallet onboarding), there is no browser history to go back to.
  // Detect this via location.key being 'default' (initial entry) or
  // fromFreshTab state propagated from downstream pages, then navigate
  // directly to home instead of using history-based back navigation.
  const locationState = location.state as AccountListLocationState | null;
  const isFreshTab =
    location.key === 'default' || locationState?.fromFreshTab === true;

  // Entry points outside this page (e.g. the side nav) can open it straight in
  // manage mode. Back then leaves the page, as there is no list view to return to.
  const openedInEditMode = locationState?.editMode === true;
  const [isEditMode, setIsEditMode] = useState(openedInEditMode);

  const handleBack = useCallback(() => {
    // Edit mode hides the gear icon, so back is the way out of it.
    if (isEditMode && !openedInEditMode) {
      setIsEditMode(false);
      return;
    }

    if (isFreshTab) {
      navigate(DEFAULT_ROUTE, { replace: true });
    } else {
      transitionBack(() => navigate(PREVIOUS_ROUTE));
    }
  }, [isEditMode, openedInEditMode, isFreshTab, navigate]);

  const trackManageAccountsViewed = useCallback(
    (source: MetaMetricsManageAccountsSource) => {
      // The stats walk the whole account tree, which is what the event's counts
      // are specified to mean: the whole wallet, not the subset an active search
      // has left on screen.
      const { totalAccounts, totalWallets, hiddenCount } = getAccountListStats(
        store.getState(),
      );

      trackEvent(
        createEventBuilder(MetaMetricsEventName.ManageAccountsViewed)
          .addCategory(MetaMetricsEventCategory.Accounts)
          .addProperties({
            source,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            total_accounts: totalAccounts,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            total_wallets: totalWallets,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            hidden_count: hiddenCount,
          })
          .build(),
      );
    },
    [createEventBuilder, store, trackEvent],
  );

  // Metric tracked on the click rather than from an effect on `isEditMode`, so a
  // re-render while editing cannot fire a second view event.
  const handleEnterEditMode = useCallback(() => {
    setIsEditMode(true);
    trackManageAccountsViewed(MetaMetricsManageAccountsSource.AccountList);
  }, [trackManageAccountsViewed]);

  // Metric tracked on mount when opened in manage mode
  const hasTrackedOpenInEditMode = useRef(false);
  useEffect(() => {
    if (!openedInEditMode || hasTrackedOpenInEditMode.current) {
      return;
    }
    hasTrackedOpenInEditMode.current = true;
    trackManageAccountsViewed(MetaMetricsManageAccountsSource.SideNav);
  }, [openedInEditMode, trackManageAccountsViewed]);

  return (
    <Page
      className="account-list-page"
      data-testid="parent-selector-account-list-page"
    >
      <Header
        textProps={{
          variant: TextVariant.headingSm,
        }}
        startAccessory={
          <ButtonIcon
            size={ButtonIconSize.Md}
            ariaLabel={t('back')}
            iconName={IconName.ArrowLeft}
            onClick={handleBack}
            data-testid="account-list-page-back-button"
          />
        }
        endAccessory={
          isEditMode ? null : (
            <ButtonIcon
              size={ButtonIconSize.Md}
              ariaLabel={t('manageAccounts')}
              iconName={IconName.Setting}
              onClick={handleEnterEditMode}
              data-testid="account-list-page-manage-button"
            />
          )
        }
      >
        {isEditMode ? t('manageAccounts') : t('accounts')}
      </Header>
      <div className="account-list-page__content flex flex-col min-h-0 overflow-auto">
        <search className="px-4 pt-1 pb-2">
          <TextFieldSearch
            className="w-full"
            clearButtonOnClick={clearSearch}
            data-testid="multichain-account-list-search"
            inputAriaLabel={t('searchYourAccounts')}
            onChange={onSearchBarChange}
            placeholder={t('searchYourAccounts')}
            value={searchPattern}
          />
        </search>
        <ScrollContainer className="multichain-account-menu-popover__list flex flex-col overflow-auto">
          {hasFilteredWallets ? (
            <MultichainAccountList
              wallets={filteredWallets}
              selectedAccountGroups={[selectedAccountGroup]}
              isInSearchMode={isInSearchMode}
              displayWalletHeader={hasMultipleWallets}
              showConnectionStatus={permittedAccounts.length > 0}
              showDefaultAddress={showDefaultAddress}
              isEditMode={isEditMode}
            />
          ) : (
            <Box
              className="flex h-full w-full"
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Center}
              alignItems={BoxAlignItems.Center}
            >
              <Text
                color={TextColor.TextAlternative}
                variant={DsrTextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
              >
                {t('noAccountsFound')}
              </Text>
            </Box>
          )}
        </ScrollContainer>
      </div>
      <Footer className="shadow-sm">
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          onClick={handleNavigateToChooseNewWalletType}
          isDisabled={isAccountTreeSyncingInProgress}
          isFullWidth
          data-testid="account-list-add-wallet-button"
        >
          <Box
            gap={2}
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
          >
            {isAccountTreeSyncingInProgress && (
              <Icon
                className="add-multichain-account__icon-box__icon-loading"
                name={IconName.Loading}
                color={IconColor.IconMuted}
                size={IconSize.Lg}
              />
            )}
            <Text
              variant={DsrTextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
            >
              {addWalletButtonLabel}
            </Text>
          </Box>
        </Button>
      </Footer>
    </Page>
  );
};
