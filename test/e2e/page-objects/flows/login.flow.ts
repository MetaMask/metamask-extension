import LoginPage from '../pages/onboarding/login-page';
import HomePage from '../pages/home/homepage';
import HeaderNavbar from '../pages/home/header-navbar';
import { WALLET_PASSWORD } from '../../constants';
import { getCleanAppState } from '../../helpers';
import { Anvil } from '../../seeder/anvil';
import { Driver } from '../../webdriver/driver';
import { reloadExtension } from '../../tests/state-persistence/helpers';
import { waitUntilAccountTreeSyncIdle } from './add-account.flow';
import { switchToNetworkFromNetworkSelect } from './network.flow';

const LOCK_TO_LOGIN_PAGE_TIMEOUT = 30000;

/**
 * Reloads the extension, unlocks with the wallet password, and waits for home readiness.
 * Does not use {@link login} (which navigates and runs balance checks).
 *
 * @param driver - WebDriver instance.
 */
export const reloadAndUnlock = async (driver: Driver): Promise<void> => {
  await reloadExtension(driver);
  const loginPage = new LoginPage(driver);
  await loginPage.checkPageIsLoaded();
  await loginPage.loginToHomepage(WALLET_PASSWORD);
  const homePage = new HomePage(driver);
  await homePage.ensurePageIsReady();
};

/**
 * Waits until AuthenticationController reports the user is signed in.
 *
 * @param driver - The webdriver instance.
 */
const waitForSignIn = async (driver: Driver): Promise<void> => {
  console.log('Waiting for authentication sign-in to complete');
  await driver.waitUntil(
    async () => {
      const uiState = await getCleanAppState(driver);
      return uiState?.metamask?.isSignedIn === true;
    },
    { interval: 500, timeout: driver.timeout },
  );
};

/**
 * Unlocks the wallet and lands the user on the homepage.
 * By default, validates the displayed balance. Use {@link localNode} or {@link expectedBalance}
 * for specific checks, or set {@link validateBalance} to false to skip validation entirely.
 *
 * @param driver - The webdriver instance.
 * @param options - Optional configuration for the login flow.
 * @param options.expectedBalance - An expected balance string to verify on the homepage.
 * @param options.localNode - A local node instance whose balance should be verified.
 * @param options.password - The password used to unlock the wallet.
 * @param options.validateBalance - Whether to verify the balance is displayed. Defaults to true.
 * @param options.ignorePasskeyUnlock - Whether to ignore the passkey unlock and use password instead. Defaults to false.
 * @param options.waitForSignIn - Whether to wait for the profile sign-in that follows unlock. Needed before triggering events that must include the profile ID. Defaults to false.
 */
export const login = async (
  driver: Driver,
  options?: {
    expectedBalance?: string;
    localNode?: Anvil;
    password?: string;
    validateBalance?: boolean;
    ignorePasskeyUnlock?: boolean;
    waitForSignIn?: boolean;
  },
) => {
  console.log('Navigate to unlock page and try to login with password');
  await driver.navigate();
  const loginPage = new LoginPage(driver);
  if (options?.ignorePasskeyUnlock === true) {
    await loginPage.checkPasskeyUnlockPageIsLoaded();
    await loginPage.clickUsePassword();
  }
  await loginPage.checkPageIsLoaded();
  await loginPage.loginToHomepage(options?.password);

  const homePage = new HomePage(driver);
  await homePage.checkPageIsLoaded();
  if (options?.localNode) {
    await homePage.checkLocalNodeBalanceIsDisplayed(options.localNode);
  } else if (options?.expectedBalance !== undefined) {
    await homePage.checkExpectedBalanceIsDisplayed(options.expectedBalance);
  } else if (options?.validateBalance !== false) {
    // defaults to 25 ETH
    await homePage.checkExpectedBalanceIsDisplayed();
  }

  if (options?.waitForSignIn) {
    await waitForSignIn(driver);
  }
};

/**
 * Logs in without validating the balance, waits for the account tree to finish
 * syncing, scopes the asset list to the given network and returns the home
 * page. Non-EVM networks stay disabled until the account group has synced, so
 * the sync wait must come before the switch. Use it for specs that start from
 * a funded wallet on a single network.
 *
 * @param driver - The webdriver instance.
 * @param network - The display name of the network to switch to, or its CAIP
 * chain id, e.g. `eip155:1`.
 * @returns The home page, ready for interaction.
 */
export const loginAndSwitchToNetwork = async (
  driver: Driver,
  network: string,
): Promise<HomePage> => {
  await login(driver, { validateBalance: false });
  await waitUntilAccountTreeSyncIdle(driver);
  await switchToNetworkFromNetworkSelect(driver, network);

  const homePage = new HomePage(driver);
  await homePage.checkPageIsLoaded();
  return homePage;
};

/**
 * Locks MetaMask and waits for the login (unlock) page to be loaded.
 * Use this flow when you need to lock the wallet and then interact with the login screen.
 *
 * @param driver - The webdriver instance.
 */
export const lockAndWaitForLoginPage = async (
  driver: Driver,
): Promise<void> => {
  console.log('Lock MetaMask and wait for login page');
  const headerNavbar = new HeaderNavbar(driver);
  await headerNavbar.lockMetaMask();
  const loginPage = new LoginPage(driver);
  await loginPage.checkPageIsLoaded(LOCK_TO_LOGIN_PAGE_TIMEOUT);
};

/**
 * Locks MetaMask and waits for the passkey unlock page to be loaded.
 * Use this flow when you need to lock the wallet and then interact with the passkey unlock screen.
 *
 * @param driver - The webdriver instance.
 */
export const lockAndWaitForPasskeyUnlockPage = async (
  driver: Driver,
): Promise<void> => {
  console.log('Lock MetaMask and wait for passkey unlock page');
  const headerNavbar = new HeaderNavbar(driver);
  await headerNavbar.lockMetaMask();
  const loginPage = new LoginPage(driver);
  await loginPage.checkPasskeyUnlockPageIsLoaded();
};
