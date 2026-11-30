import React, { memo } from 'react';
import {
  AvatarToken,
  AvatarTokenSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  IconName,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import {
  getApprovalRiskLevel,
  type ApprovalDashboardRecord,
  type ApprovalRiskLevel,
} from '@metamask/phishing-controller';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useFormatters } from '../../../hooks/useFormatters';
import { shortenAddress } from '../../../helpers/utils/util';
import { calcTokenAmount } from '../../../../shared/lib/transactions-controller-utils';
import { getChainName } from '../utils';

const RISK_TAGS: Record<
  ApprovalRiskLevel,
  { severity: TagSeverity; icon: IconName; labelKey: string }
> = {
  malicious: {
    severity: TagSeverity.Danger,
    icon: IconName.Danger,
    labelKey: 'tokenApprovalsRiskMalicious',
  },
  warning: {
    severity: TagSeverity.Warning,
    icon: IconName.Warning,
    labelKey: 'tokenApprovalsRiskWarning',
  },
  unknown: {
    severity: TagSeverity.Neutral,
    icon: IconName.Question,
    labelKey: 'tokenApprovalsRiskUnknown',
  },
  benign: {
    severity: TagSeverity.Success,
    icon: IconName.Check,
    labelKey: 'tokenApprovalsRiskBenign',
  },
};

type ApprovalListItemProps = {
  record: ApprovalDashboardRecord;
};

export const ApprovalListItem = memo(({ record }: ApprovalListItemProps) => {
  const t = useI18nContext();
  const { formatTokenAmount, formatCurrencyWithMinThreshold } = useFormatters();

  const risk = RISK_TAGS[getApprovalRiskLevel(record)];
  const tokenName = record.token.symbol || shortenAddress(record.token.address);
  const spenderName =
    record.spender.label ?? shortenAddress(record.spender.address);

  let allowance: string;
  if (record.allowance.isUnlimited) {
    allowance = t('unlimited');
  } else if (record.token.decimals === null) {
    allowance = t('tokenApprovalsAllowanceUnavailable');
  } else {
    allowance = formatTokenAmount(
      calcTokenAmount(record.allowance.raw, record.token.decimals).toNumber(),
      record.token.symbol,
    ).trim();
  }

  // A null exposure is unavailable, never $0. Nonzero amounts below a cent
  // show as "<$0.01", so a rounded zero never reads as no holdings.
  const exposure = record.exposure
    ? t('tokenApprovalsExposure', [
        formatCurrencyWithMinThreshold(
          Number(record.exposure.amountUsd),
          'USD',
        ),
      ])
    : t('tokenApprovalsExposureUnavailable');

  return (
    <Box
      data-testid="token-approvals-list-item"
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Start}
      gap={3}
      paddingVertical={3}
      paddingHorizontal={4}
    >
      <AvatarToken
        name={tokenName}
        src={record.token.logo ?? undefined}
        size={AvatarTokenSize.Md}
      />
      <Box flexDirection={BoxFlexDirection.Column} className="min-w-0 flex-1">
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            className="truncate"
          >
            {tokenName}
          </Text>
          <Tag
            severity={risk.severity}
            startIconName={risk.icon}
            data-testid="token-approvals-risk-tag"
          >
            {t(risk.labelKey)}
          </Tag>
        </Box>
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          className="truncate"
        >
          {t('tokenApprovalsSpenderOnNetwork', [
            spenderName,
            getChainName(record.chainId),
          ])}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {t('tokenApprovalsAllowance', [allowance])}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          data-testid="token-approvals-exposure"
        >
          {exposure}
        </Text>
      </Box>
    </Box>
  );
});
