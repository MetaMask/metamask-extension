import { createSelector } from 'reselect';
import { getBasicFunctionalityToken } from '../../shared/lib/basic-functionality-token';
import { getUseExternalServices } from './selectors';

/**
 * UI counterpart of the background token reader. It feeds the value of
 * `getUseExternalServices` to the shared producer, so the UI cannot decide
 * "on" differently from the background.
 */
export const getBasicFunctionalityTokenSelector = createSelector(
  [getUseExternalServices],
  (useExternalServices: boolean | undefined) =>
    getBasicFunctionalityToken({ useExternalServices }),
);
