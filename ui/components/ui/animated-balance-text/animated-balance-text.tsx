import React, { ComponentProps } from 'react';
import classnames from 'clsx';
import { SensitiveText } from '@metamask/design-system-react';
import { AnimatedSlotText } from './animated-slot-text';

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
};

/**
 * A balance that shimmers while it loads and rolls its digits when it
 * changes.
 *
 * - A balance that is already known when the component mounts is shown without
 *   a roll.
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
 * @param props.className - Extra class names for the text element.
 */
export const AnimatedBalanceText = ({
  value,
  isLoading = false,
  loadingValue,
  className,
  ...textProps
}: AnimatedBalanceTextProps) => {
  return (
    <SensitiveText
      {...textProps}
      aria-hidden={isLoading ? true : undefined}
      className={classnames('tabular-nums', className, {
        // Tabular figures keep the balance the same width as digits change.
        'opacity-40 motion-safe:opacity-100 balance-shimmer': isLoading,
      })}
    >
      <AnimatedSlotText value={isLoading ? loadingValue : value} />
    </SensitiveText>
  );
};
