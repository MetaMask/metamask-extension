import { getIsTokenApprovalsDashboardEnabled } from './feature-flags';

const buildState = (tokenApprovalsDashboard?: unknown) =>
  ({
    metamask: {
      remoteFeatureFlags:
        tokenApprovalsDashboard === undefined
          ? {}
          : { tokenApprovalsDashboard },
    },
  }) as never;

describe('getIsTokenApprovalsDashboardEnabled', () => {
  it('returns true when the flag is enabled', () => {
    expect(
      getIsTokenApprovalsDashboardEnabled(buildState({ enabled: true })),
    ).toBe(true);
  });

  for (const [label, flag] of [
    ['missing', undefined],
    ['disabled', { enabled: false }],
    ['malformed', true],
  ] as [string, unknown][]) {
    it(`returns false when the flag is ${label}`, () => {
      expect(getIsTokenApprovalsDashboardEnabled(buildState(flag))).toBe(false);
    });
  }
});
