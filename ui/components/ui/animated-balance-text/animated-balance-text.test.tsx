import React from 'react';
import { render } from '@testing-library/react';
import { AnimatedBalanceText } from './animated-balance-text';

const getRollingDigits = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.animated-slot-text__digit'));

const mockReducedMotion = (matches: boolean) => {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
};

describe('AnimatedBalanceText', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    jest.useRealTimers();
  });

  it('shows a known balance without rolling when it mounts', () => {
    const { container, getByTestId } = render(
      <AnimatedBalanceText
        data-testid="balance"
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    expect(getByTestId('balance')).toHaveTextContent('$1,234.56');
    expect(getRollingDigits(container)).toHaveLength(0);
  });

  it('shows the placeholder with a shimmer and hides it from screen readers while loading', () => {
    const { getByTestId } = render(
      <AnimatedBalanceText
        data-testid="balance"
        isLoading
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    const balance = getByTestId('balance');
    expect(balance).toHaveTextContent('$0.00');
    expect(balance).toHaveClass('animated-balance-text--loading');
    expect(balance).toHaveAttribute('aria-hidden', 'true');
  });

  it('rolls into the loaded balance and exposes only the full value', () => {
    const { container, getByTestId, rerender } = render(
      <AnimatedBalanceText
        data-testid="balance"
        isLoading
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    rerender(
      <AnimatedBalanceText
        data-testid="balance"
        isLoading={false}
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    const balance = getByTestId('balance');
    expect(getRollingDigits(container).length).toBeGreaterThan(0);
    expect(balance.textContent).toBe('$1,234.56');
    expect(balance).not.toHaveAttribute('aria-hidden');
    expect(balance).not.toHaveClass('animated-balance-text--loading');
  });

  it('rolls when the balance changes later', () => {
    const { container, rerender } = render(
      <AnimatedBalanceText loadingValue="$0.00" value="$10.00" />,
    );

    rerender(<AnimatedBalanceText loadingValue="$0.00" value="$12.00" />);

    expect(getRollingDigits(container)).toHaveLength(1);
  });

  it('does not roll the currency symbol', () => {
    const { container, rerender } = render(
      <AnimatedBalanceText loadingValue="$0.00" value="$10.00" />,
    );

    rerender(<AnimatedBalanceText loadingValue="$0.00" value="$12.00" />);

    const rollingText = getRollingDigits(container)
      .map((digit) => digit.textContent)
      .join('');
    expect(rollingText).not.toContain('$');
  });

  it('masks the balance without animating in privacy mode', () => {
    const { container, getByTestId, rerender } = render(
      <AnimatedBalanceText
        data-testid="balance"
        isHidden
        loadingValue="$0.00"
        value="$10.00"
      />,
    );

    rerender(
      <AnimatedBalanceText
        data-testid="balance"
        isHidden
        loadingValue="$0.00"
        value="$12.00"
      />,
    );

    expect(getByTestId('balance')).toHaveTextContent('••••••');
    expect(getRollingDigits(container)).toHaveLength(0);
  });

  it('reveals the balance without rolling when privacy mode is turned off', () => {
    const { container, getByTestId, rerender } = render(
      <AnimatedBalanceText
        data-testid="balance"
        isHidden
        loadingValue="$0.00"
        value="$10.00"
      />,
    );

    rerender(
      <AnimatedBalanceText
        data-testid="balance"
        isHidden={false}
        loadingValue="$0.00"
        value="$12.00"
      />,
    );

    expect(getByTestId('balance')).toHaveTextContent('$12.00');
    expect(getRollingDigits(container)).toHaveLength(0);
  });

  it('shows changes immediately when the user prefers reduced motion', () => {
    mockReducedMotion(true);
    const { container, getByTestId, rerender } = render(
      <AnimatedBalanceText
        data-testid="balance"
        isLoading
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    rerender(
      <AnimatedBalanceText
        data-testid="balance"
        isLoading={false}
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    expect(getByTestId('balance')).toHaveTextContent('$1,234.56');
    expect(getRollingDigits(container)).toHaveLength(0);
  });
});
