import { MoneyDeeplinkName } from '../../ducks/money-ftue';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../pages/money/constants/money-events';
import { toMoneyFtueAnalyticsProperties } from './money-ftue-origin';

describe('toMoneyFtueAnalyticsProperties', () => {
  it('maps an in-app surface with a component', () => {
    expect(
      toMoneyFtueAnalyticsProperties({
        kind: 'surface',
        screenName: MoneyScreenName.WalletHome,
        componentName: MoneyComponentName.BalanceCard,
      }),
    ).toStrictEqual({
      entryPoint: 'wallet_home',
      originatingComponentName: 'money_balance_card',
    });
  });

  it('maps the money tab surface', () => {
    expect(
      toMoneyFtueAnalyticsProperties({
        kind: 'surface',
        screenName: MoneyScreenName.MoneyTab,
        componentName: MoneyComponentName.HomeTab,
      }),
    ).toStrictEqual({
      entryPoint: 'money_tab',
      originatingComponentName: 'money_home_tab',
    });
  });

  it('maps an in-app surface without a component', () => {
    const properties = toMoneyFtueAnalyticsProperties({
      kind: 'surface',
      screenName: MoneyScreenName.MoneyHome,
    });

    expect(properties).toStrictEqual({ entryPoint: 'money_home' });
    expect(properties).not.toHaveProperty('originatingComponentName');
  });

  it('maps the deposit deeplink without a component', () => {
    const properties = toMoneyFtueAnalyticsProperties({
      kind: 'deeplink',
      deeplinkName: MoneyDeeplinkName.Deposit,
    });

    expect(properties).toStrictEqual({ entryPoint: 'money_deposit_deeplink' });
    expect(properties).not.toHaveProperty('originatingComponentName');
  });

  it('maps an unknown origin', () => {
    expect(toMoneyFtueAnalyticsProperties({ kind: 'unknown' })).toStrictEqual({
      entryPoint: 'unknown',
    });
  });

  it('omits the fields when there is no origin', () => {
    expect(toMoneyFtueAnalyticsProperties(null)).toStrictEqual({});
    expect(toMoneyFtueAnalyticsProperties(undefined)).toStrictEqual({});
  });
});
