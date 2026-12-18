import { Driver } from '../../webdriver/driver';
import { WALLET_PASSWORD } from '../../constants';
import AccountListPage from '../pages/accounts/list-page';
import TokensTab from '../pages/home/tokens-tab';
import HomePage from '../pages/home/homepage';
import RevealSrpPage from '../pages/reveal-srp-page';
import ChooseWalletTypePage from '../pages/accounts/add-wallet/choose-wallet-type-page';
import CreateSrpPage from '../pages/accounts/add-wallet/create-srp-page';
import ConfirmRecoveryPhrasePage from '../pages/onboarding/confirm-recovery-phrase-page';
import RevealRecoveryPhrasePage from '../pages/onboarding/reveal-recovery-phrase-page';
import SecureWalletPage from '../pages/onboarding/secure-wallet-page';
import ManageWalletRecoverySettings from '../pages/settings/security-and-password/manage-wallet-recovery-settings';
import SecurityAndPasswordSettings from '../pages/settings/security-and-password/security-and-password-settings';
import { importWalletWithSrp, openAddWalletMenu } from './add-wallet.flow';
import { navigateToSecurityAndPassword, openRevealSrp } from './settings.flow';
import { openAccountMenu } from './account-menu.flow';

export const SECOND_TEST_E2E_SRP =
  'bench top weekend buyer spoon side resist become detect gauge eye feed';

/**
 * Imports an additional secret recovery phrase from the account list after unlock.
 *
 * @param driver - The webdriver instance.
 * @param options - Optional overrides.
 * @param options.srpWords - Space-separated recovery phrase words. Defaults to {@link SECOND_TEST_E2E_SRP}.
 * @param options.expectedBalance - Expected balance for Account 1 to verify after import. Defaults to '0'.
 */
export async function importAdditionalSecretRecoveryPhrase(
  driver: Driver,
  {
    srpWords = SECOND_TEST_E2E_SRP,
    expectedBalance = '0',
  }: { srpWords?: string; expectedBalance?: string } = {},
): Promise<void> {
  const homePage = new HomePage(driver);
  await homePage.checkPageIsLoaded();
  await openAccountMenu(driver);
  const accountListPage = new AccountListPage(driver);
  await accountListPage.checkPageIsLoaded();
  await importWalletWithSrp(driver, srpWords);
  await homePage.checkNewSrpAddedToastIsDisplayed();
  await homePage.dismissSrpAddedToast();
  await homePage.checkPageIsLoaded();
  const tokensTab = new TokensTab(driver);
  await tokensTab.checkExpectedTokenBalanceIsDisplayed(expectedBalance, 'ETH');
}

export async function verifySrp(
  driver: Driver,
  srp: string,
  srpIndex: number,
): Promise<void> {
  await navigateToSecurityAndPassword(driver);
  await openRevealSrp(driver, srpIndex);

  const revealSrpPage = new RevealSrpPage(driver);
  await revealSrpPage.completeRevealSrpQuiz();
  await revealSrpPage.fillPasswordToRevealSrp(WALLET_PASSWORD);
  await revealSrpPage.checkSrpTextIsDisplayed(srp);
}

/**
 * Verifies that an account belongs to a given Secret Recovery Phrase by
 * navigating to the SRP list in Security & Privacy settings.
 *
 * @param driver - The webdriver instance.
 * @param options - Options for the verification.
 * @param options.accountName - The name of the account expected under the SRP.
 * @param options.srpIndex - The 1-based index of the Secret Recovery Phrase.
 */
export async function verifyAccountBelongsToSrp(
  driver: Driver,
  { accountName, srpIndex }: { accountName: string; srpIndex: number },
): Promise<void> {
  await navigateToSecurityAndPassword(driver);
  await new SecurityAndPasswordSettings(driver).openManageWalletRecovery();

  const manageWalletRecoverySettings = new ManageWalletRecoverySettings(driver);
  await manageWalletRecoverySettings.checkPageIsLoaded();
  await manageWalletRecoverySettings.checkAccountBelongsToSrp({
    accountName,
    srpIndex,
  });
}

/**
 * Opens the create-wallet screen from the Add wallet menu after unlock.
 * Expects the home page to be loaded. Ends on the review step of the new SRP.
 *
 * @param driver - The webdriver instance.
 */
export async function openCreateNewWalletScreen(driver: Driver): Promise<void> {
  const homePage = new HomePage(driver);
  await homePage.checkPageIsLoaded();
  await openAccountMenu(driver);
  const accountListPage = new AccountListPage(driver);
  await accountListPage.checkPageIsLoaded();
  await openAddWalletMenu(driver);
  await new ChooseWalletTypePage(driver).clickCreateNewWallet();
  await new CreateSrpPage(driver).checkPageIsLoaded();
}

/**
 * Creates a new wallet and completes its SRP backup right away.
 * Ends on the home page with the wallet-created toast displayed.
 *
 * @param driver - The webdriver instance.
 */
export async function createNewWalletAndBackUpNow(
  driver: Driver,
): Promise<void> {
  await openCreateNewWalletScreen(driver);
  const createSrpPage = new CreateSrpPage(driver);
  await createSrpPage.revealAndContinue();
  await createSrpPage.checkConfirmStepIsLoaded();
  await new ConfirmRecoveryPhrasePage(driver).answerQuizAndConfirm();

  const homePage = new HomePage(driver);
  await homePage.checkPageIsLoaded();
  await homePage.checkWalletCreatedToastIsDisplayed();
}

/**
 * Creates a new wallet and chooses "Remind me later" on the create screen.
 * Ends on the home page with the wallet-created toast displayed. The wallet
 * stays marked as not backed up.
 *
 * @param driver - The webdriver instance.
 */
export async function createNewWalletAndRemindLater(
  driver: Driver,
): Promise<void> {
  await openCreateNewWalletScreen(driver);
  await new CreateSrpPage(driver).clickRemindLater();

  const homePage = new HomePage(driver);
  await homePage.checkPageIsLoaded();
  await homePage.checkWalletCreatedToastIsDisplayed();
}

/**
 * Completes the deferred SRP backup that starts from a "not backed up" entry
 * point: password gate, reveal and continue, then the confirm quiz. The
 * caller must already be on the entry point (the backup banner or the SRP list).
 *
 * @param driver - The webdriver instance.
 * @param password - The wallet password for the password gate. Defaults to {@link WALLET_PASSWORD}.
 */
async function completeDeferredSrpBackup(
  driver: Driver,
  password: string = WALLET_PASSWORD,
): Promise<void> {
  const revealRecoveryPhrasePage = new RevealRecoveryPhrasePage(driver);
  await revealRecoveryPhrasePage.checkPageIsLoaded();
  await revealRecoveryPhrasePage.enterPasswordAndContinue(password);
  await new SecureWalletPage(driver).revealAndContinueFromSettings();

  const confirmRecoveryPhrasePage = new ConfirmRecoveryPhrasePage(driver);
  await confirmRecoveryPhrasePage.checkPageIsLoaded();
  await confirmRecoveryPhrasePage.answerQuizAndConfirm();
}

/**
 * Backs up an unbacked wallet from the "Back up now" action of the Security
 * and password backup banner. Expects Security and password settings to be
 * open. Ends back on that page once the quiz is confirmed.
 *
 * @param driver - The webdriver instance.
 * @param password - The wallet password for the password gate. Defaults to {@link WALLET_PASSWORD}.
 */
export async function backUpWalletFromSecurityBanner(
  driver: Driver,
  password: string = WALLET_PASSWORD,
): Promise<void> {
  await new SecurityAndPasswordSettings(driver).clickBackUpNowOnBanner();
  await completeDeferredSrpBackup(driver, password);
}

/**
 * Backs up an unbacked wallet by selecting its SRP in the Manage wallet
 * recovery list. Expects that list to be open. Ends back on that list once
 * the quiz is confirmed.
 *
 * @param driver - The webdriver instance.
 * @param srpIndex - The 1-based index of the Secret Recovery Phrase to back up.
 * @param password - The wallet password for the password gate. Defaults to {@link WALLET_PASSWORD}.
 */
export async function backUpWalletFromSrpList(
  driver: Driver,
  srpIndex: number,
  password: string = WALLET_PASSWORD,
): Promise<void> {
  await new ManageWalletRecoverySettings(driver).selectSrp(srpIndex);
  await completeDeferredSrpBackup(driver, password);
}
