import React from 'react';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react';
import { TransactionStatus as TransactionMetaStatus } from '@metamask/transaction-controller';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import {
  applyDisplaySign,
  getDisplaySignPrefix,
} from '../../../../../shared/lib/activity/fiat';
import type { MoneyAccountActivityItem } from '../../../../../shared/lib/activity/types';
import { MONEY_ACCOUNT_FIAT_CURRENCY } from '../../../../../shared/lib/money/constants';
import { MONEY_ACCOUNT_BALANCE_ALLOWED_CAPABILITIES } from '../../../../components/app/money/messenger';
import { RouteMessengerProvider } from '../../../../contexts/route-messenger';
import { isMoneyWithdrawTx } from '../../../../helpers/money/money-transaction-guards';
import { useLocalTransactionMeta } from '../../../../hooks/activity/useLocalTransactionMeta';
import { useMoneyAccountDeposit } from '../../../../hooks/money/useMoneyAccountDeposit';
import { useMoneyAccountInfo } from '../../../../hooks/money/useMoneyAccountInfo';
import { MoneyScreenName } from '../../../../helpers/money/money-event-names';
import { useFormatters } from '../../../../hooks/useFormatters';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { BlockExplorerButton } from '../../components/block-explorer-button';
import { MmPayDetailsLayout } from '../mm-pay-details-layout';

type Props = {
  item: MoneyAccountActivityItem;
};

const MoneyAccountDetailsContent = ({ item }: Readonly<Props>) => {
  const t = useI18nContext();
  const { formatCurrencyWithMinThreshold } = useFormatters();
  const { hasMoneyAccount } = useMoneyAccountInfo();
  const {
    initiateDeposit,
    isDisabled: isDepositDisabled,
    isLoading: isDepositLoading,
  } = useMoneyAccountDeposit();
  const transactionMeta = useLocalTransactionMeta(item.hash);
  const explorerChainId =
    transactionMeta && isMoneyWithdrawTx(transactionMeta)
      ? toEvmCaipChainId(
          transactionMeta.metamaskPay?.chainId ?? transactionMeta.chainId,
        )
      : item.chainId;
  const { metamaskPay } = transactionMeta ?? {};
  const { bridgeFeeFiat, networkFeeFiat, totalFiat } = metamaskPay || {};

  const isDeposit = item.type === 'moneyAccountDeposit';

  const formatFiat = (value?: string) =>
    value
      ? formatCurrencyWithMinThreshold(
          Number(value),
          MONEY_ACCOUNT_FIAT_CURRENCY,
        )
      : null;

  const isIncoming = item.data.token?.direction === 'in';
  const formattedAmount = formatFiat(item.data.fiat?.amount);
  const signedAmount =
    formattedAmount && item.data.token
      ? applyDisplaySign(
          formattedAmount,
          getDisplaySignPrefix(item.data.token.direction, { showPlus: true }),
        )
      : formattedAmount;

  return (
    <MmPayDetailsLayout
      avatarTokens={[item.data.token?.assetId]}
      footer={
        isDeposit &&
        hasMoneyAccount &&
        transactionMeta?.status === TransactionMetaStatus.confirmed ? (
          <Button
            className="w-full"
            size={ButtonSize.Lg}
            variant={ButtonVariant.Primary}
            isLoading={isDepositLoading}
            isDisabled={isDepositDisabled || isDepositLoading}
            onClick={() => {
              initiateDeposit({
                ftueOrigin: {
                  kind: 'surface',
                  screenName: MoneyScreenName.MoneyActivityDetails,
                },
              });
            }}
          >
            {t('addFunds')}
          </Button>
        ) : (
          <BlockExplorerButton chainId={explorerChainId} txHash={item.hash} />
        )
      }
      formatFiat={formatFiat}
      heroAmount={signedAmount}
      heroTextColor={isIncoming ? 'text-success-default' : 'text-default'}
      item={item}
      metamaskPay={{ bridgeFeeFiat, networkFeeFiat, totalFiat }}
      transactionMeta={transactionMeta}
    />
  );
};

/**
 * Details for money-account deposits and withdrawals, laid out like the
 * other MM Pay details (perps): fiat hero, status and date, MM Pay fee
 * breakdown, and the per-transaction summary. The hero is signed from the
 * selected account's perspective, matching the activity row: a deposit is
 * an outflow and a withdrawal an inflow.
 *
 * Rendered from the generic transaction details route and the activity list
 * dialog, neither of which provides a route messenger, so the template brings
 * its own for the money account availability lookup.
 *
 * @param props - Component props.
 * @param props.item - The money-account activity item to render.
 */
export function MoneyAccountDetails(props: Readonly<Props>) {
  return (
    <RouteMessengerProvider
      path="money-account-details"
      capabilities={MONEY_ACCOUNT_BALANCE_ALLOWED_CAPABILITIES}
    >
      <MoneyAccountDetailsContent {...props} />
    </RouteMessengerProvider>
  );
}
