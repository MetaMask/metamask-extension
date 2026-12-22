// Combines the app language with the browser's region for number/date formatting.
export function resolveFormattingLocale({
  appLanguage,
  deviceLocale,
}: {
  appLanguage: string;
  deviceLocale: string;
}) {
  try {
    const appLocale = new Intl.Locale(
      Intl.getCanonicalLocales(appLanguage.replaceAll('_', '-'))[0],
    );

    let region: string | undefined;
    try {
      region = new Intl.Locale(deviceLocale).region;
    } catch {
      // Invalid device locale, use the app language alone
    }

    if (!region) {
      return appLocale.toString();
    }

    // Apply the device region; minimize keeps only non-default subtags
    return new Intl.Locale(appLocale.maximize(), { region })
      .minimize()
      .toString();
  } catch {
    return 'en';
  }
}
