import { it as jestIt } from '@jest/globals';
import { cloneDeep } from 'lodash';
import { migrate, version } from './241';

describe(`migration #${version}`, () => {
  it('updates the version metadata', () => {
    const versionedData = createVersionedData({});
    const changedKeys = new Set<string>();

    migrate(versionedData, changedKeys);

    expect(versionedData.meta.version).toBe(version);
  });

  it('goes through all RPC endpoints for chains we know support EIP-1559 and ensures their support is reflected in NetworkController state', () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0x1': {
            chainId: '0x1',
            rpcEndpoints: [
              { networkClientId: 'mainnet' },
              { networkClientId: 'AAAA-AAAA-AAAA-AAAA' },
            ],
          },
          '0x5': {
            chainId: '0x5',
            rpcEndpoints: [{ networkClientId: 'goerli' }],
          },
        },
        networksMetadata: {
          mainnet: { EIPS: { '1559': false } },
          'AAAA-AAAA-AAAA-AAAA': { EIPS: {} },
          goerli: { EIPS: { '1559': false } },
        },
      },
    });
    const changedKeys = new Set<string>();

    migrate(versionedData, changedKeys);

    expect(versionedData.data.NetworkController).toStrictEqual({
      networkConfigurationsByChainId: {
        '0x1': {
          chainId: '0x1',
          rpcEndpoints: [
            { networkClientId: 'mainnet' },
            { networkClientId: 'AAAA-AAAA-AAAA-AAAA' },
          ],
        },
        '0x5': {
          chainId: '0x5',
          rpcEndpoints: [{ networkClientId: 'goerli' }],
        },
      },
      networksMetadata: {
        mainnet: { EIPS: { '1559': true } },
        'AAAA-AAAA-AAAA-AAAA': { EIPS: { '1559': true } },
        goerli: { EIPS: { '1559': true } },
      },
    });
    expect(changedKeys).toStrictEqual(new Set(['NetworkController']));
  });

  it('creates the EIPS object for a supported chain when it is missing', () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0x1': {
            chainId: '0x1',
            rpcEndpoints: [{ networkClientId: 'mainnet' }],
          },
        },
        networksMetadata: {
          mainnet: { status: 'available' },
        },
      },
    });

    migrate(versionedData, new Set());

    expect(versionedData.data.NetworkController).toMatchObject({
      networksMetadata: {
        mainnet: { status: 'available', EIPS: { '1559': true } },
      },
    });
  });

  it('matches supported chains regardless of the case of the chain ID', () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0xA4B1': {
            chainId: '0xA4B1',
            rpcEndpoints: [{ networkClientId: 'arbitrum' }],
          },
        },
        networksMetadata: {
          arbitrum: { EIPS: {} },
        },
      },
    });

    migrate(versionedData, new Set());

    expect(versionedData.data.NetworkController).toMatchObject({
      networksMetadata: { arbitrum: { EIPS: { '1559': true } } },
    });
  });

  it("goes through all RPC endpoints for chains we don't know support EIP-1559 and ensures their support is removed from NetworkController state", () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0x539': {
            chainId: '0x539',
            rpcEndpoints: [{ networkClientId: 'localhost' }],
          },
        },
        networksMetadata: {
          localhost: { EIPS: { '1559': true } },
        },
      },
    });
    const changedKeys = new Set<string>();

    migrate(versionedData, changedKeys);

    expect(versionedData.data.NetworkController).toMatchObject({
      networksMetadata: { localhost: { EIPS: {} } },
    });
    expect(changedKeys).toStrictEqual(new Set(['NetworkController']));
  });

  it('leaves metadata untouched which does not reference an RPC endpoint', () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0x539': {
            chainId: '0x539',
            rpcEndpoints: [{ networkClientId: 'localhost' }],
          },
        },
        networksMetadata: {
          localhost: { EIPS: {} },
          orphan: { EIPS: { '1559': true } },
        },
      },
    });

    migrate(versionedData, new Set());

    expect(versionedData.data.NetworkController).toMatchObject({
      networksMetadata: { orphan: { EIPS: { '1559': true } } },
    });
  });

  it('does not create metadata for an RPC endpoint that did not have any', () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0x1': {
            chainId: '0x1',
            rpcEndpoints: [{ networkClientId: 'mainnet' }],
          },
        },
        networksMetadata: {},
      },
    });
    const changedKeys = new Set<string>();

    migrate(versionedData, changedKeys);

    expect(versionedData.data.NetworkController).toMatchObject({
      networksMetadata: {},
    });
    expect(changedKeys.size).toBe(0);
  });

  it('skips malformed network configurations and RPC endpoints while migrating valid ones', () => {
    const versionedData = createVersionedData({
      NetworkController: {
        networkConfigurationsByChainId: {
          '0x2': 'not-a-network-configuration',
          '0x3': { chainId: '0x3', rpcEndpoints: 'not-an-array' },
          '0x1': {
            chainId: '0x1',
            rpcEndpoints: [
              null,
              { networkClientId: 42 },
              { networkClientId: 'mainnet' },
            ],
          },
        },
        networksMetadata: {
          mainnet: { EIPS: {} },
        },
      },
    });

    migrate(versionedData, new Set());

    expect(versionedData.data.NetworkController).toMatchObject({
      networksMetadata: { mainnet: { EIPS: { '1559': true } } },
    });
  });

  jestIt.each([
    [
      'NetworkController state already reflects EIP-1559 support for supported chains',
      true,
      { '1559': true },
    ],
    ['an unsupported chain has no EIP-1559 entry', false, { '6963': true }],
  ])(
    'does not change NetworkController state when %s',
    (_description, isSupportedChain, eips) => {
      const chainId = isSupportedChain ? '0x1' : '0x539';
      const versionedData = createVersionedData({
        NetworkController: {
          networkConfigurationsByChainId: {
            [chainId]: {
              chainId,
              rpcEndpoints: [{ networkClientId: 'client' }],
            },
          },
          networksMetadata: { client: { EIPS: eips } },
        },
      });
      const changedKeys = new Set<string>();

      migrate(versionedData, changedKeys);

      expect(changedKeys.size).toBe(0);
    },
  );

  jestIt.each([
    ['NetworkController is missing from state', {}],
    ['NetworkController is not an object', { NetworkController: 'invalid' }],
    [
      'networkConfigurationsByChainId is missing',
      { NetworkController: { networksMetadata: {} } },
    ],
    [
      'networksMetadata is missing',
      { NetworkController: { networkConfigurationsByChainId: {} } },
    ],
  ])('does nothing when %s', (_description, data) => {
    const versionedData = createVersionedData(cloneDeep(data));
    const changedKeys = new Set<string>();

    migrate(versionedData, changedKeys);

    expect(versionedData.data).toStrictEqual(data);
    expect(changedKeys.size).toBe(0);
  });
});

function createVersionedData(data: Record<string, unknown>) {
  return { meta: { version: version - 1 }, data };
}
