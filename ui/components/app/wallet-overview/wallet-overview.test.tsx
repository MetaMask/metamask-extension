import React from 'react';
import { render, screen } from '@testing-library/react';

import WalletOverview from './wallet-overview';

const renderWalletOverview = ({
  className,
  footer,
}: { className?: string; footer?: React.ReactNode } = {}) => {
  const { container } = render(
    <WalletOverview
      balance={<span data-testid="balance" />}
      buttons={<span data-testid="buttons" />}
      footer={footer}
      className={className}
    />,
  );

  return {
    root: container.firstElementChild,
  };
};

describe('WalletOverview', () => {
  it('renders the balance and the buttons', () => {
    renderWalletOverview();

    expect(screen.getByTestId('balance')).toBeInTheDocument();
    expect(screen.getByTestId('buttons')).toBeInTheDocument();
  });

  it('passes className through to the root element', () => {
    const { root } = renderWalletOverview({ className: 'custom-class' });

    expect(root).toHaveClass('custom-class');
  });
});
