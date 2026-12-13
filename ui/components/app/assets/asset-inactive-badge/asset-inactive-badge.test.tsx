import React from 'react';
import { render } from '@testing-library/react';
import { AssetInactiveBadge } from './asset-inactive-badge';

jest.mock('../../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string) => key,
}));

jest.mock('@metamask/design-system-react', () => ({
  TagSeverity: { Warning: 'warning' },
  Tag: ({
    severity,
    className,
    children,
    'data-testid': dataTestId,
  }: {
    severity?: string;
    className?: string;
    children: React.ReactNode;
    'data-testid'?: string;
  }) => (
    <span
      data-testid={dataTestId}
      data-severity={severity}
      className={className}
    >
      {children}
    </span>
  ),
}));

describe('AssetInactiveBadge', () => {
  it('renders inactive label with warning severity', () => {
    const { getByTestId } = render(<AssetInactiveBadge />);
    const badge = getByTestId('asset-inactive-badge');

    expect(badge).toHaveTextContent('assetInactive');
    expect(badge).toHaveAttribute('data-severity', 'warning');
    expect(badge).toHaveClass('self-center');
    expect(badge).toHaveClass('shrink-0');
  });
});
