import { hasProperty, isObject } from '@metamask/type-utils';
import type { Migrate } from './types';

export const version = 239;

const DEFAULT_SELECTED_CURRENCY = 'usd';

const removedControllerStateKeys = [
  'AccountTracker',
  'CurrencyController',
  'MultichainAssetsRatesController',
  'MultichainBalancesController',
  'TokenBalancesController',
  'TokenListController',
  'TokenRatesController',
] as const;

/**
 * Returns the fiat currency saved in the legacy `CurrencyController`, lowercased
 * to match the format `AssetsController.selectedCurrency` uses, or `undefined`
 * when it is missing or malformed.
 *
 * @param state - The persisted state root.
 * @returns The legacy fiat currency code, if any.
 */
function getLegacyCurrentCurrency(state: unknown): string | undefined {
  if (
    !isObject(state) ||
    !hasProperty(state, 'CurrencyController') ||
    !isObject(state.CurrencyController)
  ) {
    return undefined;
  }

  const { currentCurrency } = state.CurrencyController;
  if (typeof currentCurrency !== 'string' || currentCurrency.trim() === '') {
    return undefined;
  }

  return currentCurrency.trim().toLowerCase();
}

/**
 * Copies the legacy `CurrencyController.currentCurrency` into
 * `AssetsController.selectedCurrency` so the user's fiat preference survives
 * the removal of `CurrencyController`.
 *
 * `AssetsController.selectedCurrency` wins when it already holds a
 * non-default currency. The legacy value is only used when the new value is
 * missing, malformed, or still the default `'usd'` (migration 209 seeded it
 * with that default and never copied the legacy preference).
 *
 * @param state - The persisted state root.
 * @returns Whether `AssetsController` state was changed.
 */
function carryOverSelectedCurrency(state: Record<string, unknown>): boolean {
  const legacyCurrency = getLegacyCurrentCurrency(state);
  if (legacyCurrency === undefined) {
    return false;
  }

  if (!isObject(state.AssetsController)) {
    if (legacyCurrency === DEFAULT_SELECTED_CURRENCY) {
      return false;
    }
    // Same shape migration 209 seeds for a missing AssetsController.
    state.AssetsController = {
      assetsInfo: {},
      assetsBalance: {},
      assetsPrice: {},
      customAssets: {},
      assetPreferences: {},
      selectedCurrency: legacyCurrency,
    };
    return true;
  }

  const assetsController = state.AssetsController;
  const { selectedCurrency } = assetsController;

  if (
    typeof selectedCurrency === 'string' &&
    selectedCurrency.trim() !== '' &&
    selectedCurrency.trim().toLowerCase() !== DEFAULT_SELECTED_CURRENCY
  ) {
    return false;
  }

  if (selectedCurrency === legacyCurrency) {
    return false;
  }

  assetsController.selectedCurrency = legacyCurrency;
  return true;
}

/**
 * Deletes persisted state for legacy asset controllers that are no longer
 * initialized.
 *
 * Before `CurrencyController` is deleted, its saved `currentCurrency` is
 * carried over to `AssetsController.selectedCurrency` (see
 * `carryOverSelectedCurrency`), because the UI now reads the fiat currency only
 * from `AssetsController`.
 *
 * `MultichainAssetsController` stays because `@metamask/snaps-controllers`
 * still calls `MultichainAssetsController:getState`. `TokensController` is
 * intentionally retained because the temporary ASSETS-3346 metadata-healing
 * path still reads its persisted state.
 *
 * @param versionedData - The versioned data object to migrate.
 * @param changedControllers - A set used to record controllers that were modified.
 */
export const migrate = ((versionedData, changedControllers) => {
  versionedData.meta.version = version;

  const state = versionedData.data;

  if (carryOverSelectedCurrency(state)) {
    changedControllers.add('AssetsController');
  }

  for (const controllerName of removedControllerStateKeys) {
    if (hasProperty(state, controllerName)) {
      delete state[controllerName];
      changedControllers.add(controllerName);
    }
  }
}) satisfies Migrate;

export default migrate;
