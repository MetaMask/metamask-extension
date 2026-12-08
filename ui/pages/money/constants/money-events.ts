import { SUPPORT_LINK } from '../../../helpers/constants/common';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../../helpers/money/money-event-names';
import { MONEY_LANDING_URL, MUSD_PRICE_URL } from './urls';

export { MoneyComponentName, MoneyScreenName };

export enum MoneyBottomSheetName {
  TransferMoneySheet = 'money_transfer_money_sheet',
  MoreSheet = 'money_more_sheet',
}

export enum MoneyButtonIntent {
  AddMoney = 'add_money',
  GoToMoneyHome = 'go_to_money_home',
  TransferMoney = 'transfer_money',
  LearnMore = 'learn_more',
  OpenMoreMenu = 'open_more_menu',
  ViewAll = 'view_all',
  Filter = 'filter',
  Dismiss = 'dismiss',
}

export enum MoneyButtonType {
  Text = 'text',
  Icon = 'icon',
}

export enum MoneyTooltipName {
  MoneyBalance = 'money_balance',
  MonthlyEarnings = 'monthly_earnings',
  LifetimeEarnings = 'lifetime_earnings',
  EarnOnYourCrypto = 'earn_on_your_crypto',
  Apy = 'apy',
}

export enum MoneyTooltipType {
  Info = 'info',
}

export enum MoneyOnboardingStepAction {
  DepositInitiated = 'deposit_initiated',
}

export enum MoneySurfaceType {
  Screen = 'screen',
  BottomSheet = 'bottom_sheet',
  Component = 'component',
}

export enum MoneyRedirectTargetType {
  Screen = 'screen',
  BottomSheet = 'bottom_sheet',
  ExternalBrowser = 'external_browser',
}

export const MONEY_URLS = {
  MONEY_LANDING: MONEY_LANDING_URL,
  MUSD_PRICE: MUSD_PRICE_URL,
  METAMASK_SUPPORT: SUPPORT_LINK ?? 'https://support.metamask.com',
} as const;

export type MoneyUrl = (typeof MONEY_URLS)[keyof typeof MONEY_URLS];

export type MoneyRedirectTarget =
  | MoneyScreenName
  | MoneyBottomSheetName
  | MoneyUrl;

const SCREEN_TARGETS = new Set<string>(Object.values(MoneyScreenName));
const BOTTOM_SHEET_TARGETS = new Set<string>(
  Object.values(MoneyBottomSheetName),
);

export const resolveMoneyRedirectTargetType = (
  target: MoneyRedirectTarget,
): MoneyRedirectTargetType => {
  if (SCREEN_TARGETS.has(target)) {
    return MoneyRedirectTargetType.Screen;
  }
  if (BOTTOM_SHEET_TARGETS.has(target)) {
    return MoneyRedirectTargetType.BottomSheet;
  }
  return MoneyRedirectTargetType.ExternalBrowser;
};
