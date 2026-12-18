import { withFixtures } from '../../helpers';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { login } from '../../page-objects/flows/login.flow';
import { navigateToSecurityAndPassword } from '../../page-objects/flows/settings.flow';
import {
  backUpWalletFromSecurityBanner,
  backUpWalletFromSrpList,
  createNewWalletAndBackUpNow,
  createNewWalletAndRemindLater,
} from '../../page-objects/flows/multi-srp.flow';
import ManageWalletRecoverySettings from '../../page-objects/pages/settings/security-and-password/manage-wallet-recovery-settings';
import SecurityAndPasswordSettings from '../../page-objects/pages/settings/security-and-password/security-and-password-settings';

describe('Create a new wallet', function () {
  it('backs up the new SRP immediately and shows no backup banner or indicator', async function () {
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver);
        await createNewWalletAndBackUpNow(driver);

        await navigateToSecurityAndPassword(driver);
        const securityPage = new SecurityAndPasswordSettings(driver);
        await securityPage.checkBackupBannerIsNotDisplayed();

        await securityPage.openManageWalletRecovery();
        const manageWalletRecoverySettings = new ManageWalletRecoverySettings(
          driver,
        );
        await manageWalletRecoverySettings.checkPageIsLoaded();
        await manageWalletRecoverySettings.checkSrpNotBackedUpIndicatorIsNotDisplayed();
      },
    );
  });

  it('marks the wallet as not backed up after remind me later and clears it after backing up from the SRP list', async function () {
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver);
        await createNewWalletAndRemindLater(driver);

        await navigateToSecurityAndPassword(driver);
        const securityPage = new SecurityAndPasswordSettings(driver);
        await securityPage.checkBackupBannerIsDisplayed("isn't backed up");

        await securityPage.openManageWalletRecovery();
        const manageWalletRecoverySettings = new ManageWalletRecoverySettings(
          driver,
        );
        await manageWalletRecoverySettings.checkPageIsLoaded();
        await manageWalletRecoverySettings.checkSrpNotBackedUpIndicatorIsDisplayed(
          2,
        );

        await backUpWalletFromSrpList(driver, 2);
        await manageWalletRecoverySettings.checkPageIsLoaded();
        await manageWalletRecoverySettings.checkSrpNotBackedUpIndicatorIsNotDisplayed();
      },
    );
  });

  it('clears the backup banner after backing up from Back up now', async function () {
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver);
        await createNewWalletAndRemindLater(driver);

        await navigateToSecurityAndPassword(driver);
        const securityPage = new SecurityAndPasswordSettings(driver);
        await securityPage.checkBackupBannerIsDisplayed("isn't backed up");

        await backUpWalletFromSecurityBanner(driver);
        await securityPage.checkPageIsLoaded();
        await securityPage.checkBackupBannerIsNotDisplayed();
      },
    );
  });

  it('shows one backup banner counting every wallet that is not backed up', async function () {
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver);
        await createNewWalletAndRemindLater(driver);
        await createNewWalletAndRemindLater(driver);

        await navigateToSecurityAndPassword(driver);
        await new SecurityAndPasswordSettings(
          driver,
        ).checkBackupBannerIsDisplayed("2 wallets aren't backed up");
      },
    );
  });
});
