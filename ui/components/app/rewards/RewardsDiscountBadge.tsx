import React from 'react';
import type { ReactNode } from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react';

const DEFAULT_BORDER_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  'w-max rounded-md bg-gradient-to-r from-[#ECB920] to-[65%] to-[#ECBC2D]/[11%] p-[1px] border-1';

const DEFAULT_SURFACE_CLASS_NAME =
  // eslint-disable-next-line @metamask/design-tokens/color-no-hex
  'w-max flex flex-row rounded-md whitespace-nowrap px-2 py-0 gap-1 bg-[#ECBC2D]/[11%]';

export const RewardsDiscountBadge = ({
  label,
  startIcon,
  testId = 'rewards-discount-badge',
  borderClassName = DEFAULT_BORDER_CLASS_NAME,
  surfaceClassName = DEFAULT_SURFACE_CLASS_NAME,
  labelClassName,
}: {
  label: string;
  startIcon?: ReactNode;
  testId?: string;
  borderClassName?: string;
  surfaceClassName?: string;
  labelClassName?: string;
}) => (
  <Box className={borderClassName} data-testid={testId}>
    <Box className="w-max flex flex-row rounded-md bg-warning-inverse">
      <Box className={surfaceClassName}>
        {startIcon}
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          className={labelClassName}
        >
          {label}
        </Text>
      </Box>
    </Box>
  </Box>
);
