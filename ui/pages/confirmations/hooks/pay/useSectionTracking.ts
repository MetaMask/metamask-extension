import { useState } from 'react';

export type SectionTrackingResult<SectionType extends string = string> = {
  presented?: SectionType;
  selected: SectionType;
  switchCount: number;
};

/**
 * Tracks a payment section's initial (`presented`), current (`selected`), and
 * switch count (`switchCount`).
 *
 * `presented` is captured the first time `isActive` is true. `switchCount`
 * increments whenever `isActive` is true and `switchKey` changes from its
 * previous recorded value.
 *
 * @param currentSection - Current section identifier.
 * @param isActive - Whether the section is ready to be recorded.
 * @param switchKey - Key compared across renders to detect switches.
 * @param resetKey - Resets tracked values when changed (e.g. transaction id).
 * @returns The presented section, current section, and switch count.
 */
export function useSectionTracking<SectionType extends string>(
  currentSection: SectionType,
  isActive: boolean,
  switchKey: string = currentSection,
  resetKey?: string,
): SectionTrackingResult<SectionType> {
  const [tracking, setTracking] = useState<{
    presented?: SectionType;
    previousKey?: string;
    resetKey?: string;
    switchCount: number;
  }>({ resetKey, switchCount: 0 });

  if (tracking.resetKey !== resetKey) {
    setTracking({
      presented: isActive ? currentSection : undefined,
      previousKey: isActive ? switchKey : undefined,
      resetKey,
      switchCount: 0,
    });
  } else if (isActive) {
    if (tracking.presented === undefined) {
      setTracking({
        presented: currentSection,
        previousKey: switchKey,
        resetKey,
        switchCount: 0,
      });
    } else if (
      tracking.previousKey !== undefined &&
      tracking.previousKey !== switchKey
    ) {
      setTracking({
        presented: tracking.presented,
        previousKey: switchKey,
        resetKey,
        switchCount: tracking.switchCount + 1,
      });
    }
  }

  return {
    presented: tracking.resetKey === resetKey ? tracking.presented : undefined,
    selected: currentSection,
    switchCount: tracking.resetKey === resetKey ? tracking.switchCount : 0,
  };
}
