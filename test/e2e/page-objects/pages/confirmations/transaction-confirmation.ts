import { strict as assert } from 'assert';
import { By, Key } from 'selenium-webdriver';
import { tEn } from '../../../../lib/i18n-helpers';
import { Driver } from '../../../webdriver/driver';
import { RawLocator } from '../../common';
import Confirmation from './confirmation';

/**
 * Redesigned transaction confirmation: gas, simulations, advanced details,
 * and send-style headings on top of shared `Confirmation` chrome.
 *
 * Screen: `#/confirmation` / `#/confirmation/:id` for transaction approvals
 * (dapp- or wallet-initiated; not a dedicated `#/confirm-transaction` page
 * object path).
 * Owns: advanced-details toggle and data/hex sections, gas fee display and
 * edit entry points, custom nonce, simulation/enforced-simulation rows,
 * alerts banner, sender/recipient, and wallet-initiated back.
 * Boundaries: inherits footer/nav from `Confirmation`. Selecting a gas option
 * or advanced gas form is `GasFeeModal`; picking a fee token is
 * `GasFeeTokenModal`; alert copy after inline-alert click is `AlertModal`.
 * Related: `TokenTransferTransactionConfirmation`,
 * `ERC20ApproveTransactionConfirmation`,
 * `SetApprovalForAllTransactionConfirmation`, `Eip7702AndSendCalls`.
 *
 * @see ui/pages/confirmations/confirm/confirm.tsx
 * @see ui/pages/confirmations/components/confirm/info/base-transaction-info/base-transaction-info.tsx
 * @see ui/pages/confirmations/components/confirm/info/shared/edit-gas-icon/edit-gas-icon-button.tsx
 */
class TransactionConfirmation extends Confirmation {
  private readonly advancedDetailsButton: RawLocator = `[data-testid="header-advanced-details-button"]`;

  private readonly advancedDetailsDataFunction: RawLocator =
    '[data-testid="advanced-details-data-function"]';

  private readonly advancedDetailsDataParam: RawLocator =
    '[data-testid="advanced-details-data-param-0"]';

  private readonly advancedDetailsHexData: RawLocator =
    '[data-testid="advanced-details-transaction-hex"]';

  private readonly advancedDetailsSection: RawLocator =
    '[data-testid="advanced-details-data-section"]';

  private readonly advancedGasFeeEdit: RawLocator =
    '[data-testid="advanced-gas-fee-edit"]';

  private readonly advancedGasSet: RawLocator = {
    testId: 'gas-fee-details-speed',
  };

  private readonly alertBanner: RawLocator =
    '[data-testid="confirm-banner-alert"]';

  private readonly customNonceButton: RawLocator =
    '[data-testid="edit-nonce-icon"]';

  private readonly customNonceInput: RawLocator =
    '[data-testid="custom-nonce-input"]';

  private readonly dappInitiatedHeadingTitle: RawLocator = {
    text: tEn('confirmTitleSending'),
  };

  private readonly dappNumberConnected = (dappNumber: string) =>
    By.xpath(`//p[normalize-space(.)='${dappNumber}']`);

  private readonly editGasFeeIcon: RawLocator =
    '[data-testid="edit-gas-fee-icon"]';

  private readonly editGasFeeItemCustom: RawLocator =
    '[data-testid="edit-gas-fee-item-custom"]';

  private readonly enforcedSimulationsRow: RawLocator =
    '[data-testid="enforced-simulations-row"]';

  private readonly enforcedSimulationsToggle: RawLocator =
    '[data-testid="enforced-simulations-toggle"]';

  private readonly enforcedSimulationsToggleUnchecked: RawLocator =
    '[data-testid="enforced-simulations-toggle-input"]:not(:checked)';

  private readonly estimatedSimulationDetails = (type: string): RawLocator => {
    if (type === '') {
      return this.simulationDetailsLayout;
    }

    return {
      css: this.simulationDetailsLayout.toString(),
      text: type,
    };
  };

  private readonly fiatFeeField = '[data-testid="native-currency"]';

  private readonly gasFeeCloseToastMessage: RawLocator =
    '.toast-container button[aria-label="Close"]';

  private readonly gasFeeEstimate = (amount: string): RawLocator => ({
    text: amount,
  });

  private readonly gasFeeFiatText: RawLocator =
    '[data-testid="native-currency"]';

  private readonly gasFeeField = '[data-testid="first-gas-field"]';

  private readonly gasFeeText: RawLocator = '[data-testid="first-gas-field"]';

  private readonly gasFeeTokenArrow: RawLocator =
    '[data-testid="selected-gas-fee-token-arrow"]';

  private readonly gasFeeTokenFeeText: RawLocator =
    '[data-testid="gas-fee-token-fee"]';

  private readonly gasFeeTokenPill: RawLocator =
    '[data-testid="selected-gas-fee-token"]';

  private readonly gasInputs: RawLocator = 'input[type="number"]';

  private readonly gasLimitInput: RawLocator =
    '[data-testid="gas-limit-input"]';

  private readonly headerAccountName: RawLocator =
    '[data-testid="header-account-name"]';

  private readonly inlineAlert: RawLocator = {
    testId: 'inline-alert',
  };

  private readonly nativeAmountHeadingSelector =
    '[data-testid="confirm-send-amount"]';

  private readonly networkFeeInlineAlert: RawLocator =
    '[data-testid="edit-gas-fees-row"] [data-testid="inline-alert"]';

  private readonly networkName: RawLocator =
    '[data-testid="confirmation__details-network-name"]';

  private readonly outgoingIncomingSimulationDetails = (
    isOutgoing: boolean,
    index: number,
  ): RawLocator => {
    const listTestId = isOutgoing
      ? 'simulation-rows-outgoing'
      : 'simulation-rows-incoming';
    const id = index + 1;
    const css = `[data-testid="${listTestId}"] [data-testid="simulation-details-balance-change-row"]:nth-child(${id})`;
    console.log(`Locator for outgoing/incoming simulation details: ${css}`);

    return css;
  };

  private readonly paidByMetaMaskNotice: RawLocator =
    '[data-testid="paid-by-meta-mask"]';

  private readonly recipientAddressDisplay = (address: string): RawLocator => ({
    css: '[data-testid="recipient-address"]',
    text: address,
  });

  private readonly reviewAlertButton: RawLocator = {
    tag: 'button',
    text: 'Review alert',
  };

  private readonly saveButton: RawLocator = { tag: 'button', text: 'Save' };

  private readonly sendAmountFiat = (amount: string): RawLocator => ({
    text: amount,
    css: '.text-alternative',
  });

  private readonly senderAccount: RawLocator = '[data-testid="sender-address"]';

  private readonly shieldFooterCoverageIndicator = (status: string) => ({
    css: '[data-alert-key="shieldFooterCoverageIndicator"]',
    text: status,
  });

  private readonly simulationDetailsLayout: RawLocator =
    '[data-testid="simulation-details-layout"]';

  private readonly siteSuggestedGasFee = (estimatedTime: string) => ({
    testId: 'gas-timing-time',
    text: estimatedTime,
  });

  private readonly tokenGasFeeDropdown =
    '[data-testid="selected-gas-fee-token-arrow"]';

  private readonly tokenGasFeeSymbol =
    '[data-testid="gas-fee-token-list-item-symbol"]';

  private readonly walletInitiatedBackButton =
    '[data-testid="wallet-initiated-header-back-button"]';

  private readonly walletInitiatedHeadingTitle: RawLocator = {
    text: tEn('confirmTitleSending'),
  };

  constructor(driver: Driver) {
    super(driver);
    this.driver = driver;
  }

  /**
   * Checks if the alert message is displayed on the transaction confirmation page.
   *
   * @param message - The message to check.
   */
  async checkAlertMessageIsDisplayed(message: string) {
    console.log(
      `Checking alert message ${message} is displayed on transaction confirmation page.`,
    );
    await this.driver.waitForSelector({
      css: this.alertBanner,
      text: message,
    });
  }

  async checkDappInitiatedHeadingTitle() {
    await this.driver.waitForSelector(this.dappInitiatedHeadingTitle);
  }

  async checkEnforcedSimulationsRowIsDisplayed(): Promise<void> {
    console.log(`Waiting for enforced simulations toggle to finish loading.`);
    await this.driver.waitForSelector(this.enforcedSimulationsRow);
    await this.driver.waitForSelector(this.enforcedSimulationsToggle);
  }

  async checkEnforcedSimulationsRowIsNotDisplayed(): Promise<void> {
    console.log(`Checking enforced simulations row is not displayed.`);
    await this.driver.assertElementNotPresent(this.enforcedSimulationsRow);
  }

  async checkEnforcedSimulationsToggleUnchecked(): Promise<void> {
    console.log(`Checking enforced simulations toggle is unchecked.`);
    await this.driver.waitForSelector(this.enforcedSimulationsToggleUnchecked);
  }

  async checkEstimatedSimulationDetails(type: string) {
    console.log(
      `Checking estimated simulation details ${type} is displayed on transaction confirmation page.`,
    );
    await this.driver.waitForSelector(this.estimatedSimulationDetails(type));
  }

  async checkEstimatedSimulationDetailsNotDisplayed(waitAtLeastGuard: number) {
    console.log(
      `Checking estimated simulation details not displayed on transaction confirmation page.`,
    );
    await this.driver.assertElementNotPresent(
      this.estimatedSimulationDetails(''),
      { waitAtLeastGuard },
    );
  }

  async checkGasFee(amountToken: string) {
    console.log(
      `Checking gas fee ${amountToken} is displayed on transaction confirmation page.`,
    );
    await this.driver.findElement({
      css: this.gasFeeText,
      text: amountToken,
    });
  }

  async checkGasFeeEstimate(amount: string): Promise<void> {
    console.log(`Checking gas fee estimate ${amount} is displayed`);
    await this.driver.waitForSelector(this.gasFeeEstimate(amount));
  }

  async checkGasFeeFiat(amountFiat: string, timeout = 20_000): Promise<void> {
    console.log(`Checking gas fee fiat ${amountFiat} is displayed`);
    await this.driver.waitForSelector(
      { css: this.gasFeeFiatText, text: amountFiat },
      { timeout },
    );
  }

  async checkGasFeeLabel(label: string): Promise<void> {
    console.log(`Checking gas fee label is ${label}`);
    await this.driver.waitForSelector({ text: label });
  }

  async checkGasFeeSymbol(symbol: string) {
    await this.driver.waitForSelector({
      css: this.gasFeeTokenPill,
      text: symbol,
    });
  }

  async checkGasFeeTokenFee(amountFiat: string) {
    await this.driver.findElement({
      css: this.gasFeeTokenFeeText,
      text: amountFiat,
    });
  }

  async checkHeaderAccountNameIsDisplayed(account: string): Promise<void> {
    console.log(
      `Checking header account name ${account} on transaction confirmation page.`,
    );
    await this.driver.waitForSelector({
      css: this.headerAccountName,
      text: account,
    });
  }

  async checkInlineAlertIsDisplayed(): Promise<void> {
    console.log('Checking if inline alert is displayed');
    await this.driver.waitForSelector(this.inlineAlert);
  }

  async checkNetworkFeeAlertIsDisplayed(): Promise<void> {
    console.log('Checking if the network fee row shows an inline alert');
    await this.driver.waitForSelector(this.networkFeeInlineAlert);
  }

  async checkNetworkFeeAlertIsNotDisplayed(): Promise<void> {
    console.log('Checking that the network fee row shows no inline alert');
    await this.driver.assertElementNotPresent(this.networkFeeInlineAlert, {
      waitAtLeastGuard: 1000,
    });
  }

  async checkNetworkIsDisplayed(network: string): Promise<void> {
    console.log(
      `Checking network ${network} is displayed on transaction confirmation page.`,
    );
    await this.driver.waitForSelector({
      css: this.networkName,
      text: network,
    });
  }

  async checkNetworkIsNotDisplayed(network: string): Promise<void> {
    console.log(
      `Checking network ${network} is not displayed on transaction confirmation page.`,
    );
    await this.driver.assertElementNotPresent(
      { css: this.networkName, text: network },
      {
        waitAtLeastGuard: 3000,
      },
    );
  }

  async checkNoAlertMessageIsDisplayed() {
    console.log(
      `Checking no alert message is displayed on transaction confirmation page.`,
    );
    await this.driver.assertElementNotPresent(this.alertBanner, {
      waitAtLeastGuard: 1000,
    });
  }

  async checkNoInLineAlertIsDisplayed() {
    console.log(
      `Checking no in line alert is displayed on transaction confirmation page.`,
    );
    await this.driver.assertElementNotPresent(this.inlineAlert, {
      waitAtLeastGuard: 1000,
    });
  }

  /**
   * Check the number of dapps connected
   *
   * @param numberOfDapps - The number of dapps connected
   */
  async checkNumberOfDappsConnected(numberOfDapps: string) {
    await this.driver.waitForSelector(this.dappNumberConnected(numberOfDapps));
  }

  async checkPaidByMetaMask() {
    await this.driver.findElement({
      css: this.paidByMetaMaskNotice,
      text: tEn('paidByMetaMask'),
    });
  }

  async checkRecipientAddressDisplayed(address: string): Promise<void> {
    console.log(
      `Checking recipient address ${address} is displayed on confirmation screen`,
    );
    await this.driver.waitForSelector(
      this.recipientAddressDisplay(address.substring(0, 6)),
    );
  }

  async checkSendAmount(amount: string) {
    console.log(
      `Checking send amount ${amount} on transaction confirmation page.`,
    );
    await this.driver.waitForSelector({
      testId: 'confirm-send-amount',
      text: amount,
    });
  }

  async checkSendAmountConversion(amountFiat: string) {
    console.log(
      `Checking send amount conversion ${amountFiat} on transaction confirmation page.`,
    );
    await this.driver.waitForSelector(this.sendAmountFiat(amountFiat));
  }

  /**
   * Checks that the sender account is displayed on the transaction confirmation page.
   *
   * @param account - The sender account to check.
   */
  async checkSenderAccountIsDisplayed(account: string): Promise<void> {
    console.log(
      `Checking sender account ${account} on transaction confirmation page.`,
    );
    await this.driver.waitForSelector({
      css: this.senderAccount,
      text: account,
    });
  }

  async checkShieldCoverage(
    status: 'covered' | 'not_covered' | 'malicious',
  ): Promise<void> {
    const statusText =
      status === 'covered' ? tEn('shieldCovered') : tEn('shieldNotCovered');
    console.log(`Checking if shield coverage indicator shows "${statusText}"`);
    await this.driver.waitForSelector(
      this.shieldFooterCoverageIndicator(statusText),
    );
  }

  async checkSiteSuggestedGas(time: string) {
    console.log(
      `Check Site suggested time ${time} on transaction confirmation page.`,
    );
    await this.driver.waitForSelector(this.siteSuggestedGasFee(time));
  }

  async checkWalletInitiatedHeadingTitle() {
    await this.driver.waitForSelector(this.walletInitiatedHeadingTitle);
  }

  async clickAdvancedDetailsButton() {
    // Instead of clicking the button, we use sendKeys to avoid flakiness when a tooltip appears overlaying the button
    const advancedDetailsButton = await this.driver.findElement(
      this.advancedDetailsButton,
    );
    await advancedDetailsButton.sendKeys(Key.ENTER);
  }

  async clickBackButton(): Promise<void> {
    console.log('Clicking wallet-initiated back button');
    await this.driver.clickElementAndWaitToDisappear(
      this.walletInitiatedBackButton,
    );
  }

  async clickCustomNonceButton() {
    await this.driver.clickElement(this.customNonceButton);
  }

  async clickEnforcedSimulationsToggle(): Promise<void> {
    console.log(`Clicking the enforced simulations toggle.`);
    await this.driver.clickElement(this.enforcedSimulationsToggle);
  }

  async clickGasFeeTokenPill() {
    await this.driver.clickElement(this.gasFeeTokenArrow);
  }

  async clickSaveButton() {
    await this.driver.clickElement(this.saveButton);
  }

  async closeGasFeeToastMessage() {
    // the toast message automatically disappears after some seconds, so we need to use clickElementSafe to prevent race conditions
    await this.driver.clickElementSafe(this.gasFeeCloseToastMessage, 10000);
  }

  /**
   * Edits the gas fee by setting custom gas limit and price values
   *
   * @param gasLimit - The gas limit value to set
   * @param gasPrice - The gas price value to set
   */
  async editGasFeeLegacy(gasLimit: string, gasPrice: string): Promise<void> {
    console.log('Editing gas fee values');

    await this.driver.clickElement(this.editGasFeeIcon);

    const inputs = await this.driver.findElements(this.gasInputs);
    const [gasLimitInput, gasPriceInput] = inputs;

    await gasLimitInput.clear();
    await gasLimitInput.sendKeys(gasLimit);
    await gasPriceInput.clear();
    await gasPriceInput.sendKeys(gasPrice);

    await this.driver.clickElement(this.saveButton);

    console.log('Gas fee values updated successfully');
  }

  /**
   * Sets a custom gas limit in the London (EIP-1559) advanced gas settings.
   *
   * @param gasLimit - Gas limit to set (as a string)
   */
  async editGasLimitLondon(gasLimit: string): Promise<void> {
    await this.driver.clickElement(this.editGasFeeIcon);
    await this.driver.clickElement(this.editGasFeeItemCustom);
    await this.driver.clickElement(this.advancedGasFeeEdit);
    await this.driver.fill(this.gasLimitInput, gasLimit);
    await this.driver.clickElement(this.saveButton);
    await this.driver.waitForSelector(this.advancedGasSet);
    console.log('Gas fee values updated successfully');
  }

  async expectBalanceChange({
    isOutgoing,
    index,
    displayAmount,
    assetName,
  }: {
    isOutgoing: boolean;
    index: number;
    displayAmount: string;
    assetName: string;
  }) {
    console.log(
      `Checking balance change ${isOutgoing} ${index} with text ${displayAmount} ${assetName} is displayed on transaction confirmation page.`,
    );
    const css = this.outgoingIncomingSimulationDetails(isOutgoing, index);

    console.log(
      `Checking balance change ${css.toString()} with text ${displayAmount} is displayed on transaction confirmation page.`,
    );
    await this.driver.findElement({
      css,
      text: displayAmount,
    });

    console.log(
      `Checking balance change ${css.toString()} with text ${assetName}  is displayed on transaction confirmation page.`,
    );
    await this.driver.findElement({
      css,
      text: assetName,
    });
  }

  async fillCustomNonce(nonce: string) {
    await this.driver.fill(this.customNonceInput, nonce);
  }

  /**
   * Reads the native amount shown on the confirmation heading.
   *
   * Prefers the heading tooltip title, which is the full-precision value when
   * the heading itself is rounded. Waits until that value stops changing so a
   * max-send gas refresh is included.
   *
   * @param symbol - Native symbol that must appear in the heading, such as ETH.
   * @returns The displayed amount, either the tooltip title or the heading text.
   */
  async getDisplayedNativeAmount(symbol: string): Promise<string> {
    console.log(`Reading displayed native amount for ${symbol}`);
    let stableValue = '';
    let stableReads = 0;
    await this.driver.waitUntil(
      async () => {
        const current = await this.readDisplayedNativeAmount(symbol);
        if (!current) {
          stableValue = '';
          stableReads = 0;
          return false;
        }
        if (current === stableValue) {
          stableReads += 1;
        } else {
          stableValue = current;
          stableReads = 1;
        }
        return stableReads >= 3;
      },
      { interval: 400, timeout: 20000 },
    );
    console.log(`Displayed native amount is ${stableValue}`);
    return stableValue;
  }

  /**
   * Gets the network name displayed on the transaction confirmation page.
   *
   * IMPORTANT: Make sure the transaction confirmation screen is fully loaded
   * before calling this method to avoid race conditions, as the network name element
   * might not be present or updated correctly immediately after navigation.
   *
   * @returns The network name.
   */
  async getNetworkName(): Promise<string> {
    const networkNameElement = await this.driver.findElement(this.networkName);
    const networkName = await networkNameElement.getText();
    console.log(
      'Current network name displayed on transaction confirmation page: ',
      networkName,
    );
    return networkName;
  }

  /**
   * Gets the sender account name displayed on the transaction confirmation page.
   *
   * IMPORTANT: Make sure the transaction confirmation screen is fully loaded
   * before calling this method to avoid race conditions.
   *
   * @returns The sender account name.
   */
  async getSenderAccountName(): Promise<string> {
    const senderAccountElement = await this.driver.findElement(
      this.senderAccount,
    );
    const senderAccountName = await senderAccountElement.getText();
    console.log(
      'Current sender account name displayed on transaction confirmation page: ',
      senderAccountName,
    );
    return senderAccountName;
  }

  /**
   * Opens the gas fee modal by clicking the edit gas fee icon.
   */
  async openGasFeeModal(): Promise<void> {
    await this.driver.clickElement(this.editGasFeeIcon);
  }

  private async readDisplayedNativeAmount(
    symbol: string,
  ): Promise<string | null> {
    const amount: unknown = await this.driver.executeScript(
      `const symbol = ${JSON.stringify(symbol)};
      const heading = document.querySelector(arguments[0]);
      if (!heading || !(heading.textContent || '').includes(symbol)) {
        return null;
      }
      let node = heading;
      while (node) {
        const title = node.getAttribute && node.getAttribute('title');
        if (title && /\\d/.test(title)) {
          return title;
        }
        node = node.parentElement;
      }
      return heading.textContent;`,
      this.nativeAmountHeadingSelector,
    );
    return typeof amount === 'string' && amount.trim() !== '' ? amount : null;
  }

  async selectTokenFee(tokenSymbol: string): Promise<void> {
    console.log(`Select token ${tokenSymbol} to pay for the fees`);
    await this.driver.clickElement(this.tokenGasFeeDropdown);
    await this.driver.clickElementAndWaitToDisappear({
      css: this.tokenGasFeeSymbol,
      text: tokenSymbol,
    });
  }

  async setCustomNonce(nonce: string) {
    await this.clickCustomNonceButton();
    await this.fillCustomNonce(nonce);
    await this.clickSaveButton();
  }

  async validateSendFees(gasFee: string, fiatFee: string): Promise<void> {
    // Wait for both fields to be present and have the expected values
    await this.driver.waitForSelector({
      css: this.gasFeeField,
      text: gasFee,
    });
    await this.driver.waitForSelector({
      css: this.fiatFeeField,
      text: fiatFee,
    });
    console.log('Send fees validation successful');
  }

  async verifyAdvancedDetailsHexDataIsDisplayed(hexData: string) {
    await this.driver.waitForSelector({
      css: this.advancedDetailsHexData,
      text: hexData,
    });
  }

  async verifyAdvancedDetailsIsDisplayed(type: string) {
    await this.driver.waitForSelector(this.advancedDetailsSection);

    await this.driver.waitForSelector({
      css: this.advancedDetailsDataFunction,
      text: 'mintNFTs',
    });

    if (type === '4Bytes') {
      await this.driver.waitForSelector({
        css: this.advancedDetailsDataParam,
        text: 'Param #1',
      });
    } else if (type === 'Sourcify') {
      await this.driver.waitForSelector({
        css: this.advancedDetailsDataParam,
        text: 'Number Of Tokens',
      });
    }

    await this.driver.waitForSelector({
      css: this.advancedDetailsDataParam,
      text: '1',
    });
  }

  async verifyUniswapDecodedTransactionAdvancedDetails() {
    const dataSections = await this.driver.findElements(
      this.advancedDetailsDataFunction,
    );

    const expectedData = [
      {
        functionName: 'WRAP_ETH',
        recipient: '0x00000...00002',
        amountMin: '100000000000000',
      },
      {
        functionName: 'V3_SWAP_EXACT_IN',
        recipient: '0x00000...00002',
        amountIn: '100000000000000',
        amountOutMin: '312344',
        path0: 'WETH',
        path1: '500',
        path2: 'USDC',
        payerIsUser: 'false',
      },
      {
        functionName: 'PAY_PORTION',
        token: 'USDC',
        recipient: '0x27213...71c47',
        bips: '25',
      },
      {
        functionName: 'SWEEP',
        token: 'USDC',
        recipient: '0x00000...00001',
        amountMin: '312344',
      },
    ];

    assert.strictEqual(
      dataSections.length,
      expectedData.length,
      'Mismatch between data sections and expected data count.',
    );

    await Promise.all(
      dataSections.map(async (dataSection, sectionIndex) => {
        await dataSection.isDisplayed();

        const data = expectedData[sectionIndex];

        const functionText = await dataSection.getText();
        assert.ok(
          functionText.includes(data.functionName),
          `Expected function name '${data.functionName}' in advanced details.`,
        );

        const params = `[data-testid="advanced-details-${functionText}-params"]`;

        const paramsData = await this.driver.findElement(params);
        const paramText = await paramsData.getText();

        for (const [key, expectedValue] of Object.entries(data)) {
          if (key === 'functionName') {
            continue;
          }
          assert.ok(
            paramText.includes(expectedValue),
            `Expected ${key} '${expectedValue}' in data section ${functionText}.`,
          );

          this.clickScrollToBottomButton();
        }
      }),
    );
  }

  async waitForReviewAlertToDisappear(): Promise<void> {
    // We need a guard because the review alert may not be present immediately
    await this.driver.assertElementNotPresent(this.reviewAlertButton, {
      waitAtLeastGuard: 2000,
    });
  }
}

export default TransactionConfirmation;
