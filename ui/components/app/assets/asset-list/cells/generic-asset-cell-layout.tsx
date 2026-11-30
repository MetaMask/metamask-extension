import React, { ReactNode } from 'react';
import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
} from '@metamask/design-system-react';
import { ASSET_CELL_HEIGHT } from '../../constants';

type GenericAssetCellLayoutProps = {
  onClick?: () => void;
  badge: ReactNode;
  headerLeftDisplay: ReactNode;
  headerRightDisplay: ReactNode;
  footerLeftDisplay: ReactNode;
  footerRightDisplay: ReactNode;
};

export default function GenericAssetCellLayout({
  onClick,
  badge,
  headerLeftDisplay,
  headerRightDisplay,
  footerLeftDisplay,
  footerRightDisplay,
}: GenericAssetCellLayoutProps) {
  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      gap={4}
      className="flex size-full [container-name:list-item] [container-type:inline-size]"
    >
      <Box asChild>
        <a
          onClick={(e?: React.MouseEvent<HTMLAnchorElement, MouseEvent>) => {
            e?.preventDefault();
            if (onClick) {
              onClick();
            }
          }}
          className={`flex w-full flex-row px-4 py-2 ${onClick ? 'cursor-pointer hover:bg-hover' : ''}`}
          style={{
            height: ASSET_CELL_HEIGHT,
          }}
          data-testid="multichain-token-list-button"
        >
          {badge}
          <Box
            flexDirection={BoxFlexDirection.Column}
            justifyContent={BoxJustifyContent.Center}
            className="flex w-full grow overflow-hidden"
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Between}
              className="flex"
            >
              {headerLeftDisplay}
              {headerRightDisplay}
            </Box>

            <Box
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Between}
              className="flex"
            >
              {footerLeftDisplay}
              {footerRightDisplay}
            </Box>
          </Box>
        </a>
      </Box>
    </Box>
  );
}
