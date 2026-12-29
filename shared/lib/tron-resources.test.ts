import { CaipAssetId } from '@metamask/keyring-api';
import { MultichainNetworks } from '../constants/multichain/networks';
import { TRON_SPECIAL_ASSET_CAIP_TYPES } from '../constants/multichain/assets';
import {
  getTronNativeAssetId,
  getTronResourceAmountsFromMetadata,
  getTronResourcesFromMetadata,
  getTronResourcesFromSpecialAssetBalances,
  hasTronSpecialAssetBalances,
  parseTronResourceValue,
} from './tron-resources';

const chainId = MultichainNetworks.TRON;

const resourceAssetIds = {
  energy: `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.ENERGY}` as CaipAssetId,
  maxEnergy:
    `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.MAXIMUM_ENERGY}` as CaipAssetId,
  bandwidth:
    `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.BANDWIDTH}` as CaipAssetId,
  maxBandwidth:
    `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.MAXIMUM_BANDWIDTH}` as CaipAssetId,
};

const stakingAssetIds = {
  stakedForBandwidth:
    `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.STAKED_FOR_BANDWIDTH}` as CaipAssetId,
  inLockPeriod:
    `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.IN_LOCK_PERIOD}` as CaipAssetId,
};

const fullMetadata = {
  staking: {
    bandwidth: '6000000',
    energy: '5000000',
    inLockPeriod: '0',
    readyForWithdrawal: '0',
    rewards: '0',
  },
  bandwidth: {
    limit: '34851',
    available: '34851',
  },
  energy: {
    limit: '422103',
    available: '422103',
  },
};

describe('parseTronResourceValue', () => {
  it('parses numeric strings', () => {
    expect(parseTronResourceValue('500')).toBe(500);
    expect(parseTronResourceValue(' 42 ')).toBe(42);
    expect(parseTronResourceValue('-10')).toBe(-10);
  });

  it('parses finite numbers', () => {
    expect(parseTronResourceValue(0)).toBe(0);
    expect(parseTronResourceValue(34851)).toBe(34851);
  });

  it('keeps zero distinct from unavailable values', () => {
    expect(parseTronResourceValue('0')).toBe(0);
    expect(parseTronResourceValue(0)).toBe(0);
  });

  it('returns null for null, undefined, empty and malformed values', () => {
    expect(parseTronResourceValue(null)).toBeNull();
    expect(parseTronResourceValue(undefined)).toBeNull();
    expect(parseTronResourceValue('')).toBeNull();
    expect(parseTronResourceValue('   ')).toBeNull();
    expect(parseTronResourceValue('invalid')).toBeNull();
    expect(parseTronResourceValue(NaN)).toBeNull();
    expect(parseTronResourceValue(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseTronResourceValue({})).toBeNull();
    expect(parseTronResourceValue(['1'])).toBeNull();
  });
});

describe('getTronResourcesFromMetadata', () => {
  it('extracts energy and bandwidth values from full metadata, ignoring other sections', () => {
    expect(getTronResourcesFromMetadata(fullMetadata)).toStrictEqual({
      energy: { current: 422103, max: 422103 },
      bandwidth: { current: 34851, max: 34851 },
    });
  });

  it('keeps zero values distinct from null values', () => {
    expect(
      getTronResourcesFromMetadata({
        energy: { limit: '0', available: '0' },
      }),
    ).toStrictEqual({
      energy: { current: 0, max: 0 },
      bandwidth: { current: null, max: null },
    });
  });

  it('returns null values for missing or malformed fields', () => {
    expect(
      getTronResourcesFromMetadata({
        energy: { limit: null, available: 'not-a-number' },
        bandwidth: { limit: '100' },
      }),
    ).toStrictEqual({
      energy: { current: null, max: null },
      bandwidth: { current: null, max: 100 },
    });
  });

  it('returns null when sections are not objects', () => {
    expect(
      getTronResourcesFromMetadata({
        energy: null,
        bandwidth: 'invalid',
      } as never),
    ).toBeNull();
  });

  it('returns null when no Tron metadata section is present', () => {
    expect(getTronResourcesFromMetadata(undefined)).toBeNull();
    expect(getTronResourcesFromMetadata({})).toBeNull();
    expect(getTronResourcesFromMetadata({ other: 'value' })).toBeNull();
    expect(getTronResourcesFromMetadata('invalid')).toBeNull();
    expect(getTronResourcesFromMetadata(null)).toBeNull();
  });
});

describe('getTronResourceAmountsFromMetadata', () => {
  it('emits current energy and bandwidth amounts as special-asset ids', () => {
    expect(
      getTronResourceAmountsFromMetadata(
        { amount: '1', metadata: fullMetadata },
        chainId,
      ),
    ).toStrictEqual({
      [resourceAssetIds.energy]: '422103',
      [resourceAssetIds.bandwidth]: '34851',
    });
  });

  it('omits keys when the current value is unavailable', () => {
    expect(
      getTronResourceAmountsFromMetadata(
        {
          amount: '1',
          metadata: { bandwidth: { available: '300', limit: '600' } },
        },
        chainId,
      ),
    ).toStrictEqual({
      [resourceAssetIds.bandwidth]: '300',
    });
  });

  it('emits zero amounts and returns empty when metadata is unused', () => {
    expect(
      getTronResourceAmountsFromMetadata(
        { amount: '1', metadata: { energy: { available: '0', limit: '0' } } },
        chainId,
      ),
    ).toStrictEqual({
      [resourceAssetIds.energy]: '0',
    });
    expect(
      getTronResourceAmountsFromMetadata(undefined, chainId),
    ).toStrictEqual({});
  });
});

describe('getTronResourcesFromSpecialAssetBalances', () => {
  it('extracts values from resource special assets', () => {
    const balances = {
      [resourceAssetIds.energy]: { amount: '500' },
      [resourceAssetIds.maxEnergy]: { amount: '1000' },
      [resourceAssetIds.bandwidth]: { amount: '300' },
      [resourceAssetIds.maxBandwidth]: { amount: '600' },
      [stakingAssetIds.stakedForBandwidth]: { amount: '6000000' },
      [stakingAssetIds.inLockPeriod]: { amount: '0' },
    } as Record<CaipAssetId, { amount: string }>;

    expect(
      getTronResourcesFromSpecialAssetBalances(
        balances as Record<CaipAssetId, never>,
        chainId,
      ),
    ).toStrictEqual({
      energy: { current: 500, max: 1000 },
      bandwidth: { current: 300, max: 600 },
    });
  });

  it('returns null values for missing and malformed entries', () => {
    const balances = {
      [resourceAssetIds.energy]: { amount: '500' },
      [resourceAssetIds.maxEnergy]: { amount: 'invalid' },
    } as Record<CaipAssetId, { amount: string }>;

    expect(
      getTronResourcesFromSpecialAssetBalances(
        balances as Record<CaipAssetId, never>,
        chainId,
      ),
    ).toStrictEqual({
      energy: { current: 500, max: null },
      bandwidth: { current: null, max: null },
    });
  });

  it('returns all null values for empty balances', () => {
    expect(
      getTronResourcesFromSpecialAssetBalances(
        {} as Record<CaipAssetId, never>,
        chainId,
      ),
    ).toStrictEqual({
      energy: { current: null, max: null },
      bandwidth: { current: null, max: null },
    });
  });
});

describe('hasTronSpecialAssetBalances', () => {
  it('returns true when at least one resource special asset exists', () => {
    const balances = {
      [resourceAssetIds.energy]: { amount: '500' },
    } as Record<CaipAssetId, { amount: string }>;

    expect(
      hasTronSpecialAssetBalances(
        balances as Record<CaipAssetId, never>,
        chainId,
      ),
    ).toBe(true);
  });

  it('returns false when no resource special assets exist', () => {
    expect(hasTronSpecialAssetBalances({}, chainId)).toBe(false);
  });
});

describe('getTronNativeAssetId', () => {
  it('builds the TRX native asset ID for the chain', () => {
    expect(getTronNativeAssetId(chainId)).toBe(`${chainId}/slip44:195`);
  });
});
