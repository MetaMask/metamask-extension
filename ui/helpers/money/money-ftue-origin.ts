/* eslint-disable @typescript-eslint/naming-convention -- Segment properties use snake_case to match mobile */
import type { MoneyFtueOrigin } from '../../ducks/money-ftue/money-ftue';

export type MoneyFtueSegmentProperties = {
  entry_point?: string;
  originating_component_name?: string;
};

/**
 * Maps a Money FTUE origin to the Segment field names the Money events use.
 *
 * @param origin - The origin recorded when the splash opened, if any.
 */
export const toMoneyFtueSegmentProperties = (
  origin: MoneyFtueOrigin | null | undefined,
): MoneyFtueSegmentProperties => {
  if (!origin) {
    return {};
  }

  switch (origin.kind) {
    case 'surface':
      return {
        entry_point: origin.screenName,
        ...(origin.componentName
          ? { originating_component_name: origin.componentName }
          : {}),
      };
    case 'deeplink':
      return { entry_point: origin.deeplinkName };
    case 'unknown':
      return { entry_point: 'unknown' };
    default: {
      const exhaustiveCheck: never = origin;
      return exhaustiveCheck;
    }
  }
};
