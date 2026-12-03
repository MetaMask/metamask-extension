import { it as jestIt } from '@jest/globals';
import { cloneDeep } from 'lodash';
import { migrate, version } from './239';

const VERSION = version;
const PREVIOUS_VERSION = VERSION - 1;

type VersionedData = {
  meta: { version: number };
  data: Record<string, unknown>;
};

const removedControllerStateKeys = [
  'AccountTracker',
  'CurrencyController',
  'MultichainAssetsRatesController',
  'MultichainBalancesController',
  'TokenBalancesController',
  'TokenListController',
  'TokenRatesController',
];

describe(`migration #${VERSION}`, () => {
  it('bumps the version', () => {
    const oldStorage: VersionedData = {
      meta: { version: PREVIOUS_VERSION },
      data: {},
    };

    const versionedData = cloneDeep(oldStorage);
    migrate(versionedData, new Set<string>());

    expect(versionedData.meta.version).toBe(VERSION);
  });

  it('deletes state for removed legacy asset controllers', () => {
    const oldStorage: VersionedData = {
      meta: { version: PREVIOUS_VERSION },
      data: Object.fromEntries(
        removedControllerStateKeys.map((controllerName) => [
          controllerName,
          { legacy: true },
        ]),
      ),
    };
    oldStorage.data.OtherController = { retained: true };

    const versionedData = cloneDeep(oldStorage);
    const changedControllers = new Set<string>();
    migrate(versionedData, changedControllers);

    expect(versionedData.data).toStrictEqual({
      OtherController: { retained: true },
    });
    expect(changedControllers).toStrictEqual(
      new Set(removedControllerStateKeys),
    );
  });

  it('retains TokensController state for ASSETS-3346 metadata healing', () => {
    const oldStorage: VersionedData = {
      meta: { version: PREVIOUS_VERSION },
      data: {
        TokensController: {
          allTokens: { '0x1': {} },
        },
      },
    };

    const versionedData = cloneDeep(oldStorage);
    const changedControllers = new Set<string>();
    migrate(versionedData, changedControllers);

    expect(versionedData.data).toStrictEqual(oldStorage.data);
    expect(changedControllers.size).toBe(0);
  });

  it('does nothing when removed controller state is missing', () => {
    const oldStorage: VersionedData = {
      meta: { version: PREVIOUS_VERSION },
      data: {
        OtherController: { retained: true },
      },
    };

    const versionedData = cloneDeep(oldStorage);
    const changedControllers = new Set<string>();
    migrate(versionedData, changedControllers);

    expect(versionedData.data).toStrictEqual(oldStorage.data);
    expect(changedControllers.size).toBe(0);
  });

  describe('fiat currency carry-over', () => {
    const runMigration = (data: Record<string, unknown>) => {
      const versionedData: VersionedData = {
        meta: { version: PREVIOUS_VERSION },
        data: cloneDeep(data),
      };
      const changedControllers = new Set<string>();
      migrate(versionedData, changedControllers);
      return { data: versionedData.data, changedControllers };
    };

    it('copies the legacy currency when AssetsController.selectedCurrency is the default', () => {
      const { data, changedControllers } = runMigration({
        CurrencyController: { currentCurrency: 'eur' },
        AssetsController: { selectedCurrency: 'usd', customAssets: { a: [] } },
      });

      expect(data).toStrictEqual({
        AssetsController: { selectedCurrency: 'eur', customAssets: { a: [] } },
      });
      expect(changedControllers).toStrictEqual(
        new Set(['AssetsController', 'CurrencyController']),
      );
    });

    it('lowercases the legacy currency before copying it', () => {
      const { data } = runMigration({
        CurrencyController: { currentCurrency: 'EUR' },
        AssetsController: { selectedCurrency: 'usd' },
      });

      expect(data).toStrictEqual({
        AssetsController: { selectedCurrency: 'eur' },
      });
    });

    it('copies the legacy currency when AssetsController.selectedCurrency is missing', () => {
      const { data, changedControllers } = runMigration({
        CurrencyController: { currentCurrency: 'eur' },
        AssetsController: { customAssets: {} },
      });

      expect(data).toStrictEqual({
        AssetsController: { customAssets: {}, selectedCurrency: 'eur' },
      });
      expect(changedControllers.has('AssetsController')).toBe(true);
    });

    it('copies the legacy currency when AssetsController.selectedCurrency is not a string', () => {
      const { data } = runMigration({
        CurrencyController: { currentCurrency: 'gbp' },
        AssetsController: { selectedCurrency: 5 },
      });

      expect(data).toStrictEqual({
        AssetsController: { selectedCurrency: 'gbp' },
      });
    });

    it('creates AssetsController with migration 209 defaults when it is missing', () => {
      const { data, changedControllers } = runMigration({
        CurrencyController: { currentCurrency: 'eur' },
      });

      expect(data).toStrictEqual({
        AssetsController: {
          assetsInfo: {},
          assetsBalance: {},
          assetsPrice: {},
          customAssets: {},
          assetPreferences: {},
          selectedCurrency: 'eur',
        },
      });
      expect(changedControllers.has('AssetsController')).toBe(true);
    });

    it('replaces a malformed AssetsController with migration 209 defaults', () => {
      const { data } = runMigration({
        CurrencyController: { currentCurrency: 'eur' },
        AssetsController: 'invalid',
      });

      expect(data).toStrictEqual({
        AssetsController: {
          assetsInfo: {},
          assetsBalance: {},
          assetsPrice: {},
          customAssets: {},
          assetPreferences: {},
          selectedCurrency: 'eur',
        },
      });
    });

    it('does not create AssetsController when the legacy currency is the default', () => {
      const { data, changedControllers } = runMigration({
        CurrencyController: { currentCurrency: 'usd' },
      });

      expect(data).toStrictEqual({});
      expect(changedControllers).toStrictEqual(new Set(['CurrencyController']));
    });

    it('does not overwrite a non-default AssetsController.selectedCurrency', () => {
      const { data, changedControllers } = runMigration({
        CurrencyController: { currentCurrency: 'eur' },
        AssetsController: { selectedCurrency: 'gbp' },
      });

      expect(data).toStrictEqual({
        AssetsController: { selectedCurrency: 'gbp' },
      });
      expect(changedControllers).toStrictEqual(new Set(['CurrencyController']));
    });

    jestIt.each([
      ['missing', {}],
      ['undefined', { currentCurrency: undefined }],
      ['empty', { currentCurrency: '' }],
      ['blank', { currentCurrency: '   ' }],
      ['not a string', { currentCurrency: 42 }],
    ])(
      'leaves AssetsController unchanged when currentCurrency is %s',
      (_description, currencyController) => {
        const { data, changedControllers } = runMigration({
          CurrencyController: currencyController,
          AssetsController: { selectedCurrency: 'usd' },
        });

        expect(data).toStrictEqual({
          AssetsController: { selectedCurrency: 'usd' },
        });
        expect(changedControllers).toStrictEqual(
          new Set(['CurrencyController']),
        );
      },
    );

    it('deletes a malformed CurrencyController without throwing', () => {
      const { data, changedControllers } = runMigration({
        CurrencyController: 'invalid',
        AssetsController: { selectedCurrency: 'usd' },
      });

      expect(data).toStrictEqual({
        AssetsController: { selectedCurrency: 'usd' },
      });
      expect(changedControllers).toStrictEqual(new Set(['CurrencyController']));
    });
  });
});
