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

  // Documents current behavior, which differs from the acceptance criterion
  // ("empty amount blocks Send"). The Solana snap's onAmountInput only rejects
  // an empty value, so "0" passes and a 0 SOL send reaches confirmation.
  // Tron and Bitcoin reject a zero amount. See SendService.onAmountInput in
  // internal-snaps/packages/solana-wallet-snap.
  it('reaches confirmation for a 0 SOL send when amount is empty', async function () {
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
        // Continue stays enabled with an empty amount. Pressing it moves to the
        // confirmation page instead of showing "Invalid value".
        await sendPage.pressContinueButton();

        const confirmation = new SnapTransactionConfirmation(driver);
        await confirmation.checkPageIsLoaded();
        await confirmation.checkAccountIsDisplayed('Account 1');
      },
    );
  });
});
