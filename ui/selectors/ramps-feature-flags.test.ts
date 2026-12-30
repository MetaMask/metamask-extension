import {
  getIsRampsSellV2Enabled,
  getIsRampsServiceDisruptionActive,
  getRampsProvidersAheadOfHistory,
} from './ramps-feature-flags';

const mk = (flags = {}) => ({ metamask: { remoteFeatureFlags: flags } });

describe('ramps feature-flag selectors', () => {
  it('getIsRampsServiceDisruptionActive defaults to false', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(getIsRampsServiceDisruptionActive(mk() as any)).toBe(false);
  });
  it('getIsRampsServiceDisruptionActive reads the flag', () => {
    expect(
      getIsRampsServiceDisruptionActive(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mk({ rampsServiceDisruption: true }) as any,
      ),
    ).toBe(true);
  });

  describe('getRampsProvidersAheadOfHistory', () => {
    const enabledFlag = {
      enabled: true,
      minimumVersion: '0.0.0',
      providerIds: ['crossmint', 'transak'],
    };

    const emptyCases: [string, unknown][] = [
      ['missing', undefined],
      ['disabled', { ...enabledFlag, enabled: false }],
      [
        'below the minimum version',
        { ...enabledFlag, minimumVersion: '999.0.0' },
      ],
      ['without provider ids', { enabled: true, minimumVersion: '0.0.0' }],
      [
        'with an invalid id',
        { ...enabledFlag, providerIds: ['crossmint', ''] },
      ],
    ];

    for (const [label, flag] of emptyCases) {
      it(`returns an empty list when the flag is ${label}`, () => {
        expect(
          getRampsProvidersAheadOfHistory(
            mk({ rampsProvidersAheadOfHistory: flag }) as never,
          ),
        ).toStrictEqual([]);
      });
    }

    it('returns the provider ids when enabled', () => {
      expect(
        getRampsProvidersAheadOfHistory(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          mk({ rampsProvidersAheadOfHistory: enabledFlag }) as any,
        ),
      ).toStrictEqual(['crossmint', 'transak']);
    });

    it('unwraps a progressive rollout', () => {
      expect(
        getRampsProvidersAheadOfHistory(
          mk({
            rampsProvidersAheadOfHistory: {
              name: 'group-a',
              value: enabledFlag,
            },
          }) as never,
        ),
      ).toStrictEqual(['crossmint', 'transak']);
    });
  });

  describe('getIsRampsSellV2Enabled', () => {
    // The real app version (13.62.0) sits between these bounds, so a
    // minimumVersion of '0.0.0' is met and '999.0.0' is not. No semver mocking.
    const falseCases: [string, unknown][] = [
      ['missing', undefined],
      ['disabled', { enabled: false, minimumVersion: '0.0.0' }],
      [
        'enabled but below the minimum version',
        { enabled: true, minimumVersion: '999.0.0' },
      ],
      ['a non-object value', 'not-a-flag'],
    ];

    for (const [label, flag] of falseCases) {
      it(`returns false when the flag is ${label}`, () => {
        expect(
          getIsRampsSellV2Enabled(mk({ rampsSellV2Extension: flag }) as never),
        ).toBe(false);
      });
    }

    it('returns true when enabled and the version is met', () => {
      expect(
        getIsRampsSellV2Enabled(
          mk({
            rampsSellV2Extension: { enabled: true, minimumVersion: '0.0.0' },
          }) as never,
        ),
      ).toBe(true);
    });

    it('unwraps a progressive rollout', () => {
      expect(
        getIsRampsSellV2Enabled(
          mk({
            rampsSellV2Extension: {
              name: 'group-a',
              value: { enabled: true, minimumVersion: '0.0.0' },
            },
          }) as never,
        ),
      ).toBe(true);
    });
  });
});
