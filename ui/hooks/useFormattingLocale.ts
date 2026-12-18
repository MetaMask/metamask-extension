import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { validatedVersionGatedFeatureFlag } from '../../shared/lib/remote-feature-flag-utils';
import {
  getRemoteFeatureFlags,
  type RemoteFeatureFlagsState,
} from '../../shared/lib/selectors/remote-feature-flags';
import { getIntlLocale } from '../ducks/locale/locale';
import { resolveFormattingLocale } from '../helpers/utils/locale';
import { useEventListener } from './useEventListener';

function getIsExtensionRegionFormattingEnabled(state: RemoteFeatureFlagsState) {
  return validatedVersionGatedFeatureFlag(
    getRemoteFeatureFlags(state).extensionRegionFormatting,
  );
}

// App language combined with the browser's region, e.g. "en-DE".
// With the extensionRegionFormatting flag off, the app locale alone.
export function useFormattingLocale() {
  const appLanguage = useSelector(getIntlLocale);
  const isRegionFormattingEnabled = useSelector(
    getIsExtensionRegionFormattingEnabled,
  );
  const [deviceLocale, setDeviceLocale] = useState(() => navigator.language);
  useEventListener('languagechange', () => setDeviceLocale(navigator.language));

  return useMemo(
    () =>
      isRegionFormattingEnabled
        ? resolveFormattingLocale({ appLanguage, deviceLocale })
        : appLanguage,
    [appLanguage, deviceLocale, isRegionFormattingEnabled],
  );
}
