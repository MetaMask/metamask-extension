import React from 'react';
import { render } from '@testing-library/react';
import { StockBadge } from './stock-badge';

jest.mock('../../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string) => key,
}));

jest.mock('@metamask/design-system-react', () => ({
  IconName: { AfterHours: 'after-hours' },
  Tag: ({
    startIconName,
    children,
  }: {
    startIconName?: string;
    children: React.ReactNode;
  }) => (
    <span data-testid="stock-badge" data-start-icon-name={startIconName}>
      {children}
    </span>
  ),
}));

describe('StockBadge', () => {
  it('renders the stock label without an icon when the market is open', () => {
    const { getByTestId } = render(<StockBadge isMarketClosed={false} />);
    const badge = getByTestId('stock-badge');

    expect(badge).toHaveTextContent('tokenStock');
    expect(badge).not.toHaveAttribute('data-start-icon-name');
  });

  it('renders the after-hours icon when the market is closed', () => {
    const { getByTestId } = render(<StockBadge isMarketClosed />);
    const badge = getByTestId('stock-badge');

    expect(badge).toHaveTextContent('tokenStock');
    expect(badge).toHaveAttribute('data-start-icon-name', 'after-hours');
  });
});
