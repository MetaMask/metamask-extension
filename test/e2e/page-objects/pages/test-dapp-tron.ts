import { dataTestIds } from '@metamask/test-dapp-tron';
import { Driver } from '../../webdriver/driver';
import { WINDOW_TITLES } from '../../constants';

const DAPP_HOST_ADDRESS = '127.0.0.1:8080';
const DAPP_URL = `http://${DAPP_HOST_ADDRESS}`;

/**
 * Local Tron test dapp for connect, sign, and TRX/USDT send actions.
 *
 * Screen: `http://127.0.0.1:8080` served from `@metamask/test-dapp-tron`.
 * Owns: connect/disconnect via Tron adapter UI, connection status, signed
 * message and transaction-hash assertions.
 * Boundaries: the Tron dapp UI only. MetaMask Tron confirmations belong to
 * extension confirmation page objects.
 * Related: Tron asset / confirmation flows in the extension.
 *
 * @see node_modules/@metamask/test-dapp-tron/dist/index.html
 */
export class TestDappTron {
  private readonly connectButtonSelector = {
    testId: dataTestIds.testPage.header.connect,
    tag: 'button',
  };

  private readonly connectedAccountSelectorTestId = `[data-testid="${dataTestIds.testPage.header.account}"]`;

  private readonly disconnectButtonDropdownItemSelector = {
    css: '.adapter-dropdown-list-item',
    text: 'Disconnect',
  };

  private readonly disconnectButtonSelector = {
    testId: dataTestIds.testPage.header.disconnect,
    tag: 'button',
  };

  private readonly driver: Driver;

  private readonly headerConnectionNotConnectedStateSelector = {
    css: `[data-testid="${dataTestIds.testPage.header.connectionStatus}"]`,
    text: 'Not connected',
  };

  private readonly headerConnectionStateSelector = {
    css: `[data-testid="${dataTestIds.testPage.header.connectionStatus}"]`,
    text: 'Connected',
  };

  private readonly metamaskButtonSelector = {
    css: '.adapter-react-button',
    text: 'MetaMask',
  };

  private readonly metamaskReadySelector = {
    xpath:
      '//*[@data-testid="testpage.header.metamaskready" and normalize-space(text())="ready"]',
  };

  private readonly signedMessageSelectorTestId = `[data-testid="${dataTestIds.testPage.signMessage.signedMessage}"]`;

  private readonly tronChainDisplay = {
    text: 'Mainnet',
    css: 'option',
  };

  private readonly trxTransactionHashSelectorTestId = `[data-testid="${dataTestIds.testPage.sendTRX.transactionHash}"]`;

  private readonly usdtTransactionHashSelectorTestId = `[data-testid="${dataTestIds.testPage.sendUSDT.transactionHash}"]`;

  private readonly walletModalSelector = '.adapter-modal-wrapper';

  constructor(driver: Driver) {
    this.driver = driver;
  }

  async checkPageIsLoaded(): Promise<void> {
    try {
      await this.driver.waitForSelector(this.tronChainDisplay);
      await this.waitForMetaMaskReady();
    } catch (e) {
      console.log(
        'Timeout while waiting for Tron Test Dapp page to be loaded',
        e,
      );
      throw e;
    }
    console.log('Tron Test Dapp page is loaded');
  }

  /**
   * Connect to the tron test dapp.
   */
  async connect() {
    await this.waitForConnectButtonStablyReady();
    await this.driver.clickElement(this.connectButtonSelector);
  }

  /**
   * Connect to the tron test dapp via the wallet selection modal, selecting
   * the MetaMask option.
   */
  async connectToMetaMaskWallet() {
    await this.connect();
    const modal = await this.getWalletModal();
    await modal.connectToMetaMaskWallet();
  }

  /**
   * Disconnect from the tron test dapp.
   */
  async disconnect() {
    await this.driver.clickElement(this.disconnectButtonSelector);

    await this.driver.clickElement(this.disconnectButtonDropdownItemSelector);
  }

  /**
   * Find the connected account.
   *
   * @param account - The account to find.
   */
  async findConnectedAccount(account: string) {
    await this.driver.findElement({
      css: this.connectedAccountSelectorTestId,
      text: account,
    });
  }

  /**
   * Find the header connected state.
   */
  async findHeaderConnectedState() {
    await this.driver.findElement(this.headerConnectionStateSelector);
  }

  /**
   * Find the header not connected state.
   */
  async findHeaderNotConnectedState() {
    await this.driver.findElement(
      this.headerConnectionNotConnectedStateSelector,
    );
  }

  /**
   * Find the signed message.
   *
   * @param signedMessage - The signed message to find.
   */
  async findSignedMessage(signedMessage: string) {
    await this.driver.findElement({
      css: this.signedMessageSelectorTestId,
      text: signedMessage,
    });
  }

  /**
   * Find the signed TRX transaction.
   */
  async findSignedTRXTransaction() {
    await this.driver.findElement({
      testId: dataTestIds.testPage.sendTRX.signedTransaction,
    });
  }

  /**
   * Find the signed USDT transaction.
   */
  async findSignedUSDTTransaction() {
    await this.driver.findElement({
      testId: dataTestIds.testPage.sendUSDT.signedTransaction,
    });
  }

  /**
   * Find the TRX transaction hash.
   *
   * @param transactionHash - The TRX transaction hash to find.
   */
  async findTRXTransactionHash(transactionHash: string) {
    await this.driver.findElement({
      css: this.trxTransactionHashSelectorTestId,
      text: transactionHash,
    });
  }

  /**
   * Find the USDT transaction hash.
   *
   * @param transactionHash - The USDT transaction hash to find.
   */
  async findUSDTTransactionHash(transactionHash: string) {
    await this.driver.findElement({
      css: this.usdtTransactionHashSelectorTestId,
      text: transactionHash,
    });
  }

  /**
   * Get wallet modal.
   *
   * @returns The wallet modal component helper methods.
   */
  async getWalletModal() {
    await this.driver.waitForSelector(this.walletModalSelector);

    return {
      connectToMetaMaskWallet: async () => {
        await this.driver.clickElement(this.metamaskButtonSelector);
      },
    };
  }

  /**
   * Open the tron test dapp page.
   *
   * @param options - The options for opening the test dapp page.
   * @param options.url - The URL of the dapp. Defaults to DAPP_URL.
   * @returns A promise that resolves when the new page is opened.
   */
  async openTestDappPage({
    url = DAPP_URL,
  }: {
    url?: string;
  } = {}): Promise<void> {
    await this.driver.openNewPage(url);
    await this.checkPageIsLoaded();
  }

  /**
   * Send the TRX transaction.
   */
  async sendTRXTransaction() {
    await this.driver.clickElement({
      testId: dataTestIds.testPage.sendTRX.sendTransaction,
    });
  }

  /**
   * Send the USDT transaction.
   */
  async sendUSDTTransaction() {
    await this.driver.clickElement({
      testId: dataTestIds.testPage.sendUSDT.sendTransaction,
    });
  }

  /**
   * Set the message to sign input field.
   *
   * @param message - The message to sign.
   */
  async setMessage(message: string) {
    await this.driver.fill(
      { testId: dataTestIds.testPage.signMessage.message },
      message,
    );
  }

  /**
   * Set the TRX amount.
   *
   * @param amount - The TRX amount to set.
   */
  async setTRXAmount(amount: string) {
    await this.driver.fill(
      { testId: dataTestIds.testPage.sendTRX.amount },
      amount,
    );
  }

  /**
   * Set the TRX recipient address.
   *
   * @param address - The TRX recipient address to set.
   */
  async setTRXRecipientAddress(address: string) {
    await this.driver.fill(
      { testId: dataTestIds.testPage.sendTRX.address },
      address,
    );
  }

  /**
   * Set the USDT amount.
   *
   * @param amount - The USDT amount to set.
   */
  async setUSDTAmount(amount: string) {
    await this.driver.fill(
      { testId: dataTestIds.testPage.sendUSDT.amount },
      amount,
    );
  }

  /**
   * Set the USDT recipient address.
   *
   * @param address - The USDT recipient address to set.
   */
  async setUSDTRecipientAddress(address: string) {
    await this.driver.fill(
      { testId: dataTestIds.testPage.sendUSDT.address },
      address,
    );
  }

  /**
   * Sign the message.
   */
  async signMessage() {
    await this.driver.clickElement({
      testId: dataTestIds.testPage.signMessage.signMessage,
    });
  }

  /**
   * Sign the TRX transaction.
   */
  async signTRXTransaction() {
    await this.driver.clickElement({
      testId: dataTestIds.testPage.sendTRX.signTransaction,
    });
  }

  /**
   * Sign the USDT transaction.
   */
  async signUSDTTransaction() {
    await this.driver.clickElement({
      testId: dataTestIds.testPage.sendUSDT.signTransaction,
    });
  }

  /**
   * Focus on the tron test dapp window.
   */
  async switchTo() {
    await this.driver.switchToWindowWithTitle(WINDOW_TITLES.TronTestDApp);
    await this.checkPageIsLoaded();
  }

  /**
   * Wait until the connect control is rendered and has settled.
   *
   * The dapp re-renders its header as the injected wallet reports its ready
   * state, which can replace the button node between the click's mousedown and
   * mouseup and swallow the click (leaving the wallet modal closed). Waiting
   * for the control to stay visible for a short window keeps the click on a
   * settled node, so the modal opens deterministically without retrying the
   * connect action.
   */
  async waitForConnectButtonStablyReady(): Promise<void> {
    await this.driver.waitUntil(
      async () =>
        await this.driver.isElementPresentAndVisible(
          this.connectButtonSelector,
          500,
        ),
      { timeout: 20000, interval: 500, stableFor: 1000 },
    );
  }

  /**
   * Wait until the dapp has registered the MetaMask adapter as ready, so
   * connect actions never race the wallet injection.
   */
  async waitForMetaMaskReady(): Promise<void> {
    await this.driver.waitForSelector(this.metamaskReadySelector);
  }
}
