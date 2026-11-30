import { Suite } from 'mocha';
import { SOLANA_MAINNET_SCOPE } from '../../../constants';
import { waitUntilAccountTreeSyncIdle } from '../../../page-objects/flows/add-account.flow';
import { login } from '../../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../../page-objects/flows/network.flow';
import SnapTransactionConfirmation from '../../../page-objects/pages/confirmations/snap-transaction-confirmation';
import ActivityTab from '../../../page-objects/pages/home/activity-tab';
import HomePage from '../../../page-objects/pages/home/homepage';
import TokensTab from '../../../page-objects/pages/home/tokens-tab';
import SendPage from '../../../page-objects/pages/send/send-page';
import { commonSolanaAddress } from '../../solana/common-solana';
import {
  SOLANA_PORTFOLIO_SOL_BALANCE,
  SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT,
  SOLANA_USDC_BALANCE,
} from '../../solana/fixtures/environments';
import { mockSolanaFixtureTokenApi } from '../../solana/fixtures/spl-token-mocks';
import { SOLANA_USDC } from '../../solana/fixtures/spl-tokens';
import { withSolanaFixtures } from '../../solana/fixtures/with-solana-fixtures';

describe('Solana Send', function (this: Suite) {
  this.timeout(180_000);

  it('sends total USDC balance via manual full-amount entry', async function () {
    await withSolanaFixtures(
      {
        // Airdrop funding (the default) is required here: a send issued very
        // early in a genesis-funded validator's life is accepted by the RPC
        // (the Snap uses skipPreflight) but never lands, so it stays pending.
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        testSpecificMock: async (mockServer) => [
          await mockSolanaFixtureTokenApi(mockServer, [SOLANA_USDC]),
        ],
        title: this.test?.fullTitle(),
      },
      async ({ driver }) => {
        await login(driver, { validateBalance: false });
        await waitUntilAccountTreeSyncIdle(driver);
        await switchToNetworkFromNetworkSelect(driver, 'Solana');

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const tokensTab = new TokensTab(driver);
        await tokensTab.checkExpectedTokenBalanceIsDisplayed(
          String(SOLANA_PORTFOLIO_SOL_BALANCE),
          'SOL',
        );
        await tokensTab.checkExpectedTokenBalanceIsDisplayed(
          SOLANA_USDC_BALANCE,
          SOLANA_USDC.symbol,
        );

        await homePage.startSendFlow();
        const sendPage = new SendPage(driver);
        await sendPage.checkSolanaNetworkIsPresent();
        await sendPage.selectToken(SOLANA_MAINNET_SCOPE, SOLANA_USDC.symbol);
        await sendPage.checkSendFormIsLoaded();

        await sendPage.fillRecipient({
          recipientAddress: commonSolanaAddress,
        });
        await sendPage.fillAmount(SOLANA_USDC_BALANCE);
        await sendPage.waitForSendAmountBalance();
        await sendPage.pressContinueButton();

        const snapConfirmation = new SnapTransactionConfirmation(driver);
        await snapConfirmation.checkPageIsLoaded();
        await snapConfirmation.clickFooterButton({ button: 'confirm' });

        await homePage.goToActivityList();
        const activityTab = new ActivityTab(driver);
        // Two confirmed entries: the send and the funding airdrop.
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(2);
        await activityTab.checkTxAmountInActivity(
          `-${SOLANA_USDC_BALANCE} ${SOLANA_USDC.symbol}`,
          1,
        );
        await activityTab.checkNoFailedTransactions();
      },
    );
  });
});
