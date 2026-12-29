import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Box, BoxFlexDirection, Skeleton } from '@metamask/design-system-react';

import { TextVariant } from '../../../../helpers/constants/design-system';
import { useFormatters } from '../../../../hooks/useFormatters';
import { getCurrentCurrency } from '../../../../ducks/metamask/metamask';
import { getPrivacyMode } from '../../../../selectors';
import { SensitiveText } from '../../../component-library';
import { determineBalanceColor, isValidAmount } from './get-display-balance';

export type AccountGroupBalanceChangeProps = {
  amountChange: number;
  percentChange: number;
  currency?: string;
  isLoading?: boolean;
};

const balanceAmountSpanStyle = { whiteSpace: 'pre' } as const;

export const AccountGroupBalanceChange = ({
  amountChange,
  percentChange,
  currency: currencyProp,
  isLoading = false,
}: AccountGroupBalanceChangeProps) => {
  const privacyMode = useSelector(getPrivacyMode);
  const { formatCurrency, formatPercentWithMinThreshold } = useFormatters();
  const fallbackCurrency = useSelector(getCurrentCurrency);
  const currency = currencyProp ?? fallbackCurrency;

  let valueChange: number | undefined;
  if (isValidAmount(amountChange)) {
    valueChange = amountChange;
  } else if (isValidAmount(percentChange)) {
    valueChange = percentChange;
  }

  const color = useMemo(
    () => determineBalanceColor(valueChange, privacyMode),
    [valueChange, privacyMode],
  );

  return (
    <Skeleton hideChildren={isLoading}>
      <Box flexDirection={BoxFlexDirection.Row} gap={1} className="flex">
        <SensitiveText
          variant={TextVariant.bodyMdMedium}
          color={color}
          style={balanceAmountSpanStyle}
          data-testid="account-group-balance-change-value"
          isHidden={privacyMode}
          ellipsis
          length="10"
        >
          {formatCurrency(amountChange, currency, { signDisplay: 'always' })}
        </SensitiveText>
        <SensitiveText
          variant={TextVariant.bodyMdMedium}
          color={color}
          data-testid="account-group-balance-change-percentage"
          isHidden={privacyMode}
          ellipsis
          length="10"
        >
          {`(${formatPercentWithMinThreshold(percentChange, { signDisplay: 'always' })})`}
        </SensitiveText>
      </Box>
    </Skeleton>
  );
};
