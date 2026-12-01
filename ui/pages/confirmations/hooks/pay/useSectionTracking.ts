import { useState } from 'react';

export type SectionTrackingResult<SectionType extends string = string> = {
  presented?: SectionType;
  selected: SectionType;
  switchCount: number;
};

export function useSectionTracking<SectionType extends string>(
  currentSection: SectionType,
  isActive: boolean,
  switchKey: string = currentSection,
  resetKey?: string,
): SectionTrackingResult<SectionType> {
  const [state, setState] = useState<{
    presented?: SectionType;
    previousKey?: string;
    resetKey?: string;
    switchCount: number;
  }>({ resetKey, switchCount: 0 });
  const isSameKey = state.resetKey === resetKey;
  if (!isSameKey || (isActive && state.presented === undefined)) {
    setState({
      presented: isActive ? currentSection : undefined,
      previousKey: isActive ? switchKey : undefined,
      resetKey,
      switchCount: 0,
    });
  } else if (isActive && state.previousKey && state.previousKey !== switchKey) {
    setState({
      ...state,
      previousKey: switchKey,
      switchCount: state.switchCount + 1,
    });
  }
  return {
    presented: isSameKey ? state.presented : undefined,
    selected: currentSection,
    switchCount: isSameKey ? state.switchCount : 0,
  };
}
