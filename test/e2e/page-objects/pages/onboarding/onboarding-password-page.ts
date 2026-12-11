import { strict as assert } from 'assert';
import { Driver } from '../../../webdriver/driver';
import { WALLET_PASSWORD } from '../../../constants';

/**
 * Create-password step shared by create-wallet and import-SRP onboarding.
 *
 * Screen: `#/onboarding/create-password`
 * Owns: new/confirm password inputs, terms checkbox, submit, and mismatch
 * validation messaging.
 * Boundaries: password creation only. Does not continue into passkey, SRP
 * backup, or metrics.
 * Related: preceded by `StartOnboardingPage` (create) or `OnboardingSrpPage`
 * (import); next is usually `SetupPasskeyPage` (Chrome) then
 * `SecureWalletPage` (create) or `OnboardingMetricsPage` (import);
 * `flows/onboarding.flow.ts`.
 *
 * @see ui/pages/onboarding-flow/create-password/create-password.tsx
 */
class OnboardingPasswordPage {
  private readonly confirmPasswordInput =
    '[data-testid="create-password-confirm-input"]';

  private readonly createPasswordButton =
    '[data-testid="create-password-submit"]';

  private readonly createPasswordMessage = {
    text: 'MetaMask password',
    tag: 'h2',
  };

  private driver: Driver;

  private readonly incorrectPasswordWarningMessage = {
    text: "Passwords don't match",
    testId: 'confirm-password-error',
  };

  private readonly newPasswordInput =
    '[data-testid="create-password-new-input"]';

  private readonly page = '[data-testid="parent-selector-onboarding-password"]';

  private readonly passwordTerms = '[data-testid="create-password-terms"]';

  // The `data-testid` sits on the checkbox wrapper; the native input carries
  // the same id (`create-password-terms`).
  private readonly passwordTermsInput = 'input#create-password-terms';

  constructor(driver: Driver) {
    this.driver = driver;
  }

  async checkConfirmPasswordButtonIsDisabled(): Promise<void> {
    console.log('Check the confirm password button is disabled');
    const confirmPasswordButton = await this.driver.findElement(
      this.createPasswordButton,
    );
    assert.equal(await confirmPasswordButton.isEnabled(), false);
  }

  async checkIncorrectPasswordWarningMessageIsDisplayed(): Promise<void> {
    console.log('Check the incorrect password warning message is displayed');
    await this.driver.waitForSelector(this.incorrectPasswordWarningMessage);
  }

  async checkPageIsLoaded(): Promise<void> {
    try {
      await this.driver.waitForMultipleSelectors([
        this.page,
        this.createPasswordMessage,
        this.newPasswordInput,
        this.confirmPasswordInput,
      ]);
    } catch (e) {
      console.log(
        'Timeout while waiting for create password page to be loaded',
        e,
      );
      throw e;
    }
    console.log('Onboarding password page is loaded');
  }

  /**
   * Create a password for wallet
   *
   * @param password - The new password to create. Defaults to WALLET_PASSWORD.
   * @param options - The options object.
   * @param [options.dataCollectionForMarketing] - Target state of the
   * marketing-terms checkbox. When omitted the checkbox is toggled (legacy
   * behavior).
   */
  async createWalletPassword(
    password: string = WALLET_PASSWORD,
    { dataCollectionForMarketing }: CreateWalletPasswordOptions = {},
  ): Promise<void> {
    console.log('Create password for wallet');
    await this.fillWalletPassword(password, password, {
      dataCollectionForMarketing,
    });
    await this.driver.clickElementAndWaitToDisappear(
      this.createPasswordButton,
      15000,
    );
  }

  /**
   * Ensures the marketing-terms checkbox ends in the target state without
   * re-toggling it.
   *
   * The checkbox auto-checks for social-login users in the US (see the
   * country effect in `CreatePasswordForm`), so an unconditional click would
   * uncheck it; only click when the current state differs from the target.
   * The `data-testid` sits on the checkbox wrapper, so the state is read
   * from (and the click goes to) the native input inside it.
   *
   * @param targetState - The target state of the terms checkbox.
   */
  async ensurePasswordTermsState(
    targetState: 'checked' | 'unchecked',
  ): Promise<void> {
    const termsInput = await this.driver.findElement(this.passwordTermsInput);
    const isChecked = await termsInput.isSelected();
    if (isChecked === (targetState === 'checked')) {
      console.log(`Password terms checkbox is already ${targetState}`);
      return;
    }
    console.log(`Toggling password terms checkbox to ${targetState}`);
    await this.driver.clickElement(this.passwordTermsInput);
  }

  /**
   * Fill the wallet password fields
   *
   * @param newPassword - The new password to fill.
   * @param confirmPassword - The confirm password to fill.
   * @param options - The options object.
   * @param [options.dataCollectionForMarketing] - Target state of the
   * marketing-terms checkbox. When omitted the checkbox is toggled (legacy
   * behavior).
   */
  async fillWalletPassword(
    newPassword: string,
    confirmPassword: string,
    { dataCollectionForMarketing }: CreateWalletPasswordOptions = {},
  ): Promise<void> {
    console.log('Fill the wallet password fields');
    await this.driver.fill(this.newPasswordInput, newPassword);
    await this.driver.fill(this.confirmPasswordInput, confirmPassword);
    if (dataCollectionForMarketing === undefined) {
      await this.driver.clickElement(this.passwordTerms);
    } else {
      await this.ensurePasswordTermsState(dataCollectionForMarketing);
    }
  }

  async isPageLoaded(): Promise<boolean> {
    return await this.driver.isElementPresentAndVisible(this.page, 200);
  }
}

/**
 * Options for {@link OnboardingPasswordPage.createWalletPassword} and
 * {@link OnboardingPasswordPage.fillWalletPassword}.
 */
type CreateWalletPasswordOptions = {
  /**
   * Target state of the marketing-terms checkbox, which doubles as the
   * marketing consent decision for social-login wallets (the metrics page is
   * skipped for social flows on Chrome).
   */
  dataCollectionForMarketing?: 'checked' | 'unchecked';
};

export default OnboardingPasswordPage;
