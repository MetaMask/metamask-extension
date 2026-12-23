import {
  getBasicFunctionalityToken,
  type BasicFunctionalityToken,
} from '../../../shared/lib/basic-functionality-token';

/**
 * Takes a getter, not a snapshot: the setting changes while the extension runs.
 */
export function createBasicFunctionalityTokenReader(
  getPreferencesState: () => { useExternalServices?: boolean },
): () => BasicFunctionalityToken | undefined {
  return () => getBasicFunctionalityToken(getPreferencesState());
}
