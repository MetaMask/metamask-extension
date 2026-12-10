import { Suite } from 'mocha';
import { withFixtures } from '../../helpers';
import { enterBridgeQuote } from '../../page-objects/flows/bridge.flow';
import { login } from '../../page-objects/flows/login.flow';
import HomePage from '../../page-objects/pages/home/homepage';
import SwapPage from '../../page-objects/pages/swap/swap-page';
import ActivityTab from '../../page-objects/pages/home/activity-tab';
import {
  enterEthToLineaBridgeQuote,
  getBridgeNegativeCasesFixtures,
  getInsufficientFundsFixtures,
  getQuoteNegativeCasesFixtures,
} from './bridge-test-utils';
import {
  GET_QUOTE_INVALID_RESPONSE,
  FAILED_SOURCE_TRANSACTION,
  FAILED_DEST_TRANSACTION,
  BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
} from './constants';
import { BRIDGE_MAINNET_ETH_BALANCE_AFTER_HST } from './bridge-unified-assets-config';

const DEFAULT_LOCAL_NODE_USD_BALANCE = String(
  BRIDGE_MAINNET_ETH_BALANCE_AFTER_HST,
);

describe('Bridge functionality', function (this: Suite) {
  it('should show that more funds are needed to execute the Bridge', async function () {
    await withFixtures(
      {
        ...getInsufficientFundsFixtures(
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });
        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'ETH',
        );
        await homePage.startSwapFlow();

        const swapPage = new SwapPage(driver);
        await enterBridgeQuote(driver, {
          amount: '24.9950',
          tokenFrom: 'ETH',
          tokenTo: 'WETH',
          fromChain: 'Ethereum',
          toChain: 'Linea',
        });
        await swapPage.checkInsufficientFundsButtonIsDisplayed();
        await swapPage.checkMoreETHneededIsDisplayed();
      },
    );
  });

  it('should show message that no trade route is available if getQuote returns error 500', async function () {
    await withFixtures(
      {
        ...getQuoteNegativeCasesFixtures(
          {
            statusCode: 500,
            json: 'Internal server error',
          },
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });
        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'ETH',
        );
        await homePage.startSwapFlow();

        const swapPage = await enterEthToLineaBridgeQuote(driver);
        await swapPage.checkNoTradeRouteMessageIsDisplayed();
      },
    );
  });

  it('should show message that no trade route is available if getQuote returns empty array', async function () {
    await withFixtures(
      {
        ...getQuoteNegativeCasesFixtures(
          {
            statusCode: 200,
            json: [],
          },
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });
        const homePage = new HomePage(driver);
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'ETH',
        );
        await homePage.startSwapFlow();

        const swapPage = await enterEthToLineaBridgeQuote(driver);
        await swapPage.checkNoTradeRouteMessageIsDisplayed();
      },
    );
  });

  it('should show message that no trade route is available if getQuote returns invalid response', async function () {
    await withFixtures(
      {
        ...getQuoteNegativeCasesFixtures(
          {
            statusCode: 200,
            json: GET_QUOTE_INVALID_RESPONSE,
          },
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });
        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'ETH',
        );

        await homePage.startSwapFlow();

        const swapPage = await enterEthToLineaBridgeQuote(driver);
        await swapPage.checkNoTradeRouteMessageIsDisplayed();
      },
    );
  });

  it('should show that bridge transaction is pending if getTxStatus returns error 500', async function () {
    await withFixtures(
      {
        ...getBridgeNegativeCasesFixtures(
          {
            statusCode: 500,
            json: 'Internal server error',
          },
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
          { minedTx: 'reverted', isSettled: false },
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'USD',
        );
        await homePage.startSwapFlow();

        const swapPage = await enterEthToLineaBridgeQuote(driver);

        await swapPage.submitQuote();
        await swapPage.approveModalIfPresent();
        await swapPage.goBackAfterSubmit();
        await homePage.goToActivityList();

        const activityTab = new ActivityTab(driver);
        await activityTab.checkPendingBridgeTransactionActivity();
        await activityTab.checkBridgeTransactionDetails(
          'Bridging ETH',
          true,
          'pending',
          '1',
          'ETH',
        );
      },
    );
  });

  it('should show failed bridge activity if getTxStatus returns failed source transaction', async function () {
    await withFixtures(
      {
        ...getBridgeNegativeCasesFixtures(
          {
            statusCode: 200,
            json: FAILED_SOURCE_TRANSACTION,
          },
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
          { minedTx: 'reverted' },
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'ETH',
        );
        await homePage.startSwapFlow();

        const swapPage = await enterEthToLineaBridgeQuote(driver);
        await swapPage.submitQuoteAndDismiss();
        await swapPage.goBackAfterSubmit();
        await homePage.goToActivityList();

        const activityTab = new ActivityTab(driver);
        await activityTab.checkFailedTxNumberDisplayedInActivity();
        await activityTab.checkBridgeTransactionDetails(
          'Bridge failed',
          true,
          'failed',
          '1',
          'ETH',
        );
      },
    );
  });

  it('should show failed bridge activity if getTxStatus returns failed destination transaction', async function () {
    await withFixtures(
      {
        ...getBridgeNegativeCasesFixtures(
          {
            statusCode: 200,
            json: FAILED_DEST_TRANSACTION,
          },
          BRIDGE_FEATURE_FLAGS_WITH_SSE_ENABLED,
          this.test?.fullTitle(),
          { minedTx: 'reverted' },
        ),
      },
      async ({ driver, localNodes }) => {
        await login(driver, { localNode: localNodes[0] });

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed(
          DEFAULT_LOCAL_NODE_USD_BALANCE,
          'ETH',
        );
        await homePage.startSwapFlow();

        const swapPage = await enterEthToLineaBridgeQuote(driver);
        await swapPage.submitQuoteAndDismiss();
        await swapPage.goBackAfterSubmit();
        await homePage.goToActivityList();

        const activityTab = new ActivityTab(driver);
        await activityTab.checkFailedTxNumberDisplayedInActivity();
        await activityTab.checkBridgeTransactionDetails(
          'Bridge failed',
          true,
          'failed',
          '1',
          'ETH',
        );
      },
    );
  });
});
