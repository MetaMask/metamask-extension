import React from 'react';
import { Tag, TagSeverity } from '@metamask/design-system-react';
import { useI18nContext } from '../../../../hooks/useI18nContext';

export const AssetInactiveBadge = () => {
  const t = useI18nContext();

  return (
    <Tag
      severity={TagSeverity.Warning}
      className="self-center shrink-0"
      data-testid="asset-inactive-badge"
    >
      {t('assetInactive')}
    </Tag>
  );
};
