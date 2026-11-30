/* eslint-disable @typescript-eslint/naming-convention -- Segment properties use snake_case to match mobile */
import { MoneyDeeplinkName } from '../../ducks/money-ftue';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../pages/money/constants/money-events';
import { toMoneyFtueSegmentProperties } from './money-ftue-origin';

describe('toMoneyFtueSegmentProperties', () => {
  it('maps an in-app surface with a component', () => {
    expect(
      toMoneyFtueSegmentProperties({
        kind: 'surface',
        screenName: MoneyScreenName.WalletHome,
        componentName: MoneyComponentName.BalanceCard,
      }),
    ).toStrictEqual({
      entry_point: MoneyScreenName.WalletHome,
      originating_component_name: MoneyComponentName.BalanceCard,
    });
  });

  it('maps an in-app surface without a component', () => {
    const properties = toMoneyFtueSegmentProperties({
      kind: 'surface',
      screenName: MoneyScreenName.MoneyHome,
    });

    expect(properties).toStrictEqual({
      entry_point: MoneyScreenName.MoneyHome,
    });
    expect(properties).not.toHaveProperty('originating_component_name');
  });

  it('maps the deposit deeplink without a component', () => {
    const properties = toMoneyFtueSegmentProperties({
      kind: 'deeplink',
      deeplinkName: MoneyDeeplinkName.Deposit,
    });

    expect(properties).toStrictEqual({
      entry_point: MoneyDeeplinkName.Deposit,
    });
    expect(properties).not.toHaveProperty('originating_component_name');
  });

  it('maps an unknown origin', () => {
    expect(toMoneyFtueSegmentProperties({ kind: 'unknown' })).toStrictEqual({
      entry_point: 'unknown',
    });
  });

  it('omits the fields when there is no origin', () => {
    expect(toMoneyFtueSegmentProperties(null)).toStrictEqual({});
    expect(toMoneyFtueSegmentProperties(undefined)).toStrictEqual({});
  });
});
