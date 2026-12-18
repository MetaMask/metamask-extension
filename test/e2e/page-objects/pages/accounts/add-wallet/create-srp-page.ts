import { Driver } from '../../../../webdriver/driver';

/**
 * Create a new wallet: generate the SRP and back it up right away, or remind later.
 *
 * Screen: `#/create-srp`, reached from `ChooseWalletTypePage.clickCreateNewWallet`.
 * Owns: the generating state, the review step (reveal, continue, remind me
 * later) and the confirm step wrapper.
 * Boundaries: the create screen only. The quiz and its success modal belong
 * to `ConfirmRecoveryPhrasePage`, and the home toast belongs to `HomePage`.
 * Related: `ChooseWalletTypePage`, `ConfirmRecoveryPhrasePage`, `HomePage`,
 * `SecurityAndPasswordSettings`, `flows/multi-srp.flow.ts`.
 *
 * @see ui/pages/multi-srp/create-srp/create-srp.tsx
 */
class CreateSrpPage {
  private readonly confirmStep = '[data-testid="create-srp-confirm"]';

  private readonly continueButton = '[data-testid="recovery-phrase-continue"]';

  private readonly driver: Driver;

  private readonly remindLaterButton =
    '[data-testid="create-srp-remind-later"]';

  private readonly revealSecretRecoveryPhraseButton =
    '[data-testid="recovery-phrase-reveal"]';

  private readonly reviewStep = '[data-testid="create-srp-review"]';

  constructor(driver: Driver) {
    this.driver = driver;
  }

  /**
   * Checks that the quiz step of the create flow is rendered.
   */
  async checkConfirmStepIsLoaded(): Promise<void> {
    console.log('Check create SRP confirm step is loaded');
    await this.driver.waitForSelector(this.confirmStep);
  }

  /**
   * Waits for the new SRP to be generated and the review step to render.
   */
  async checkPageIsLoaded(): Promise<void> {
    try {
      await this.driver.waitForSelector(this.reviewStep);
    } catch (e) {
      console.log('Timeout while waiting for create SRP page to be loaded', e);
      throw e;
    }
    console.log('Create SRP page is loaded');
  }

  /**
   * Skips the immediate backup. The wallet stays marked as not backed up.
   */
  async clickRemindLater(): Promise<void> {
    console.log('Click remind me later on create SRP page');
    await this.driver.clickElement(this.remindLaterButton);
  }

  /**
   * Reveals the generated SRP and continues to the confirm quiz.
   */
  async revealAndContinue(): Promise<void> {
    console.log('Reveal new SRP and continue to confirm step');
    await this.driver.clickElementAndWaitToDisappear(
      this.revealSecretRecoveryPhraseButton,
    );
    await this.driver.clickElementAndWaitToDisappear(this.continueButton);
  }
}

export default CreateSrpPage;
