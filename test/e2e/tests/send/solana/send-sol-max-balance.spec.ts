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
  SOLANA_PORTFOLIO_ACCOUNT,
  SOLANA_PORTFOLIO_SOL_BALANCE,
} from '../../solana/fixtures/environments';
import { withSolanaFixtures } from '../../solana/fixtures/with-solana-fixtures';

/**
 * Largest round amount that still passes the Snap's amount check on the
 * seeded 50 SOL balance. The Snap requires amount + fee (5,000 lamports) +
 * the wallet's rent exemption (890,880 lamports) <= balance, so the buffer
 * left behind is 0.001 SOL (1,000,000 lamports).
 *
 * The Max button is not shown for Solana: only Tron has a max-sendable getter
 * (useNonEvmMaxAmount), so useMaxAmount reports Max as unsupported
 * (isMaxAmountSupported is false), and the amount is typed manually.
 */
const MAX_SENDABLE_SOL_WITH_FEE_BUFFER = '49.999';

describe('Solana Send', function (this: Suite) {
  this.timeout(180_000);

  it('sends total SOL balance via manual max entry with a fee buffer', async function () {
    await withSolanaFixtures(
      {
        // Airdrop funding (the default) is required here: a send issued very
        // early in a genesis-funded validator's life is accepted by the RPC
        // (the Snap uses skipPreflight) but never lands, so it stays pending.
        accounts: [SOLANA_PORTFOLIO_ACCOUNT],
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
        await sendPage.fillAmount(MAX_SENDABLE_SOL_WITH_FEE_BUFFER);
        await sendPage.waitForSendAmountBalance();
        await sendPage.pressContinueButton();

        const snapConfirmation = new SnapTransactionConfirmation(driver);
        await snapConfirmation.checkPageIsLoaded();
        await snapConfirmation.clickFooterButton({ button: 'confirm' });

        await homePage.goToActivityList();
        const activityTab = new ActivityTab(driver);
        await activityTab.checkWaitForTransactionStatus('pending');
        // Two confirmed entries: the send and the funding airdrop.
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(2);
        await activityTab.checkTxAmountInActivity('-49.999 SOL', 1);
        await activityTab.checkNoFailedTransactions();
      },
    );
  });
});
