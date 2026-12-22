import {
  applySentryRemoteRates,
  getErrorSampleRate,
  getPersistenceWriteTelemetrySampleRate,
  getRemoteTransactionSampleRates,
  getRemoteWrapperSampleRate,
  PERSISTENCE_WRITE_TELEMETRY_SAMPLE_RATE,
  resetSentryRemoteRates,
} from './sentry-remote-rates';
import { shouldSampleWrappers } from './wrapper-sampling';
import { getManifestFlags } from './manifestFlags';

jest.mock('./manifestFlags', () => ({
  getManifestFlags: jest.fn(() => ({})),
}));

const mockedGetManifestFlags = jest.mocked(getManifestFlags);

const SAMPLED_TRACE_ID = '00000000aaaaaaaaaaaaaaaaaaaaaaaa'; // bucket 0
const UNSAMPLED_TRACE_ID = 'ffffffffaaaaaaaaaaaaaaaaaaaaaaaa'; // bucket 7295

function mockPersistedState(sentryFlag: unknown) {
  globalThis.stateHooks = {
    getPersistedState: async () => ({
      data: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags: { sentry: sentryFlag },
        },
      },
    }),
    getSentryState: () => ({ browser: '', version: '' }),
  };
}

function mockClient() {
  const options: { tracesSampleRate?: number; sampleRate?: number } = {
    tracesSampleRate: 0.0075,
  };
  return { getOptions: () => options, options };
}

const EMPTY_APPLIED_RATES = {
  tracesSampleRate: undefined,
  wrapperSampleRate: undefined,
  transactionSampleRates: undefined,
  errorSampleRate: undefined,
  errorSampleRates: undefined,
  persistenceWriteSampleRate: undefined,
};

describe('applySentryRemoteRates', () => {
  beforeEach(() => {
    globalThis.stateHooks = {} as typeof globalThis.stateHooks;
  });

  afterEach(() => {
    resetSentryRemoteRates();
    mockedGetManifestFlags.mockReturnValue({});
    // @ts-expect-error test cleanup of the global hook
    delete globalThis.stateHooks;
  });

  it('applies valid remote rates to the client and wrapper cache', async () => {
    mockPersistedState({ tracesSampleRate: 0.02, wrapperSampleRate: 0.5 });
    const client = mockClient();

    const applied = await applySentryRemoteRates(client);

    expect(applied).toStrictEqual({
      tracesSampleRate: 0.02,
      wrapperSampleRate: 0.5,
      transactionSampleRates: undefined,
      errorSampleRate: undefined,
      errorSampleRates: undefined,
      persistenceWriteSampleRate: undefined,
    });
    expect(client.options.tracesSampleRate).toBe(0.02);
    expect(getRemoteWrapperSampleRate()).toBe(0.5);
  });

  it('accepts the boundary rates 0 and 1', async () => {
    mockPersistedState({ tracesSampleRate: 0, wrapperSampleRate: 1 });
    const client = mockClient();

    await applySentryRemoteRates(client);

    expect(client.options.tracesSampleRate).toBe(0);
    expect(getRemoteWrapperSampleRate()).toBe(1);
  });

  const INVALID_RATES: [label: string, value: unknown][] = [
    ['negative', -0.1],
    ['above one', 1.5],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['string', '0.5'],
    ['null', null],
    ['object', { rate: 0.5 }],
  ];
  for (const [label, value] of INVALID_RATES) {
    it(`ignores an invalid rate (${label}) and keeps fallbacks`, async () => {
      mockPersistedState({ tracesSampleRate: value, wrapperSampleRate: value });
      const client = mockClient();

      const applied = await applySentryRemoteRates(client);

      expect(applied).toStrictEqual({
        tracesSampleRate: undefined,
        wrapperSampleRate: undefined,
        transactionSampleRates: undefined,
        errorSampleRate: undefined,
        errorSampleRates: undefined,
        persistenceWriteSampleRate: undefined,
      });
      expect(client.options.tracesSampleRate).toBe(0.0075);
      expect(getRemoteWrapperSampleRate()).toBeUndefined();
    });
  }

  it('applies a partial flag without touching the other rate', async () => {
    mockPersistedState({ wrapperSampleRate: 0.05 });
    const client = mockClient();

    await applySentryRemoteRates(client);

    expect(client.options.tracesSampleRate).toBe(0.0075);
    expect(getRemoteWrapperSampleRate()).toBe(0.05);
  });

  it('falls back when the sentry flag is absent', async () => {
    mockPersistedState(undefined);
    const client = mockClient();

    const applied = await applySentryRemoteRates(client);

    expect(applied).toStrictEqual({
      tracesSampleRate: undefined,
      wrapperSampleRate: undefined,
      transactionSampleRates: undefined,
      errorSampleRate: undefined,
      errorSampleRates: undefined,
      persistenceWriteSampleRate: undefined,
    });
    expect(client.options.tracesSampleRate).toBe(0.0075);
  });

  it('falls back to the compile-time rate when the hook never registers', async () => {
    jest.useFakeTimers();
    const client = mockClient();

    const applied = applySentryRemoteRates(client);
    // Exhaust the bounded wait without the hook ever appearing.
    await jest.advanceTimersByTimeAsync(50 * 100);

    await expect(applied).resolves.toStrictEqual(EMPTY_APPLIED_RATES);
    expect(client.options.tracesSampleRate).toBe(0.0075);
    expect(getRemoteWrapperSampleRate()).toBeUndefined();
    jest.useRealTimers();
  });

  it('waits for the persisted-state hook, then applies once it registers', async () => {
    jest.useFakeTimers();
    const client = mockClient();

    // Hook absent at call time (sentry-install runs before setup-initial-state-hooks).
    const applied = applySentryRemoteRates(client);
    // State-hooks registers a few ticks later.
    mockPersistedState({ tracesSampleRate: 0.03 });
    await jest.advanceTimersByTimeAsync(100);

    await expect(applied).resolves.toStrictEqual({
      tracesSampleRate: 0.03,
      wrapperSampleRate: undefined,
      transactionSampleRates: undefined,
      errorSampleRate: undefined,
      errorSampleRates: undefined,
      persistenceWriteSampleRate: undefined,
    });
    expect(client.options.tracesSampleRate).toBe(0.03);
    jest.useRealTimers();
  });

  it('still applies when the hook registers on the last poll interval', async () => {
    jest.useFakeTimers();
    const client = mockClient();

    // Absent through nearly the whole poll window (50 × 100ms).
    const applied = applySentryRemoteRates(client);
    await jest.advanceTimersByTimeAsync(49 * 100);
    // Registers right at the end — must still be picked up (not missed by the
    // check-then-wait off-by-one).
    mockPersistedState({ tracesSampleRate: 0.04 });
    await jest.advanceTimersByTimeAsync(100);

    await expect(applied).resolves.toStrictEqual({
      tracesSampleRate: 0.04,
      wrapperSampleRate: undefined,
      transactionSampleRates: undefined,
      errorSampleRate: undefined,
      errorSampleRates: undefined,
      persistenceWriteSampleRate: undefined,
    });
    expect(client.options.tracesSampleRate).toBe(0.04);
    jest.useRealTimers();
  });

  it('falls back when reading persisted state throws', async () => {
    globalThis.stateHooks = {
      getPersistedState: async () => {
        throw new Error('storage unavailable');
      },
      getSentryState: () => ({ browser: '', version: '' }),
    };

    await expect(applySentryRemoteRates(mockClient())).resolves.toStrictEqual(
      EMPTY_APPLIED_RATES,
    );
    expect(getRemoteWrapperSampleRate()).toBeUndefined();
  });

  it('works without a client (wrapper rate only)', async () => {
    mockPersistedState({ tracesSampleRate: 0.02, wrapperSampleRate: 0.5 });

    const applied = await applySentryRemoteRates();

    expect(applied.tracesSampleRate).toBe(0.02);
    expect(getRemoteWrapperSampleRate()).toBe(0.5);
  });

  describe('persistenceWriteSampleRate', () => {
    it('falls back to the compile-time default when absent', () => {
      expect(PERSISTENCE_WRITE_TELEMETRY_SAMPLE_RATE).toBe(0);
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(0);
    });

    it('uses the remote override once applied', async () => {
      mockPersistedState({ persistenceWriteSampleRate: 0.25 });

      const applied = await applySentryRemoteRates();

      expect(applied.persistenceWriteSampleRate).toBe(0.25);
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(0.25);
    });

    it('is capped by the remote tracesSampleRate', async () => {
      mockPersistedState({
        persistenceWriteSampleRate: 0.5,
        tracesSampleRate: 0.01,
      });

      await applySentryRemoteRates();

      expect(getPersistenceWriteTelemetrySampleRate()).toBe(0.01);
    });

    it('drops every write when the remote tracesSampleRate is 0', async () => {
      mockPersistedState({
        persistenceWriteSampleRate: 1,
        tracesSampleRate: 0,
      });

      await applySentryRemoteRates();

      expect(getPersistenceWriteTelemetrySampleRate()).toBe(0);
    });

    it('accepts the boundary rates 0 and 1', async () => {
      mockPersistedState({ persistenceWriteSampleRate: 0 });
      await applySentryRemoteRates();
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(0);

      resetSentryRemoteRates();
      mockPersistedState({ persistenceWriteSampleRate: 1 });
      await applySentryRemoteRates();
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(1);
    });

    it('ignores an invalid remote rate and keeps the default', async () => {
      mockPersistedState({ persistenceWriteSampleRate: 1.5 });

      await applySentryRemoteRates();

      expect(getPersistenceWriteTelemetrySampleRate()).toBe(
        PERSISTENCE_WRITE_TELEMETRY_SAMPLE_RATE,
      );
    });

    it('applies persistenceWriteSampleRate from manifest overrides', async () => {
      mockedGetManifestFlags.mockReturnValue({
        remoteFeatureFlags: {
          sentry: { persistenceWriteSampleRate: 1 },
        },
      });
      mockPersistedState(undefined);

      const applied = await applySentryRemoteRates();

      expect(applied.persistenceWriteSampleRate).toBe(1);
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(1);
    });

    it('lets manifest overrides win over persisted remote rates', async () => {
      mockedGetManifestFlags.mockReturnValue({
        remoteFeatureFlags: {
          sentry: { persistenceWriteSampleRate: 1 },
        },
      });
      mockPersistedState({ persistenceWriteSampleRate: 0.25 });

      const applied = await applySentryRemoteRates();

      expect(applied.persistenceWriteSampleRate).toBe(1);
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(1);
    });

    it('applies manifest rates when the persisted-state hook never registers', async () => {
      jest.useFakeTimers();
      mockedGetManifestFlags.mockReturnValue({
        remoteFeatureFlags: {
          sentry: { persistenceWriteSampleRate: 1 },
        },
      });

      const applied = applySentryRemoteRates();
      await jest.advanceTimersByTimeAsync(50 * 100);

      await expect(applied).resolves.toStrictEqual({
        ...EMPTY_APPLIED_RATES,
        persistenceWriteSampleRate: 1,
      });
      expect(getPersistenceWriteTelemetrySampleRate()).toBe(1);
      jest.useRealTimers();
    });
  });

  describe('transactionSampleRates', () => {
    it('caches a valid name -> rate map', async () => {
      mockPersistedState({
        transactionSampleRates: { 'Noisy Transaction': 0.001, 'Quiet One': 1 },
      });

      await applySentryRemoteRates();

      expect(getRemoteTransactionSampleRates()).toStrictEqual({
        'Noisy Transaction': 0.001,
        'Quiet One': 1,
      });
    });

    it('drops invalid entries and keeps valid ones', async () => {
      mockPersistedState({
        transactionSampleRates: {
          'Valid Entry': 0.5,
          'Out Of Range': 2,
          'Wrong Type': 'high',
          'Not Finite': Infinity,
        },
      });

      await applySentryRemoteRates();

      expect(getRemoteTransactionSampleRates()).toStrictEqual({
        'Valid Entry': 0.5,
      });
    });

    const INVALID_RATE_MAPS: [label: string, value: unknown][] = [
      ['array', [0.5]],
      ['string', 'AssetsDataSourceTiming=0'],
      ['number', 0.5],
      ['null', null],
      ['all-invalid map', { 'Only Entry': -1 }],
      ['empty map', {}],
    ];
    for (const [label, value] of INVALID_RATE_MAPS) {
      it(`yields undefined for a ${label} value`, async () => {
        mockPersistedState({ transactionSampleRates: value });

        await applySentryRemoteRates();

        expect(getRemoteTransactionSampleRates()).toBeUndefined();
      });
    }
  });

  describe('globalThis cache — cross-bundle instance isolation', () => {
    // Simulates the MV2 scenario where Webpack bundles sentry-remote-rates.ts
    // into two separate <script> chunks. Each chunk gets its own module
    // instance with its own local variable, but both share `globalThis`.
    // This test uses `jest.resetModules()` to create a second isolated
    // instance and verifies that rates written through one instance are
    // immediately visible to getters on the other.
    it('rates written by one module instance are visible to another instance', async () => {
      // Instance A: simulates the Sentry chunk that calls applySentryRemoteRates.
      mockPersistedState({ persistenceWriteSampleRate: 0.75 });
      await applySentryRemoteRates();

      // Instance B: simulates the main background bundle that only calls getters.
      // jest.resetModules() creates a fresh module registry, giving us a new
      // module instance with its own local variables — but the same globalThis.
      jest.resetModules();
      const {
        getPersistenceWriteTelemetrySampleRate:
          getPersistenceWriteTelemetrySampleRateB,
        getRemoteWrapperSampleRate: getRemoteWrapperSampleRateB,
      } = await import('./sentry-remote-rates');

      // The fresh instance must see the value written by instance A via globalThis.
      expect(getPersistenceWriteTelemetrySampleRateB()).toBe(0.75);
      // Unset fields fall back to their defaults on the new instance too.
      expect(getRemoteWrapperSampleRateB()).toBeUndefined();
    });
  });

  describe('shouldSampleWrappers integration', () => {
    it('uses the compile-time rate when no override was applied', () => {
      expect(shouldSampleWrappers(SAMPLED_TRACE_ID)).toBe(true);
      expect(shouldSampleWrappers(UNSAMPLED_TRACE_ID)).toBe(false);
    });

    it('uses the remote override once applied', async () => {
      mockPersistedState({ wrapperSampleRate: 1 });
      await applySentryRemoteRates();

      expect(shouldSampleWrappers(UNSAMPLED_TRACE_ID)).toBe(true);

      resetSentryRemoteRates();
      expect(shouldSampleWrappers(UNSAMPLED_TRACE_ID)).toBe(false);
    });
  });
});

describe('error sample rates', () => {
  beforeEach(() => {
    globalThis.stateHooks = {} as typeof globalThis.stateHooks;
  });

  afterEach(() => {
    resetSentryRemoteRates();
    mockedGetManifestFlags.mockReturnValue({});
    // @ts-expect-error test cleanup of the global hook
    delete globalThis.stateHooks;
  });

  it('defaults to 1', async () => {
    mockPersistedState({ tracesSampleRate: 0.02 });
    const client = mockClient();

    await applySentryRemoteRates(client);

    expect(getErrorSampleRate()).toBe(1);
  });

  it('reads errorSampleRate without setting the client sampleRate', async () => {
    mockPersistedState({ errorSampleRate: 0.1 });
    const client = mockClient();

    await applySentryRemoteRates(client);

    expect(client.options.sampleRate).toBeUndefined();
    expect(getErrorSampleRate()).toBe(0.1);
  });

  it('accepts 0', async () => {
    mockPersistedState({ errorSampleRate: 0 });
    const client = mockClient();

    await applySentryRemoteRates(client);

    expect(getErrorSampleRate()).toBe(0);
  });

  it('lets an override beat the base rate, exactly or by prefix', async () => {
    mockPersistedState({
      errorSampleRate: 0.2,
      errorSampleRates: {
        'exact message': 0.01,
        'Failed to get selected multichain account*': 0.05,
        'Failed*': 0.5,
      },
    });

    await applySentryRemoteRates(mockClient());

    expect(getErrorSampleRate('exact message')).toBe(0.01);
    expect(getErrorSampleRate('exact message plus')).toBe(0.2);
    expect(
      getErrorSampleRate(
        'Failed to get selected multichain account for network: solana:abc',
      ),
    ).toBe(0.05);
    expect(getErrorSampleRate('Failed elsewhere')).toBe(0.5);
    expect(getErrorSampleRate('other')).toBe(0.2);
    expect(getErrorSampleRate(undefined)).toBe(0.2);
  });

  it('ignores malformed override entries', async () => {
    mockPersistedState({
      errorSampleRates: { good: 0.3, negative: -1, text: '0.5', nan: NaN },
    });

    await applySentryRemoteRates(mockClient());

    expect(getErrorSampleRate('good')).toBe(0.3);
    expect(getErrorSampleRate('negative')).toBe(1);
    expect(getErrorSampleRate('text')).toBe(1);
  });

  it('ignores a non-object errorSampleRates', async () => {
    mockPersistedState({ errorSampleRates: [0.1] });

    await applySentryRemoteRates(mockClient());

    expect(getErrorSampleRate('x')).toBe(1);
  });

  it('reads errorSampleRate from manifest overrides over the persisted flag', async () => {
    mockPersistedState({ errorSampleRate: 0.5 });
    mockedGetManifestFlags.mockReturnValue({
      remoteFeatureFlags: { sentry: { errorSampleRate: 0.25 } },
    });
    const client = mockClient();

    await applySentryRemoteRates(client);

    expect(getErrorSampleRate()).toBe(0.25);
  });

  for (const value of [1.5, -1, '0.5', Number.NaN]) {
    it(`ignores the invalid value ${String(value)}`, async () => {
      mockPersistedState({ errorSampleRate: value });
      const client = mockClient();

      await applySentryRemoteRates(client);

      expect(getErrorSampleRate()).toBe(1);
    });
  }
});
