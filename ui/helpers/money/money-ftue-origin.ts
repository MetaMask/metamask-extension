import type {
  MoneyDeeplinkName,
  MoneyFtueOrigin,
} from '../../ducks/money-ftue/money-ftue';
import type { MoneyComponentName, MoneyScreenName } from './money-event-names';

export type MoneyFtueAnalyticsProperties = {
  entryPoint?: MoneyScreenName | MoneyDeeplinkName | 'unknown';
  originatingComponentName?: MoneyComponentName;
};

/**
 * Maps a Money FTUE origin to the Money analytics base properties.
 *
 * @param origin - The origin recorded when the splash opened, if any.
 */
export const toMoneyFtueAnalyticsProperties = (
  origin: MoneyFtueOrigin | null | undefined,
): MoneyFtueAnalyticsProperties => {
  if (!origin) {
    return {};
  }

  switch (origin.kind) {
    case 'surface':
      return {
        entryPoint: origin.screenName,
        ...(origin.componentName
          ? { originatingComponentName: origin.componentName }
          : {}),
      };
    case 'deeplink':
      return { entryPoint: origin.deeplinkName };
    case 'unknown':
      return { entryPoint: 'unknown' };
    default: {
      const exhaustiveCheck: never = origin;
      return exhaustiveCheck;
    }
  }
};
