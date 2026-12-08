import React from 'react';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useVipTier } from '../../../hooks/rewards/useVipTier';
import { RewardsIcon, RewardsIconVariant } from './RewardsIcon';
import { RewardsDiscountBadge } from './RewardsDiscountBadge';

const MEMBER_BORDER_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  'w-max rounded-md bg-gradient-to-r from-[#F58C40] to-[65%] to-[#F58C40]/0 p-[1px] border-1';

const MEMBER_SURFACE_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  'w-max flex flex-row rounded-md whitespace-nowrap px-2 py-0 gap-1 bg-[#F58C40]/[11%]';

const MEMBER_LABEL_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  '!text-[#B34D12] [[data-theme=dark]_&]:!text-[#D97326]';

type MembershipVipBadgeProps = {
  /**
   * True when this fee was priced from an Orange membership.
   * Membership wins over a VIP tier, so a subscription-priced fee stays a
   * Member chip even when the account also has a VIP tier.
   * Omitted means only the VIP badge can appear.
   */
  hasProEntitlement?: boolean;
};

const MemberBadge = () => {
  const t = useI18nContext();

  return (
    <RewardsDiscountBadge
      testId="rewards-member-badge"
      startIcon={
        <img
          src="./images/membership-fox.png"
          alt=""
          className="shrink-0 self-center object-contain"
          style={{ width: 14, height: 14 }}
        />
      }
      label={t('membershipMemberBadge')}
      borderClassName={MEMBER_BORDER_CLASS_NAME}
      surfaceClassName={MEMBER_SURFACE_CLASS_NAME}
      labelClassName={MEMBER_LABEL_CLASS_NAME}
    />
  );
};

const VipBadge = () => {
  const t = useI18nContext();
  const vipTier = useVipTier();

  if (!vipTier) {
    return null;
  }

  return (
    <RewardsDiscountBadge
      testId="rewards-vip-badge"
      startIcon={<RewardsIcon variant={RewardsIconVariant.Vip} size={14} />}
      label={t('vip', [vipTier])}
    />
  );
};

export const MembershipVipBadge = ({
  hasProEntitlement = false,
}: MembershipVipBadgeProps) => {
  if (hasProEntitlement) {
    return <MemberBadge />;
  }

  return <VipBadge />;
};
