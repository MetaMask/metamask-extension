import React from 'react';
import { IconName, Tag } from '@metamask/design-system-react';
import { useI18nContext } from '../../../../hooks/useI18nContext';

type StockBadgeProps = {
  isMarketClosed: boolean;
};

export const StockBadge = ({ isMarketClosed }: StockBadgeProps) => {
  const t = useI18nContext();

  return (
    <Tag
      className="self-center shrink-0"
      {...(isMarketClosed ? { startIconName: IconName.AfterHours } : {})}
    >
      {t('tokenStock')}
    </Tag>
  );
};
