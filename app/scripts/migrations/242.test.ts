import { it as jestIt } from '@jest/globals';
import { cloneDeep } from 'lodash';
import { migrate, version } from './242';

type VersionedData = {
  meta: { version: number };
  data: Record<string, unknown>;
};

const createState = (profileMetricsState: unknown): VersionedData => ({
  meta: { version: version - 1 },
  data: {
    ProfileMetricsController: profileMetricsState,
    OtherController: { preserved: true },
  },
});

describe(`migration #${version}`, () => {
  jestIt(
    'resets proofBackfillEnqueued, reportedAccounts, and syncQueue while preserving other fields',
    async () => {
      const state = createState({
        initialEnqueueCompleted: true,
        initialDelayEndTimestamp: 1700000000000,
        accountSourceBackfillEnqueued: true,
        proofBackfillEnqueued: true,
        reportedAccounts: ['0x1234', '0x5678'],
        syncQueue: {
          'entropy-1': [{ address: '0x1234', scopes: ['eip155:0'] }],
        },
      });
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.meta.version).toBe(version);
      expect(state.data).toStrictEqual({
        ProfileMetricsController: {
          initialEnqueueCompleted: true,
          initialDelayEndTimestamp: 1700000000000,
          accountSourceBackfillEnqueued: true,
          proofBackfillEnqueued: false,
          reportedAccounts: [],
          syncQueue: {},
        },
        OtherController: { preserved: true },
      });
      expect(changedKeys).toStrictEqual(new Set(['ProfileMetricsController']));

      const repeatedChanges = new Set<string>();
      await migrate(state, repeatedChanges);
      expect(repeatedChanges.size).toBe(0);
    },
  );

  jestIt('resets state when only reportedAccounts is non-empty', async () => {
    const state = createState({
      proofBackfillEnqueued: false,
      reportedAccounts: ['0x1234'],
      syncQueue: {},
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.data.ProfileMetricsController).toStrictEqual({
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    });
    expect(changedKeys).toStrictEqual(new Set(['ProfileMetricsController']));
  });

  jestIt('handles legacy state missing reportedAccounts', async () => {
    const state = createState({
      initialEnqueueCompleted: true,
      proofBackfillEnqueued: true,
      syncQueue: {},
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.data.ProfileMetricsController).toStrictEqual({
      initialEnqueueCompleted: true,
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    });
    expect(changedKeys).toStrictEqual(new Set(['ProfileMetricsController']));
  });

  jestIt(
    'updates the version when ProfileMetricsController is absent',
    async () => {
      const state: VersionedData = {
        meta: { version: version - 1 },
        data: {},
      };
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.meta.version).toBe(version);
      expect(state.data).toStrictEqual({});
      expect(changedKeys.size).toBe(0);
    },
  );

  jestIt.each([
    null,
    'invalid',
    {
      initialEnqueueCompleted: true,
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    },
  ])(
    'leaves state unchanged when invalid or already reset: %p',
    async (profileMetricsState) => {
      const state = createState(profileMetricsState);
      const before = cloneDeep(state.data);
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.meta.version).toBe(version);
      expect(state.data).toStrictEqual(before);
      expect(changedKeys.size).toBe(0);
    },
  );
});
