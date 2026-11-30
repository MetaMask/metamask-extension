import { Suite } from 'mocha';
import { SOLANA_MAINNET_SCOPE } from '../../../constants';
import { waitUntilAccountTreeSyncIdle } from '../../../page-objects/flows/add-account.flow';
import { login } from '../../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../../page-objects/flows/network.flow';
import HomePage from '../../../page-objects/pages/home/homepage';
import TokensTab from '../../../page-objects/pages/home/tokens-tab';
import SendPage from '../../../page-objects/pages/send/send-page';
import { commonSolanaAddress } from '../../solana/common-solana';
import {
  SOLANA_LOW_SOL_BALANCE_DISPLAYED,
  SOLANA_LOW_SOL_WITH_USDC_ACCOUNT,
  SOLANA_USDC_BALANCE,
} from '../../solana/fixtures/environments';
import { mockSolanaFixtureTokenApi } from '../../solana/fixtures/spl-token-mocks';
import { SOLANA_USDC } from '../../solana/fixtures/spl-tokens';
import { withSolanaFixtures } from '../../solana/fixtures/with-solana-fixtures';

describe('Solana Send', function (this: Suite) {
  this.timeout(180_000);

  it('blocks an SPL token send when SOL cannot cover the transaction fee', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_LOW_SOL_WITH_USDC_ACCOUNT],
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
          SOLANA_LOW_SOL_BALANCE_DISPLAYED,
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
        await sendPage.fillAmount('1');
        await sendPage.checkInsufficientBalanceToCoverFeesError();
        await sendPage.checkContinueButtonIsDisabled();
      },
    );
  });
});
