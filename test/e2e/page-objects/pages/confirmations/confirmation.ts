import { Key } from 'selenium-webdriver';
import { Driver } from '../../../webdriver/driver';
import { ClickWaitUntil, FooterButton, RawLocator } from '../../common';

/**
 * Shared base for redesigned confirmation screens: footer actions, multi-page
 * nav, header account details entry, inline alerts, and common info-row checks.
 *
 * Screen: `#/confirmation` / `#/confirmation/:id` (not a feature hash route of
 * its own; confirmation type is driven by pending approval state).
 * Owns: confirm/cancel footer, previous/next/reject-all nav, scroll-to-bottom,
 * section collapse, security-provider banner, opening account-details from the
 * header, and generic address/name display assertions.
 * Boundaries: type-specific info panels belong to subclasses
 * (`TransactionConfirmation`, `PersonalSignConfirmation`, etc.). Overlay
 * modals opened from here belong to `AlertModal`, `AccountDetailsModal`,
 * `GasFeeModal`, or `GasFeeTokenModal`.
 * Related: subclasses for typed confirmations; modal page objects for overlays.
 *
 * @see ui/pages/confirmations/confirm/confirm.tsx
 * @see ui/pages/confirmations/components/confirm/footer/footer.tsx
 * @see ui/pages/confirmations/components/confirm/nav/nav.tsx
 */
class Confirmation {
  private accountAddressDetails: RawLocator = {
    tag: 'p',
    text: 'Account address',
  };

  private addressDisplaySelector =
    '[data-testid="recipient-address"] [data-testid="confirm-info-row-display-name"]';

  private confirmationHeadingTitle: RawLocator = {
    text: 'Confirmation Dialog',
  };

  protected driver: Driver;

  private footerCancelButton = '[data-testid="confirm-footer-cancel-button"]';

  private footerConfirmButton = '[data-testid="confirm-footer-button"]';

  private formComboFieldInputSelector = '.form-combo-field input';

  private formComboFieldOptionPrimarySelector =
    '.form-combo-field__option-primary';

  private formComboFieldOptionSecondarySelector =
    '.form-combo-field__option-secondary';

  private formComboFieldSelector = '.form-combo-field';

  private headerAccountDetailsButton =
    '[data-testid="header-info__account-details-button"]';

  private inlineAlertButton = '[data-testid="inline-alert"]';

  private nameSelector = '.name';

  private navigationTitle = '[data-testid="confirm-page-nav-position"]';

  private nextPageButton = '[data-testid="confirm-nav__next-confirmation"]';

  private parentSelector = {
    testId: 'parent-selector-confirmation-page',
  };

  private previousPageButton =
    '[data-testid="confirm-nav__previous-confirmation"]';

  private rejectAllButton = '[data-testid="confirm-nav__reject-all"]';

  private saveButtonSelector = { text: 'Save', tag: 'button' };

  private scrollToBottomButton = '.confirm-scroll-to-bottom__button';

  private sectionCollapseButton = '[data-testid="sectionCollapseButton"]';

  constructor(driver: Driver) {
    this.driver = driver;
  }

  async checkAddressIsDisplayed(address: string): Promise<void> {
    await this.driver.findElement({
      css: '[data-testid="confirm-info-row-display-name"]',
      text: address,
    });
  }

  async checkNameIsDisplayed(
    expectedValue: string,
    isSaved: boolean,
  ): Promise<void> {
    const containerClass = isSaved ? 'name__saved' : 'name__missing';
    const valueClass = isSaved ? 'name__name' : 'name__value';

    await this.driver.findElement({
      css: `.${containerClass} .${valueClass}`,
      text: expectedValue,
    });
  }

  async checkNavigationIsNotPresent(): Promise<void> {
    await this.driver.assertElementNotPresent(this.navigationTitle, {
      waitAtLeastGuard: 1000,
    });
  }

  async checkPageIsLoaded(): Promise<void> {
    try {
      await this.driver.waitForMultipleSelectors([
        this.parentSelector,
        this.footerCancelButton,
        this.footerConfirmButton,
      ]);
    } catch (e) {
      console.log(
        'Timeout while waiting for confirmation page to be loaded',
        e,
      );
      throw e;
    }
    console.log('Confirmation page is loaded');
  }

  async checkPageNumbers(
    currentPage: number,
    totalPages: number,
  ): Promise<void> {
    try {
      await this.driver.waitForSelector({
        css: this.navigationTitle,
        text: `${currentPage} of ${totalPages}`,
      });
    } catch (e) {
      console.log('Timeout while waiting for navigation page numbers', e);
      throw e;
    }
  }

  async checkProposedNames(
    value: string,
    options: [string, string][],
  ): Promise<void> {
    await this.clickName(value);
    await this.driver.clickElement(this.formComboFieldSelector);

    for (const option of options) {
      await this.driver.findElement({
        css: this.formComboFieldOptionPrimarySelector,
        text: option[0],
      });

      await this.driver.findElement({
        css: this.formComboFieldOptionSecondarySelector,
        text: option[1],
      });
    }
  }

  async clickCollapseSectionButton() {
    await this.driver.clickElement(this.sectionCollapseButton);
  }

  /**
   * Click the confirmation footer confirm or cancel button.
   *
   * @param options - Footer click options
   * @param options.button - Which footer button to click
   * @param options.waitUntil - Optional wait after click. Omitted uses a plain click.
   * @param options.waitForStablyEnabled - Wait until the button stays enabled
   * before clicking. The confirmation can briefly disable it while it updates
   * the transaction after loading, for example when a max send subtracts the
   * gas fee, and a click in that window is ignored.
   */
  async clickFooterButton({
    button,
    waitUntil,
    waitForStablyEnabled = false,
  }: {
    button: FooterButton;
    waitUntil?: ClickWaitUntil;
    waitForStablyEnabled?: boolean;
  }): Promise<void> {
    const locator =
      button === 'confirm' ? this.footerConfirmButton : this.footerCancelButton;
    if (waitForStablyEnabled) {
      await this.driver.waitUntil(
        async () =>
          await this.driver.isElementPresentAndVisible(
            `${locator}:not([disabled])`,
            1000,
          ),
        { timeout: 10000, interval: 500, stableFor: 2000 },
      );
    }
    await this.clickFooterButtonAndWait(locator, waitUntil);
  }

  private async clickFooterButtonAndWait(
    locator: RawLocator,
    waitUntil?: ClickWaitUntil,
  ): Promise<void> {
    switch (waitUntil) {
      case 'windowClose':
        await this.driver.clickElementAndWaitForWindowToClose(locator);
        return;
      case 'disappear':
        await this.driver.clickElementAndWaitToDisappear(locator);
        return;
      default:
        await this.driver.clickElement(locator);
    }
  }

  async clickHeaderAccountDetailsButton() {
    const accountDetailsButton = await this.driver.findElement(
      this.headerAccountDetailsButton,
    );
    await accountDetailsButton.sendKeys(Key.RETURN);
    await this.driver.waitForSelector(this.accountAddressDetails);
  }

  async clickInlineAlert() {
    await this.driver.waitForElementToStopMoving(this.inlineAlertButton);
    await this.driver.clickElement(this.inlineAlertButton);
  }

  async clickName(value: string): Promise<void> {
    console.log(`Clicking on name: ${value}`);
    await this.driver.clickElement({
      css: this.nameSelector,
      text: value,
    });
  }

  async clickNextPage(): Promise<void> {
    await this.driver.clickElement(this.nextPageButton);
  }

  async clickPreviousPage(): Promise<void> {
    await this.driver.clickElement(this.previousPageButton);
  }

  async clickRejectAll(): Promise<void> {
    await this.driver.clickElementAndWaitForWindowToClose(this.rejectAllButton);
  }

  async clickRejectAllButtonWithoutWaiting(): Promise<void> {
    console.log(
      'Clicking reject all button without waiting for window to close',
    );
    await this.driver.clickElement(this.rejectAllButton);
  }

  async clickScrollToBottomButton() {
    await this.driver.clickElementSafe(this.scrollToBottomButton);
  }

  async saveName({
    value,
    name,
    proposedName,
  }: {
    value?: string;
    name?: string;
    proposedName?: string;
  }): Promise<void> {
    if (value) {
      await this.driver.clickElement({
        text: value,
      });
    } else {
      await this.driver.clickElement(this.addressDisplaySelector);
    }
    console.log(`Saving name: ${name}, proposedName: ${proposedName}`);
    await this.driver.clickElement(this.formComboFieldSelector);
    if (proposedName) {
      await this.driver.clickElement({
        css: this.formComboFieldOptionPrimarySelector,
        text: proposedName,
      });
    }

    if (name) {
      await this.driver.fill(this.formComboFieldInputSelector, name);
      // Pressing enter before saving is needed for firefox to get the dropdown to go away.
      await this.driver.press(
        this.formComboFieldInputSelector,
        this.driver.Key.ENTER,
      );
    }

    await this.driver.clickElement(this.saveButtonSelector);
  }

  async verifyConfirmationHeadingTitle(): Promise<void> {
    console.log('Verify confirmation heading title is Confirmation Dialog');
    await this.driver.waitForSelector(this.confirmationHeadingTitle);
  }

  async verifyRejectAllButtonNotPresent(): Promise<void> {
    await this.driver.assertElementNotPresent(this.rejectAllButton, {
      timeout: 5000,
    });
  }
}
export default Confirmation;
