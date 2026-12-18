import { Suite } from 'mocha';

import SendPage from '../../page-objects/pages/send/send-page';
import SnapTransactionConfirmation from '../../page-objects/pages/confirmations/snap-transaction-confirmation';
import ActivityTab from '../../page-objects/pages/home/activity-tab';
import HomePage from '../../page-objects/pages/home/homepage';
import { SOLANA_MAINNET_SCOPE } from '../../constants';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../helpers';
import { login } from '../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../page-objects/flows/network.flow';
import {
  buildSolanaTestSpecificMock,
  commonSolanaAddress,
} from './common-solana';
import { SOLANA_PORTFOLIO_ACCOUNT } from './fixtures/environments';
import { withSolanaFixtures } from './fixtures/with-solana-fixtures';
import { buildSolanaPositiveBalanceFixture } from './unified-solana-assets';

const solSendAmountFiatValue = '$11.28';

describe('Send flow', function (this: Suite) {
  it('with some field validation', async function () {
    this.timeout(120000);
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver);
        const homePage = new HomePage(driver);
        const sendPage = new SendPage(driver);

        await switchToNetworkFromNetworkSelect(driver, 'Solana');
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed('0', 'SOL', false);
        await homePage.clickOnSendButton();
        await sendPage.checkSolanaNetworkIsPresent();
        await sendPage.selectToken(SOLANA_MAINNET_SCOPE, 'SOL');

        await sendPage.fillRecipient({
          recipientAddress: '2433asd',
          validAddress: false,
        });
        await sendPage.checkInvalidAddressError();

        await sendPage.fillRecipient({ recipientAddress: commonSolanaAddress });
        await sendPage.fillAmount('1');
        await sendPage.checkInsufficientFundsError();
        await sendPage.checkContinueButton({ state: 'disabled' });
      },
    );
  });

  it('full flow of SOL with a positive balance account', async function () {
    this.timeout(120000);
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_ACCOUNT],
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver);
        const homePage = new HomePage(driver);
        const sendPage = new SendPage(driver);

        await switchToNetworkFromNetworkSelect(driver, 'Solana');
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed('50');
        await homePage.clickOnSendButton();
        await sendPage.checkSolanaNetworkIsPresent();
        await sendPage.selectToken(SOLANA_MAINNET_SCOPE, 'SOL');

        await sendPage.checkContinueButton({ state: 'disabled' });
        await sendPage.fillRecipient({ recipientAddress: commonSolanaAddress });
        await sendPage.fillAmount('0.1');
        await sendPage.waitForSendAmountBalance();
        await sendPage.waitForSendAmountFiatValue(solSendAmountFiatValue);
        await sendPage.checkContinueButton({ state: 'enabled' });

        await sendPage.pressContinueButton();

        const confirmation = new SnapTransactionConfirmation(driver);
        await confirmation.checkPageIsLoaded();
        await confirmation.checkAccountIsDisplayed('Account 1');
        await confirmation.clickFooterButton({ button: 'confirm' });

        const activityTab = new ActivityTab(driver);
        // 2 confirmed txs: the send + the initial funding airdrop from the
        // local solana-test-validator (requestAirdrop in the seeder).
        await activityTab.checkTxAction({
          action: 'Sent SOL',
          confirmedTx: 2,
        });
        await activityTab.checkTxAmountInActivity('-0.1 SOL', 1);
        // The airdrop is a real receive, classified by the snap mapper.
        await activityTab.checkTxAction({
          action: 'Received SOL',
          txIndex: 2,
          confirmedTx: 2,
        });
        await activityTab.checkNoFailedTransactions();
      },
    );
  });

  it('and transaction fails', async function () {
    this.timeout(120000);
    await withFixtures(
      {
        fixtures: buildSolanaPositiveBalanceFixture(),
        title: this.test?.fullTitle(),
        testSpecificMock: buildSolanaTestSpecificMock({
          mockGetTransactionFailed: true,
          mockSecurityAlertsScanError: true,
        }),
      },
      async ({ driver }) => {
        await login(driver);
        const homePage = new HomePage(driver);
        const sendPage = new SendPage(driver);

        await switchToNetworkFromNetworkSelect(driver, 'Solana');
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed('50');
        await homePage.clickOnSendButton();
        await sendPage.checkSolanaNetworkIsPresent();
        await sendPage.selectToken(SOLANA_MAINNET_SCOPE, 'SOL');

        await sendPage.checkContinueButton({ state: 'disabled' });
        await sendPage.fillRecipient({ recipientAddress: commonSolanaAddress });
        await sendPage.fillAmount('0.1');
        await sendPage.checkContinueButton({ state: 'enabled' });

        await sendPage.pressContinueButton();

        const confirmation = new SnapTransactionConfirmation(driver);
        await confirmation.checkPageIsLoaded();
        await confirmation.checkAccountIsDisplayed('Account 1');
        await confirmation.checkSecurityAlertsErrorIsDisplayed();
        await confirmation.clickFooterButton({ button: 'confirm' });
        const activityTab = new ActivityTab(driver);
        await activityTab.checkPageIsLoaded();
        await activityTab.checkFailedTxNumberDisplayedInActivity();
        await activityTab.checkTxAction({
          action: 'Interaction failed',
          confirmedTx: 0,
        });
      },
    );
  });
});
