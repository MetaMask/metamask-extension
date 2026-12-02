import React from 'react';
import { act, render } from '@testing-library/react';
import { AnimatedSlotText, ROLL_DURATION_MS } from './animated-slot-text';

const getRollingDigits = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.animated-slot-text__digit'));

describe('AnimatedSlotText', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the initial value as plain text without rolling', () => {
    const { container } = render(<AnimatedSlotText value="$1,234.56" />);

    expect(container.textContent).toBe('$1,234.56');
    expect(getRollingDigits(container)).toHaveLength(0);
  });

  it('rolls only the digits that changed', () => {
    const { container, rerender } = render(
      <AnimatedSlotText value="$1,234.56" />,
    );

    rerender(<AnimatedSlotText value="$1,234.99" />);

    const rollingDigits = getRollingDigits(container);
    expect(rollingDigits).toHaveLength(2);
    expect(rollingDigits.map((digit) => digit.textContent)).toStrictEqual([
      '9',
      '9',
    ]);
    expect(
      rollingDigits.map((digit) => digit.getAttribute('data-previous')),
    ).toStrictEqual(['5', '6']);
    expect(rollingDigits[0]).toHaveAttribute('data-roll', 'up');
  });

  it('rolls down when a digit decreases', () => {
    const { container, rerender } = render(<AnimatedSlotText value="$5.50" />);

    rerender(<AnimatedSlotText value="$5.20" />);

    expect(getRollingDigits(container)[0]).toHaveAttribute('data-roll', 'down');
  });

  it('keeps the text content equal to the value while rolling', () => {
    const { container, rerender } = render(<AnimatedSlotText value="$99.99" />);

    rerender(<AnimatedSlotText value="$100.00" />);

    expect(container.textContent).toBe('$100.00');
  });

  it('returns to a single text node once the roll settles', () => {
    const { container, rerender } = render(
      <AnimatedSlotText value="$1,234.56" />,
    );
    rerender(<AnimatedSlotText value="$1,234.99" />);

    act(() => {
      jest.advanceTimersByTime(ROLL_DURATION_MS + 100);
    });

    expect(getRollingDigits(container)).toHaveLength(0);
    expect(container.textContent).toBe('$1,234.99');
    expect(container.childNodes).toHaveLength(1);
  });

  it('does not roll when animated is false', () => {
    const { container, rerender } = render(
      <AnimatedSlotText value="$1,234.56" animated={false} />,
    );

    rerender(<AnimatedSlotText value="$1,234.99" animated={false} />);

    expect(getRollingDigits(container)).toHaveLength(0);
    expect(container.textContent).toBe('$1,234.99');
  });

  it('does not roll when only the currency symbol changes', () => {
    const { container, rerender } = render(<AnimatedSlotText value="$1.00" />);

    rerender(<AnimatedSlotText value="€1.00" />);

    expect(getRollingDigits(container)).toHaveLength(0);
    expect(container.textContent).toBe('€1.00');
  });

  it('keeps the ticker out of the rolling digits', () => {
    const { container, rerender } = render(
      <AnimatedSlotText value="1.5 1INCH" />,
    );

    rerender(<AnimatedSlotText value="1.6 1INCH" />);

    expect(getRollingDigits(container)).toHaveLength(1);
    expect(container.textContent).toBe('1.6 1INCH');
  });
});
