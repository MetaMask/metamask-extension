import { useSelector } from 'react-redux';
import { getIsRampsSellV2Enabled } from '../../selectors/ramps-feature-flags';

/**
 * Single gate point for the ramps Sell V2 experience.
 *
 * Reads the version-gated `rampsSellV2Extension` remote feature flag and fails
 * closed to `false`. Wave 0 ships no Sell V2 UI, so this hook exists for future
 * surfaces to consume as the one place the flag is checked.
 *
 * @returns Whether ramps Sell V2 is enabled.
 */
export function useRampsSellV2Enabled(): boolean {
  return useSelector(getIsRampsSellV2Enabled);
}
