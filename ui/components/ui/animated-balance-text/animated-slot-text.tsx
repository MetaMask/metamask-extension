import React, { useEffect, useState } from 'react';
import classnames from 'clsx';
import { getRollSegments } from './get-roll-segments';

/**
 * Keep in sync with the `400ms` roll animation in the class names below. The
 * rolling markup is swapped back to a single plain string once it elapses.
 */
export const ROLL_DURATION_MS = 400;
const SETTLE_DELAY_MS = ROLL_DURATION_MS + 50;

type Snapshot = {
  value: string;
  /** The value shown before the latest change, or `null` once the roll settled. */
  previousValue: string | null;
};

export type AnimatedSlotTextProps = {
  /** The full formatted value, e.g. `$1,234.56`. */
  value: string;
  /** When `false` every change is applied immediately without rolling. */
  animated?: boolean;
};

/**
 * Renders `value` and rolls the digits that change between renders.
 *
 * - The first render never rolls, so a balance that is already known appears
 *   without animation.
 * - Digits that did not change, the currency symbol and separators are plain
 *   text. A rolling digit is a single element whose outgoing digit lives in a
 *   CSS pseudo-element, so the DOM text, and therefore what screen readers and
 *   tests see, is always exactly `value` with no duplicated digits.
 * - Once the roll finishes the value goes back to a single text node.
 *
 * @param props - The component props.
 * @param props.value - The full formatted value.
 * @param props.animated - Whether changes roll. Defaults to `true`.
 */
export const AnimatedSlotText = ({
  value,
  animated = true,
}: AnimatedSlotTextProps) => {
  const [snapshot, setSnapshot] = useState<Snapshot>({
    value,
    previousValue: null,
  });

  // Derive the transition during render (instead of in an effect) so the new
  // value never paints without its roll.
  if (snapshot.value !== value) {
    setSnapshot({
      value,
      previousValue: animated ? snapshot.value : null,
    });
  }

  const { previousValue } = snapshot;

  useEffect(() => {
    if (previousValue === null) {
      return undefined;
    }

    const timeoutId = setTimeout(() => {
      setSnapshot((current) => ({ ...current, previousValue: null }));
    }, SETTLE_DELAY_MS);

    return () => clearTimeout(timeoutId);
  }, [previousValue, snapshot.value]);

  const segments =
    animated && previousValue !== null
      ? getRollSegments(previousValue, snapshot.value)
      : null;

  if (!segments) {
    return <>{value}</>;
  }

  return (
    <>
      {segments.map((segment) =>
        segment.type === 'text' ? (
          <React.Fragment key={segment.key}>{segment.text}</React.Fragment>
        ) : (
          <span
            key={segment.key}
            className={classnames(
              'animated-slot-text__digit group relative inline-block overflow-x-visible overflow-y-clip align-top text-center [font-family:inherit]',
              // The outgoing digit is drawn by `::before` with empty alternative
              // text, so it is not part of the text content or the a11y tree.
              'motion-safe:before:absolute motion-safe:before:inset-x-0 motion-safe:before:top-0 motion-safe:before:[font-family:inherit]',
              "motion-safe:before:content-[attr(data-previous)_/_'']",
              'motion-safe:data-[roll=up]:before:[animation:animated-slot-text-leave-up_400ms_cubic-bezier(0.22,1,0.36,1)_both]',
              'motion-safe:data-[roll=down]:before:[animation:animated-slot-text-leave-down_400ms_cubic-bezier(0.22,1,0.36,1)_both]',
            )}
            data-roll={segment.direction}
            data-previous={segment.previousCharacter}
          >
            <span
              className={classnames(
                'animated-slot-text__current inline-block align-top [font-family:inherit]',
                'motion-safe:group-data-[roll=up]:[animation:animated-slot-text-enter-from-below_400ms_cubic-bezier(0.22,1,0.36,1)_both]',
                'motion-safe:group-data-[roll=down]:[animation:animated-slot-text-enter-from-above_400ms_cubic-bezier(0.22,1,0.36,1)_both]',
              )}
            >
              {segment.character}
            </span>
          </span>
        ),
      )}
    </>
  );
};
