import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { AnimatedBalanceText } from './animated-balance-text';
import { ROLL_DURATION_MS } from './animated-slot-text';

const getRollingDigits = () =>
  screen.queryAllByTestId('animated-slot-text-digit');

describe('AnimatedBalanceText', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a known balance without rolling when it mounts', () => {
    render(
      <AnimatedBalanceText
        data-testid="balance"
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    expect(screen.getByTestId('balance')).toHaveTextContent('$1,234.56');
    expect(getRollingDigits()).toHaveLength(0);
  });

  it('shows the placeholder with a shimmer and hides it from screen readers while loading', () => {
    render(
      <AnimatedBalanceText
        data-testid="balance"
        isLoading
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    const balance = screen.getByTestId('balance');
    expect(balance).toHaveTextContent('$0.00');
    expect(balance).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the shimmer while the loaded balance settles, then removes it', () => {
    const { rerender } = render(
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
        loadingValue="$0.00"
        value="$1,234.56"
      />,
    );

    const balance = screen.getByTestId('balance');
    expect(balance).toHaveClass('balance-shimmer', 'balance-shimmer-settled');
    expect(balance).not.toHaveAttribute('aria-hidden');

    act(() => {
      jest.advanceTimersByTime(ROLL_DURATION_MS);
    });

    expect(balance).not.toHaveClass('balance-shimmer');
    expect(balance).not.toHaveClass('balance-shimmer-settled');
  });

  it('rolls into the loaded balance and exposes only the full value', () => {
    const { rerender } = render(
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

    const balance = screen.getByTestId('balance');
    expect(getRollingDigits().length).toBeGreaterThan(0);
    expect(balance.textContent).toBe('$1,234.56');
    expect(balance).not.toHaveAttribute('aria-hidden');
  });

  it('rolls when the balance changes later', () => {
    const { rerender } = render(
      <AnimatedBalanceText loadingValue="$0.00" value="$10.00" />,
    );

    rerender(<AnimatedBalanceText loadingValue="$0.00" value="$12.00" />);

    expect(getRollingDigits()).toHaveLength(1);
  });

  it('does not roll the currency symbol', () => {
    const { rerender } = render(
      <AnimatedBalanceText loadingValue="$0.00" value="$10.00" />,
    );

    rerender(<AnimatedBalanceText loadingValue="$0.00" value="$12.00" />);

    const rollingText = getRollingDigits()
      .map((digit) => digit.textContent)
      .join('');
    expect(rollingText).not.toContain('$');
  });

  it('masks the balance without animating in privacy mode', () => {
    const { rerender } = render(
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

    expect(screen.getByTestId('balance')).toHaveTextContent('••••••');
    expect(getRollingDigits()).toHaveLength(0);
  });

  it('reveals the balance without rolling when privacy mode is turned off', () => {
    const { rerender } = render(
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

    expect(screen.getByTestId('balance')).toHaveTextContent('$12.00');
    expect(getRollingDigits()).toHaveLength(0);
  });
});
