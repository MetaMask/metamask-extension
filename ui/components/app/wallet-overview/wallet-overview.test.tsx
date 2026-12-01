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
    buttonsContainer: screen.getByTestId('buttons').parentElement,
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

  it('centres the content, and left-aligns it in the wide layout', () => {
    const { root, buttonsContainer } = renderWalletOverview();

    expect(root).toHaveClass('items-center', 'wide-layout:items-start');
    expect(buttonsContainer).toHaveClass(
      'max-w-[458px]',
      'self-center',
      'wide-layout:max-w-none',
      'wide-layout:self-start',
    );
  });

  it('renders the footer under the buttons at the same width', () => {
    renderWalletOverview({ footer: <span data-testid="footer" /> });

    const footerContainer = screen.getByTestId('footer').parentElement;
    expect(footerContainer).toHaveClass(
      'max-w-[458px]',
      'self-center',
      'wide-layout:max-w-none',
      'wide-layout:self-start',
    );
    expect(
      screen
        .getByTestId('buttons')
        .parentElement?.compareDocumentPosition(footerContainer as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('renders no footer container without a footer', () => {
    const { root } = renderWalletOverview();

    expect(root?.children).toHaveLength(2);
  });
});
