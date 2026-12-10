import type { Json } from '@metamask/utils';
import {
  CORE_UX_BALANCE_BREAKDOWN_FLAG_NAME,
  selectCoreUxBalanceBreakdownEnabled,
} from './balance-breakdown';

const createState = (flagValue?: Json) => {
  const remoteFeatureFlags: Record<string, Json> =
    flagValue === undefined
      ? {}
      : { [CORE_UX_BALANCE_BREAKDOWN_FLAG_NAME]: flagValue };
  return { metamask: { remoteFeatureFlags } };
};

describe('selectCoreUxBalanceBreakdownEnabled', () => {
  it('returns false when the flag is missing', () => {
    expect(selectCoreUxBalanceBreakdownEnabled(createState())).toBe(false);
  });

  it('returns the value of a boolean flag', () => {
    expect(selectCoreUxBalanceBreakdownEnabled(createState(true))).toBe(true);
    expect(selectCoreUxBalanceBreakdownEnabled(createState(false))).toBe(false);
  });

  it('returns true for an enabled version-gated flag the build satisfies', () => {
    expect(
      selectCoreUxBalanceBreakdownEnabled(
        createState({ enabled: true, minimumVersion: '0.0.0' }),
      ),
    ).toBe(true);
  });

  it('returns false for a version-gated flag above the build version', () => {
    expect(
      selectCoreUxBalanceBreakdownEnabled(
        createState({ enabled: true, minimumVersion: '999.0.0' }),
      ),
    ).toBe(false);
  });
});
