import { Driver } from '../../webdriver/driver';
import { shortenAddress } from '../../../../ui/helpers/utils/util';

/**
 * Activity transaction details for a single tx identifier on a chain.
 *
 * Screen: `#/tx/:caipChainId/:txIdentifier`, reached from activity list items.
 * Owns: status, amount, fees, addresses, explorer hash link, and back
 * navigation on the details screen.
 * Boundaries: the details page only. Activity list rows belong to
 * `ActivityTab`; speed-up/cancel modals belong to confirmation modals.
 * Related: `ActivityTab`, `SpeedUpAndCancelModal`.
 *
 * @see ui/pages/details/transaction-details-route.tsx
 * @see ui/pages/details/transaction-details.tsx
 */
class TransactionDetailsPage {
  private readonly addressInLog = (address: string) => ({
    testId: 'transaction-details-address',
    text: shortenAddress(address),
  });

  private readonly addressLink = (address: string) =>
    `[data-address="${address}"]`;

  private readonly amount = (amount: string) => ({
    testId: 'transaction-list-item-primary-currency',
    text: amount,
  });

  private readonly backButton = { testId: 'transaction-details-back-button' };

  private readonly baseFee = (fee: string) => ({
    testId: 'transaction-base-fee',
    text: fee,
  });

  private readonly dateRow = {
    testId: 'transaction-breakdown-row-title',
    text: 'Date',
  };

  private readonly driver: Driver;

  private readonly explorerTestId = 'transaction-details-block-explorer';

  private readonly hashId = { testId: 'transaction-id' };

  // Verifies the block explorer link points at the given explorer, e.g.
  // `https://solscan.io` for Solana or `https://etherscan.io` for Ethereum.
  private readonly hashLink = (txHash: string, explorerUrl: string) =>
    `[data-testid="${this.explorerTestId}"][data-explorer-url="${explorerUrl}/tx/${txHash}"]`;

  private readonly status = (status: string) => ({
    css: '[data-testid^="transaction-details-status-"]',
    text: status,
  });

  private readonly statusByTestId = (status: string) => ({
    testId: `transaction-details-status-${status}`,
  });

  private readonly title = (text: string) => ({ tag: 'h4', text });

  private readonly viewDetailsLink = { testId: this.explorerTestId };

  constructor(driver: Driver) {
    this.driver = driver;
  }

  async checkAddressInActivityLog(address: string): Promise<void> {
    console.log(`Checking address ${address} in activity log`);
    await this.driver.waitForSelector(this.addressLink(address));
  }

  async checkAddressInLog(address: string): Promise<void> {
    await this.driver.waitForSelector(this.addressInLog(address));
  }

  async checkAmount(amount: string): Promise<void> {
    await this.driver.waitForSelector(this.amount(amount));
  }

  async checkBaseFee(fee: string): Promise<void> {
    await this.driver.waitForSelector(this.baseFee(fee));
  }

  async checkFromToLink(address: string): Promise<void> {
    await this.driver.waitForSelector(this.addressLink(address));
  }

  async checkHashLink(txHash: string, explorerUrl: string): Promise<void> {
    await this.driver.waitForSelector(this.hashLink(txHash, explorerUrl));
  }

  async checkHashLinkPresent(): Promise<void> {
    await this.driver.waitForSelector(this.hashId);
  }

  async checkPageIsLoaded(): Promise<void> {
    await this.driver.waitForSelector(this.backButton);
  }

  async checkStatus(status: string): Promise<void> {
    await this.driver.waitForSelector(this.status(status));
  }

  async checkStatusByTestId(status: string): Promise<void> {
    await this.driver.waitForSelector(this.statusByTestId(status));
  }

  async checkTime(): Promise<void> {
    await this.driver.waitForSelector(this.dateRow);
  }

  async checkTitle(text: string): Promise<void> {
    await this.driver.waitForSelector(this.title(text));
  }

  async checkViewDetailsLink(): Promise<void> {
    await this.driver.waitForSelector(this.viewDetailsLink);
  }

  /**
   * Clicks the details back button and waits for the details route to close.
   * The button can remain mounted during the route transition, so waiting for
   * its WebDriver node to become stale is not reliable here.
   */
  async clickBackButton(): Promise<void> {
    await this.driver.clickElement(this.backButton);
    await this.waitForDetailsRouteToClose();
  }

  /**
   * Clicks the details back button only when it is present, e.g. after a
   * navigation may have already closed the details view.
   */
  async clickBackButtonIfPresent(): Promise<void> {
    await this.driver.clickElementSafe(this.backButton, 1_000);
    await this.waitForDetailsRouteToClose();
  }

  /**
   * Clicks the details back button without waiting for the `/tx/` route to
   * clear. The back button is expected; use this only when the follow-up
   * navigation (e.g. bottom nav) reloads the activity list — waiting on
   * `!url.includes('/tx/')` is flaky for some CAIP chain ids in the hash.
   * This is an E2E wait workaround, not a missing-UI product bug.
   */
  async clickBackButtonWithoutRouteWait(): Promise<void> {
    await this.driver.clickElement(this.backButton);
  }

  private async waitForDetailsRouteToClose(): Promise<void> {
    await this.driver.waitUntil(
      async () => !(await this.driver.getCurrentUrl()).includes('/tx/'),
      { interval: 100, timeout: 10_000 },
    );
  }
}

export default TransactionDetailsPage;
