import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';
import classnames from 'clsx';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import { CaipChainId, Hex, isCaipChainId } from '@metamask/utils';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxFlexWrap,
  FontFamily,
  TextVariant,
} from '@metamask/design-system-react';
import { useAccountGroupLiveTotal } from '#ui/hooks/assets/use-account-group-live-total';
import { getMultichainNativeTokenBalance } from '../../../../selectors/assets';

import {
  getEnabledNetworksByNamespace,
  getMultichainNetwork,
  getShowFiatInTestnets,
  selectAnyEnabledNetworksAreAvailable,
} from '../../../../selectors';
import { getPreferences } from '../../../../../shared/lib/selectors/preferences';
import { getIntlLocale } from '../../../../ducks/locale/locale';
import { useFormatters } from '../../../../hooks/useFormatters';
import { getCurrentCurrency } from '../../../../ducks/metamask/metamask';
import { isZeroAmount } from '../../../../helpers/utils/number-utils';
import { getInternalAccountBySelectedAccountGroupAndCaip } from '../../../../selectors/multichain-accounts/account-tree';
import { isEvmChainId } from '../../../../../shared/lib/asset-utils';
import { hexWEIToDecETH } from '../../../../../shared/lib/conversion.utils';
import { TEST_CHAINS } from '../../../../../shared/constants/network';
import { getNetworkConfigurationsByChainId } from '../../../../../shared/lib/selectors/networks';
import { useAssetsHaveLoaded } from '../hooks/useAssetsHaveLoaded';
import { AnimatedBalanceText } from '../../../ui/animated-balance-text';

export type AccountGroupBalanceProps = {
  classPrefix: string;
  balanceIsCached: boolean;
  handleSensitiveToggle: () => void;
  balance: string;
  chainId: CaipChainId | Hex;
  /**
   * Replaces the account group total with a total across products (the
   * homepage balance breakdown). Formatting is unchanged.
   */
  totalOverride?: number;
  /**
   * Shows the loading placeholder even when a total is available, e.g. while
   * the overview waits to confirm that a zero balance is real.
   */
  isLoading?: boolean;
};

export const AccountGroupBalance = ({
  classPrefix,
  balanceIsCached,
  handleSensitiveToggle,
  balance,
  chainId,
  totalOverride,
  isLoading: isLoadingProp = false,
}: AccountGroupBalanceProps) => {
  const { privacyMode, showNativeTokenAsMainBalance } =
    useSelector(getPreferences);
  const enabledNetworks = useSelector(getEnabledNetworksByNamespace);
  const { formatCurrency, formatTokenQuantity } = useFormatters();
  const locale = useSelector(getIntlLocale);

  const {
    total: liveTotal,
    currency: liveTotalCurrency,
    hasBalance: hasLiveBalance,
  } = useAccountGroupLiveTotal();
  const total = totalOverride ?? liveTotal;
  const hasBalance = hasLiveBalance || totalOverride !== undefined;
  const fallbackCurrency = useSelector(getCurrentCurrency);
  const anyEnabledNetworksAreAvailable = useSelector(
    selectAnyEnabledNetworksAreAvailable,
  );
  const assetsHaveLoaded = useAssetsHaveLoaded();

  const caipChainId = useMemo(
    () => (isCaipChainId(chainId) ? chainId : formatChainIdToCaip(chainId)),
    [chainId],
  );
  const selectedAccount = useSelector((state) =>
    getInternalAccountBySelectedAccountGroupAndCaip(state, caipChainId),
  );

  const multichainNativeTokenBalance = useSelector((state) =>
    getMultichainNativeTokenBalance(state, selectedAccount),
  );

  const isEvm = useMemo(() => isEvmChainId(chainId), [chainId]);

  const isTestnetSelected = useMemo(
    () =>
      Boolean(
        Object.keys(enabledNetworks).length === 1 &&
        TEST_CHAINS.includes(Object.keys(enabledNetworks)[0] as `0x${string}`),
      ),
    [enabledNetworks],
  );

  const networkConfigurationsByChainId = useSelector(
    getNetworkConfigurationsByChainId,
  );
  const networks = useSelector(getMultichainNetwork);
  const showNativeTokenAsMain = useMemo(
    () =>
      Boolean(
        showNativeTokenAsMainBalance &&
        Object.keys(enabledNetworks).length === 1,
      ),
    [showNativeTokenAsMainBalance, enabledNetworks],
  );

  const showConversionForTestnets = useSelector(getShowFiatInTestnets);

  const nativeCurrencySymbol: string = useMemo(() => {
    if (isEvm) {
      return Object.keys(enabledNetworks).length === 1
        ? networkConfigurationsByChainId[
            Object.keys(enabledNetworks)[0] as `0x${string}`
          ]?.nativeCurrency
        : fallbackCurrency;
    }

    return Object.keys(enabledNetworks).length === 1
      ? networks.network.ticker
      : fallbackCurrency;
  }, [
    enabledNetworks,
    networkConfigurationsByChainId,
    isEvm,
    networks,
    fallbackCurrency,
  ]);

  let formattedNativeBalance = null;
  if (showNativeTokenAsMain || isTestnetSelected) {
    if (isEvm) {
      const decimalBalance = parseFloat(hexWEIToDecETH(balance));

      formattedNativeBalance = formatTokenQuantity(
        decimalBalance,
        nativeCurrencySymbol,
      );
    } else {
      formattedNativeBalance = formatTokenQuantity(
        Number(multichainNativeTokenBalance.amount),
        nativeCurrencySymbol,
      );
    }
  }

  const currency = hasBalance
    ? (liveTotalCurrency ?? fallbackCurrency)
    : undefined;

  // Shows the native token balance instead of the fiat total.
  const showsNativeBalance =
    showNativeTokenAsMain || (isTestnetSelected && !showConversionForTestnets);

  const formattedTotal = useMemo(() => {
    if (showsNativeBalance) {
      return formattedNativeBalance;
    }
    if (total === undefined) {
      return null;
    }
    return formatCurrency(total, currency);
  }, [
    showsNativeBalance,
    total,
    formatCurrency,
    currency,
    formattedNativeBalance,
  ]);

  const totalIsUnresolved = isZeroAmount(total) || currency === undefined;
  const isLoading =
    isLoadingProp ||
    (totalIsUnresolved &&
      ((isEvm && !anyEnabledNetworksAreAvailable) || !assetsHaveLoaded));

  // Placeholder that shimmers until the real balance is known, then rolls into it.
  const loadingValue = useMemo(
    () =>
      showsNativeBalance
        ? formatTokenQuantity(0, nativeCurrencySymbol)
        : formatCurrency(0, fallbackCurrency),
    [
      showsNativeBalance,
      formatTokenQuantity,
      nativeCurrencySymbol,
      formatCurrency,
      fallbackCurrency,
    ],
  );

  return (
    <Box
      className={classnames(
        'mb-1 flex',
        `${classPrefix}-overview__primary-balance`,
        {
          [`${classPrefix}-overview__cached-balance`]: balanceIsCached,
        },
      )}
      data-testid={`${classPrefix}-overview__primary-currency`}
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      flexWrap={BoxFlexWrap.Wrap}
      onClick={handleSensitiveToggle}
    >
      <AnimatedBalanceText
        ellipsis
        variant={TextVariant.AmountDisplayLg}
        fontFamily={FontFamily.Hero}
        isHidden={privacyMode}
        isLoading={isLoading}
        locale={locale}
        loadingValue={loadingValue}
        // We should always show something but the fallback is just to appease TypeScript
        value={formattedTotal ?? ''}
        data-testid={
          isLoading
            ? 'account-group-balance-loading'
            : 'account-value-and-suffix'
        }
        className="cursor-pointer transition-colors duration-200 hover:text-text-alternative"
      />
    </Box>
  );
};

export default AccountGroupBalance;
