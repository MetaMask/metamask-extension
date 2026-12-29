import { Messenger } from '@metamask/messenger';
import { getRootMessenger } from '../../lib/messenger';
import {
  getMoneyAccountLifecycleControllerInitMessenger,
  getMoneyAccountLifecycleControllerMessenger,
  getMoneyAccountPlusPayerMigratorMessenger,
} from './money-account-lifecycle-controller-messenger';

const MONEY_ACCOUNT_PLUS_PAYER_MIGRATOR_ACTIONS = [
  'ChompApiService:getDerivedIdentityByAddress',
  'SubscriptionController:getPricing',
  'SubscriptionController:getState',
  'SubscriptionController:getSubscriptions',
  'SubscriptionController:replacePaymentMethod',
  'SubscriptionDelegationService:prepareDelegation',
];

describe('getMoneyAccountLifecycleControllerMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();

    expect(
      getMoneyAccountLifecycleControllerMessenger(messenger),
    ).toBeInstanceOf(Messenger);
  });

  it('delegates the actions and events the lifecycle controller needs', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getMoneyAccountLifecycleControllerMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: [
          'ChompApiService:getDerivedIdentities',
          'ChompApiService:getDerivedIdentityByAddress',
          'ChompApiService:startFundsTransfer',
          'KeyringController:getState',
          'MoneyAccountController:createMoneyAccount',
          'MoneyAccountController:getMoneyAccount',
          'MoneyAccountController:setDefaultMoneyAccount',
          'MoneyAccountUpgradeController:registerMigrationIntents',
          'MoneyAccountUpgradeController:upgradeAccount',
          'MoneyAccountUpgradeController:upgradeSuccessorAccount',
          'RemoteFeatureFlagController:getState',
        ],
        events: [
          'KeyringController:stateChange',
          'MoneyAccountController:stateChange',
          'RemoteFeatureFlagController:stateChange',
        ],
      }),
    );
  });
});

describe('getMoneyAccountLifecycleControllerInitMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();

    expect(
      getMoneyAccountLifecycleControllerInitMessenger(messenger),
    ).toBeInstanceOf(Messenger);
  });

  it('delegates the actions and events the client gates and binding migrators need', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getMoneyAccountLifecycleControllerInitMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: [
          ...MONEY_ACCOUNT_PLUS_PAYER_MIGRATOR_ACTIONS,
          'OnboardingController:getState',
          'PreferencesController:getState',
        ],
        events: [
          'OnboardingController:stateChange',
          'PreferencesController:stateChange',
        ],
      }),
    );
  });
});

describe('getMoneyAccountPlusPayerMigratorMessenger', () => {
  it('returns a restricted messenger', () => {
    const initMessenger =
      getMoneyAccountLifecycleControllerInitMessenger(
        getRootMessenger<never, never>(),
      );

    expect(
      getMoneyAccountPlusPayerMigratorMessenger(initMessenger),
    ).toBeInstanceOf(Messenger);
  });

  it('delegates the actions the Money Account Plus payer migrator needs', () => {
    const initMessenger =
      getMoneyAccountLifecycleControllerInitMessenger(
        getRootMessenger<never, never>(),
      );
    const delegateSpy = jest.spyOn(initMessenger, 'delegate');

    getMoneyAccountPlusPayerMigratorMessenger(initMessenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: MONEY_ACCOUNT_PLUS_PAYER_MIGRATOR_ACTIONS,
      }),
    );
  });
});
