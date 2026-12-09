import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { getIntlLocale } from '../ducks/locale/locale';
import { resolveFormattingLocale } from '../helpers/utils/locale';
import { useEventListener } from './useEventListener';

// App language combined with the browser's region, e.g. "en-DE".
export function useFormattingLocale() {
  const appLanguage = useSelector(getIntlLocale);
  const [deviceLocale, setDeviceLocale] = useState(() => navigator.language);
  useEventListener('languagechange', () => setDeviceLocale(navigator.language));

  return useMemo(
    () => resolveFormattingLocale({ appLanguage, deviceLocale }),
    [appLanguage, deviceLocale],
  );
}
