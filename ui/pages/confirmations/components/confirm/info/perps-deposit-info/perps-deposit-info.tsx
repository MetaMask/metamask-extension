import React from 'react';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { useConfirmContext } from '../../../../context/confirm';
import { useAddToken } from '../../../../hooks/tokens/useAddToken';
import { useDefaultPaySelectedSection } from '../../../../hooks/pay/useDefaultPaySelectedSection';
import { isTestnetPerpsDeposit } from '../../../../utils/transaction-pay';
import { CustomAmountInfo } from '../../../info/custom-amount-info';
import { PerpsToRow } from '../../../rows/perps-to-row';
import { PERPS_CURRENCY, ARBITRUM_USDC } from '../../../../constants/perps';

const RESULT_ROWS = <PerpsToRow />;

export const PerpsDepositInfo = () => {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  // Hyperliquid testnet deposits transfer Arbitrum Sepolia USDC2 directly.
  // Skip MetaMask Pay so the confirmation submits the original transfer with
  // the custom amount instead of requiring fiat prices or Pay quotes.
  const isTestnetDeposit = isTestnetPerpsDeposit(currentConfirmation);

  useDefaultPaySelectedSection({ disable: isTestnetDeposit });

  useAddToken({
    chainId: ARBITRUM_USDC.chainId,
    decimals: ARBITRUM_USDC.decimals,
    symbol: ARBITRUM_USDC.symbol,
    tokenAddress: ARBITRUM_USDC.address,
  });

  return (
    <CustomAmountInfo
      autoFocusAmount
      currency={PERPS_CURRENCY}
      disablePay={isTestnetDeposit}
      hidePayTokenAmount
      resultRows={RESULT_ROWS}
    />
  );
};
