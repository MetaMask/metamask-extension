import type { Json } from '@metamask/utils';
import {
  HOMEPAGE_BALANCE_BREAKDOWN_FLAG_NAME,
  selectHomepageBalanceBreakdownEnabled,
} from './balance-breakdown';

const createState = (flagValue?: Json) => {
  const remoteFeatureFlags: Record<string, Json> =
    flagValue === undefined
      ? {}
      : { [HOMEPAGE_BALANCE_BREAKDOWN_FLAG_NAME]: flagValue };
  return { metamask: { remoteFeatureFlags } };
};

describe('selectHomepageBalanceBreakdownEnabled', () => {
  it('returns false when the flag is missing', () => {
    expect(selectHomepageBalanceBreakdownEnabled(createState())).toBe(false);
  });

  it('returns the value of a boolean flag', () => {
    expect(selectHomepageBalanceBreakdownEnabled(createState(true))).toBe(true);
    expect(selectHomepageBalanceBreakdownEnabled(createState(false))).toBe(
      false,
    );
  });

  it('returns true for an enabled version-gated flag the build satisfies', () => {
    expect(
      selectHomepageBalanceBreakdownEnabled(
        createState({ enabled: true, minimumVersion: '0.0.0' }),
      ),
    ).toBe(true);
  });

  it('returns false for a version-gated flag above the build version', () => {
    expect(
      selectHomepageBalanceBreakdownEnabled(
        createState({ enabled: true, minimumVersion: '999.0.0' }),
      ),
    ).toBe(false);
  });
});
