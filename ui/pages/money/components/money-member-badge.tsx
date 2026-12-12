import React from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';

const MEMBER_BORDER_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  'w-max rounded-md bg-gradient-to-r from-[#F58C40] to-[#F58C40]/[0%] to-[65%] p-[1px] border-1';
const MEMBER_INNER_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  'flex w-max flex-row items-center gap-1 whitespace-nowrap rounded-md bg-[#F58C40]/[11%] px-2 py-0';
// eslint-disable-next-line @metamask/design-tokens/color-no-hex
const MEMBER_LABEL_CLASS_NAME = 'text-[#D97326]';

export const MoneyMemberBadge = ({
  testId = 'money-home-premium-tag',
}: {
  testId?: string;
}) => {
  const t = useI18nContext();

  return (
    <Box className={MEMBER_BORDER_CLASS_NAME} data-testid={testId}>
      <Box className="flex w-max flex-row rounded-md bg-warning-inverse">
        <Box className={MEMBER_INNER_CLASS_NAME}>
          <img
            src="./images/logo/metamask-fox.svg"
            alt=""
            width={14}
            height={14}
          />
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            className={MEMBER_LABEL_CLASS_NAME}
          >
            {t('rewardsProMemberBadgeLabel')}
          </Text>
        </Box>
      </Box>
    </Box>
  );
};
