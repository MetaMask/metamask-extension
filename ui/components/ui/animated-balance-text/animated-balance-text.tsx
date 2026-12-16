import React, { ComponentProps, useEffect, useMemo, useState } from 'react';
import classnames from 'clsx';
import { SensitiveText } from '@metamask/design-system-react';
import { AnimatedSlotText, ROLL_DURATION_MS } from './animated-slot-text';
import { getDecimalSeparator } from './get-roll-segments';

export type AnimatedBalanceTextProps = Omit<
  ComponentProps<typeof SensitiveText>,
  'children'
> & {
  /** The formatted balance, e.g. `$1,234.56`. */
  value: string;
  /** Shows `loadingValue` with a shimmer until the balance is known. */
  isLoading?: boolean;
  /** Placeholder shown while loading, e.g. `$0.00`. Rolls into `value` once loaded. */
  loadingValue: string;
  /** BCP 47 locale tag used to determine the decimal separator. */
  locale?: string;
};

/**
 * A balance that shimmers while it loads and rolls its digits when it
 * changes.
 *
 * - A balance that is already known when the component mounts is shown without
 *   a roll.
 * - When loading ends the shimmer dissolves over the same 400ms as the digit
 *   roll, so the two read as one motion rather than a cut.
 * - Privacy mode shows the masked value. `SensitiveText` does not render its
 *   children while hidden, so nothing rolls.
 * - `prefers-reduced-motion` is handled in CSS with `motion-safe:` and
 *   `motion-reduce:` variants: changes are shown immediately and the
 *   placeholder stays dimmed without a shimmer.
 * - Digits use tabular figures so the balance does not change width when a
 *   digit changes.
 * - While loading the placeholder is hidden from assistive technology so a
 *   screen reader never announces a made-up balance.
 *
 * @param props - The component props.
 * @param props.value - The formatted balance.
 * @param props.isLoading - Whether the balance is still loading.
 * @param props.loadingValue - The placeholder shown while loading.
 * @param props.locale - BCP 47 locale tag used to determine the decimal separator.
 * @param props.className - Extra class names for the text element.
 */
export const AnimatedBalanceText = ({
  value,
  isLoading = false,
  loadingValue,
  locale,
  className,
  ...textProps
}: AnimatedBalanceTextProps) => {
  const decimalSeparator = useMemo(
    () => (locale ? getDecimalSeparator(locale) : '.'),
    [locale],
  );
  const [wasLoading, setWasLoading] = useState(isLoading);
  const [isSettling, setIsSettling] = useState(false);

  // Derive the transition during render so the shimmer is still in the DOM on
  // the first render after loading ends. Removing it there would be the cut.
  if (wasLoading !== isLoading) {
    setWasLoading(isLoading);
    if (wasLoading && !isLoading) {
      setIsSettling(true);
    }
  }

  useEffect(() => {
    if (!isSettling) {
      return undefined;
    }

    const timeoutId = setTimeout(() => {
      setIsSettling(false);
    }, ROLL_DURATION_MS);

    return () => clearTimeout(timeoutId);
  }, [isSettling]);

  const isShimmering = isLoading || isSettling;

  return (
    <SensitiveText
      {...textProps}
      aria-hidden={isLoading ? true : undefined}
      className={classnames('tabular-nums', className, {
        // Tabular figures keep the balance the same width as digits change.
        'opacity-40 motion-safe:opacity-100': isLoading,
        'balance-shimmer': isShimmering,
        'balance-shimmer-settled': isSettling && !isLoading,
      })}
    >
      <AnimatedSlotText
        value={isLoading ? loadingValue : value}
        decimalSeparator={decimalSeparator}
      />
    </SensitiveText>
  );
};
