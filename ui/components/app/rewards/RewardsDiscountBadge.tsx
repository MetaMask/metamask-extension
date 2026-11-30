import React from 'react';
import type { ReactNode } from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react';

export const RewardsDiscountBadge = ({
  label,
  startIcon,
  testId = 'rewards-discount-badge',
}: {
  label: string;
  startIcon?: ReactNode;
  testId?: string;
}) => (
  <Box
    className={
      // eslint-disable-next-line @metamask/design-tokens/color-no-hex
      'border-1 w-max rounded-md bg-gradient-to-r from-[#ECB920] to-[#ECBC2D]/[11%] to-65% p-px'
    }
    data-testid={testId}
  >
    <Box className="flex w-max flex-row rounded-md bg-warning-inverse">
      {/* eslint-disable-next-line @metamask/design-tokens/color-no-hex */}
      <Box className="flex w-max flex-row gap-1 whitespace-nowrap rounded-md bg-[#ECBC2D]/[11%] px-2 py-0">
        {startIcon}
        <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
          {label}
        </Text>
      </Box>
    </Box>
  </Box>
);
