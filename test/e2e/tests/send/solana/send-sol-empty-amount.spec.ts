import { Suite } from 'mocha';
import { SOLANA_MAINNET_SCOPE } from '../../../constants';
import { waitUntilAccountTreeSyncIdle } from '../../../page-objects/flows/add-account.flow';
import { login } from '../../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../../page-objects/flows/network.flow';
import SnapTransactionConfirmation from '../../../page-objects/pages/confirmations/snap-transaction-confirmation';
import HomePage from '../../../page-objects/pages/home/homepage';
import TokensTab from '../../../page-objects/pages/home/tokens-tab';
import SendPage from '../../../page-objects/pages/send/send-page';
import { commonSolanaAddress } from '../../solana/common-solana';
import {
  SOLANA_PORTFOLIO_ACCOUNT,
  SOLANA_PORTFOLIO_SOL_BALANCE,
} from '../../solana/fixtures/environments';
import { withSolanaFixtures } from '../../solana/fixtures/with-solana-fixtures';

describe('Solana Send', function (this: Suite) {
  this.timeout(180_000);

  // Solana currently allows a 0 SOL send, unlike Tron and Bitcoin, which reject
  // a zero amount. This may change to disallow it.
  // TODO: The 0 SOL send is currently classified as a contract interaction, so its
  // Activity row has no amount. Once the 0 SOL classification fix is released,
  // confirm the send here and check the amount via the Activity page.
  it('allows 0 SOL send when amount is empty', async function () {
    await withSolanaFixtures(
      {
        // No activity assertions here, so the account can be funded at genesis.
        accounts: [{ ...SOLANA_PORTFOLIO_ACCOUNT, funding: 'genesis' }],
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

        await homePage.startSendFlow();
        const sendPage = new SendPage(driver);
        await sendPage.checkSolanaNetworkIsPresent();
        await sendPage.selectToken(SOLANA_MAINNET_SCOPE, 'SOL');
        await sendPage.checkSendFormIsLoaded();

        await sendPage.fillRecipient({
          recipientAddress: commonSolanaAddress,
        });

        await sendPage.pressContinueButton();

        const confirmation = new SnapTransactionConfirmation(driver);
        await confirmation.checkPageIsLoaded();
        await confirmation.checkAccountIsDisplayed('Account 1');
      },
    );
  });
});
