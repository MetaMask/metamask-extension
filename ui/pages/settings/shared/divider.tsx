import React from 'react';
import { Box, BoxBackgroundColor } from '@metamask/design-system-react';

export const Divider = () => (
  <Box
    backgroundColor={BoxBackgroundColor.BackgroundMuted}
    className="mx-4 my-2 h-px w-auto"
  />
);
