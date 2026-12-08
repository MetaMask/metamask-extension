import React from 'react';
import PropTypes from 'prop-types';
import CurrencyDisplay from '../currency-display';
import { useFetchedTokenBalance } from '../../../hooks/useFetchedTokenBalance';
import { useTokenFiatAmount } from '../../../hooks/useTokenFiatAmount';
import { Text } from '../../component-library';
import { useI18nContext } from '../../../hooks/useI18nContext';
import {
  FontWeight,
  TextVariant,
} from '../../../helpers/constants/design-system';

export default function TokenBalance({
  className = undefined,
  token,
  showFiat,
  ...restProps
}) {
  const t = useI18nContext();
  const { balance: string, error } = useFetchedTokenBalance({
    address: token.address,
    decimals: token.decimals,
    chainId: token.chainId ?? null,
  });
  // Until the balance has loaded, render nothing for the symbol and fiat value.
  const isLoaded = string !== undefined;
  const symbol = isLoaded ? token.symbol : undefined;
  const address = isLoaded ? token.address : undefined;
  const formattedFiat = useTokenFiatAmount(address, string, symbol);
  if (showFiat) {
    return (
      <Text fontWeight={FontWeight.Medium} variant={TextVariant.bodyMd}>
        {formattedFiat}
      </Text>
    );
  }
  if (error) {
    return (
      <Text variant={TextVariant.bodyMd} className={className}>
        {t('balanceUnavailable')}
      </Text>
    );
  }
  return (
    <CurrencyDisplay
      className={className}
      displayValue={string || ''}
      suffix={symbol || ''}
      {...restProps}
    />
  );
}

TokenBalance.propTypes = {
  className: PropTypes.string,
  token: PropTypes.shape({
    address: PropTypes.string.isRequired,
    decimals: PropTypes.number,
    symbol: PropTypes.string,
    chainId: PropTypes.string,
  }).isRequired,
  showFiat: PropTypes.bool,
};
