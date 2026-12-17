import React from 'react';
import { useSelector } from 'react-redux';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { useConfirmContext } from '../../../../context/confirm';
import { useAddToken } from '../../../../hooks/tokens/useAddToken';
import { useDefaultPaySelectedSection } from '../../../../hooks/pay/useDefaultPaySelectedSection';
import { useTransactionPayAvailableTokens } from '../../../../hooks/pay/useTransactionPayAvailableTokens';
import { CustomAmountInfo } from '../../../info/custom-amount-info';
import { PerpsToRow } from '../../../rows/perps-to-row';
import { getAllTokens } from '../../../../../../selectors/selectors';
import { getSelectedInternalAccount } from '../../../../../../../shared/lib/selectors/accounts';
import {
  PERPS_CURRENCY,
  ARBITRUM_SEPOLIA_USDC2,
  ARBITRUM_USDC,
} from '../../../../constants/perps';

const RESULT_ROWS = <PerpsToRow />;

const TESTNET_PAY_TOKEN = {
  address: ARBITRUM_SEPOLIA_USDC2.address,
  chainId: ARBITRUM_SEPOLIA_USDC2.chainId,
};

export const PerpsDepositInfo = () => {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  // A Hyperliquid testnet deposit transfers USDC2 on Arbitrum Sepolia, and Pay
  // has no external route into a testnet. Paying with USDC2 itself avoids that
  // route quote; Pay still builds its internal direct quote for totals and
  // publication. Track USDC2 and prefer it as the pay token.
  const isTestnetDeposit =
    currentConfirmation?.chainId === ARBITRUM_SEPOLIA_USDC2.chainId;
  const availableTokens = useTransactionPayAvailableTokens();
  const isFundedUsdc2Available = availableTokens.some(
    (token) =>
      !token.disabled &&
      token.address?.toLowerCase() ===
        TESTNET_PAY_TOKEN.address.toLowerCase() &&
      String(token.chainId).toLowerCase() ===
        TESTNET_PAY_TOKEN.chainId.toLowerCase(),
  );
  // The preference only applies once funded USDC2 is listed. Until then,
  // automatic selection would latch another funded token, such as mainnet ETH,
  // that cannot fund a testnet deposit, so hold it until USDC2 arrives. Money
  // Account cannot fund a testnet deposit either, so none of its defaults apply.
  const isWaitingForUsdc2 = isTestnetDeposit && !isFundedUsdc2Available;

  useDefaultPaySelectedSection({ disable: isTestnetDeposit });

  useAddToken({
    chainId: ARBITRUM_USDC.chainId,
    decimals: ARBITRUM_USDC.decimals,
    symbol: ARBITRUM_USDC.symbol,
    tokenAddress: ARBITRUM_USDC.address,
  });

  // Add USDC2 once. Its price comes from MetaMask Pay's own view, never from
  // the UI price state, so `useAddToken` would treat a tracked USDC2 as missing
  // a price and add it again on every testnet deposit.
  const allTokens = useSelector(getAllTokens);
  const selectedAccount = useSelector(getSelectedInternalAccount);
  const isUsdc2Tracked = Boolean(
    allTokens?.[ARBITRUM_SEPOLIA_USDC2.chainId]?.[
      selectedAccount?.address
    ]?.some(
      (token: { address: string }) =>
        token.address.toLowerCase() ===
        ARBITRUM_SEPOLIA_USDC2.address.toLowerCase(),
    ),
  );

  useAddToken(
    isTestnetDeposit && !isUsdc2Tracked
      ? {
          chainId: ARBITRUM_SEPOLIA_USDC2.chainId,
          decimals: ARBITRUM_SEPOLIA_USDC2.decimals,
          symbol: ARBITRUM_SEPOLIA_USDC2.symbol,
          tokenAddress: ARBITRUM_SEPOLIA_USDC2.address,
        }
      : {},
  );

  return (
    <CustomAmountInfo
      autoFocusAmount
      currency={PERPS_CURRENCY}
      disableAutomaticToken={isWaitingForUsdc2}
      disableMoneyAccountDefault={isTestnetDeposit}
      hidePayTokenAmount
      preferredToken={isTestnetDeposit ? TESTNET_PAY_TOKEN : undefined}
      resultRows={RESULT_ROWS}
    />
  );
};
