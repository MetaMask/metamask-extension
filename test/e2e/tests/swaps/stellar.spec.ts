import { Driver } from '../../webdriver/driver';
import {
  createSwap,
  selectDestinationToken,
} from '../../page-objects/flows/bridge.flow';
import { login } from '../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../page-objects/flows/network.flow';
import HomePage from '../../page-objects/pages/home/homepage';
import SwapPage from '../../page-objects/pages/swap/swap-page';
import { withStellarFixtures } from '../stellar/fixtures/with-stellar-fixtures';
import {
  STELLAR_NETWORK_NAME,
  XLM_BALANCE_DISPLAY,
} from '../stellar/mocks/stellar-constants';
import {
  mockStellarSwapApis,
  mockStellarSwapApisNoQuotes,
  mockStellarSwapApisReverseQuote,
  mockStellarSwapApisWithoutFeeEstimation,
} from '../stellar/mocks/stellar-swap-mocks';
import { HOMEPAGE_BALANCE_ASSERTION_TIMEOUT_MS } from '../../constants';

describe('Swap on Stellar', function () {
  it('shows XLM to USDC quote', async function () {
    await withStellarFixtures(
      {
        horizonOptions: {
          usdc: {
            balance: '25.0000000',
            limit: '922337203685.4775807',
          },
        },
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) => mockStellarSwapApis(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'USDC',
          swapFrom: 'XLM',
          network: 'Stellar',
        });

        // Quote-only: mock returns ~0.295 USDC for 1 XLM (no submit).
        await swapPage.waitForQuote();
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkSourceToken('XLM');
        await swapPage.checkDestinationToken('USDC');
        await swapPage.checkSwapAmountsArePopulated();
        await swapPage.checkExchangeRateIsDisplayed({
          swapFrom: 'XLM',
          swapTo: 'USDC',
          exchangeRate: '0.295',
        });
      },
    );
  });

  it('Quote still available when Horizon fee_stats fails', async function () {
    await withStellarFixtures(
      {
        horizonOptions: {
          usdc: {
            balance: '25.0000000',
            limit: '922337203685.4775807',
          },
        },
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) =>
          mockStellarSwapApisWithoutFeeEstimation(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'USDC',
          swapFrom: 'XLM',
          network: 'Stellar',
        });

        // Unlike Tron/BTC, Stellar is not gated by isNetworkFeeUnavailable.
        // fee_stats 500 still yields a quote with a fallback network-fee row,
        // and the CTA stays on enabled "Swap" (not "Insufficient funds").
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkExpectedNetworkFeeIsDisplayed();
        await swapPage.waitForSwapQuote();
      },
    );
  });

  it('No quotes available for the pair', async function () {
    await withStellarFixtures(
      {
        horizonOptions: {
          usdc: {
            balance: '25.0000000',
            limit: '922337203685.4775807',
          },
        },
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) =>
          mockStellarSwapApisNoQuotes(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'USDC',
          swapFrom: 'XLM',
          network: 'Stellar',
        });

        await swapPage.checkNoTradeRouteMessageIsDisplayed();
      },
    );
  });

  it('Quote displayed for USDC to XLM swap (reverse direction)', async function () {
    await withStellarFixtures(
      {
        horizonOptions: {
          usdc: {
            balance: '25.0000000',
            limit: '922337203685.4775807',
          },
        },
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) =>
          mockStellarSwapApisReverseQuote(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'XLM',
          swapFrom: 'USDC',
          network: 'Stellar',
        });

        await swapPage.waitForQuote();
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkSourceToken('USDC');
        await swapPage.checkDestinationToken('XLM');
        await swapPage.checkSwapAmountsArePopulated();
      },
    );
  });

  it('Amount exceeding balance shows insufficient funds', async function () {
    await withStellarFixtures(
      {
        horizonOptions: {
          usdc: {
            balance: '25.0000000',
            limit: '922337203685.4775807',
          },
        },
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) => mockStellarSwapApis(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 999999,
          swapTo: 'USDC',
          swapFrom: 'XLM',
          network: 'Stellar',
        });

        await swapPage.checkInsufficientFundsButtonIsDisplayed();
      },
    );
  });

  it('Quote updates when selecting EURC as destination', async function () {
    await withStellarFixtures(
      {
        horizonOptions: {
          usdc: {
            balance: '25.0000000',
            limit: '922337203685.4775807',
          },
        },
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) => mockStellarSwapApis(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 10,
          swapTo: 'USDC',
          swapFrom: 'XLM',
          network: 'Stellar',
        });

        await swapPage.waitForQuote();
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkExchangeRateIsDisplayed({
          swapFrom: 'XLM',
          swapTo: 'USDC',
          exchangeRate: '0.295',
        });

        await selectDestinationToken(driver, 'EURC');
        await swapPage.waitForQuote();
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkDestinationToken('EURC');
        await swapPage.checkSourceToken('XLM');
        // Distinct EURC fixture (0.27) proves getQuote routed by destTokenAddress.
        await swapPage.checkExchangeRateIsDisplayed({
          swapFrom: 'XLM',
          swapTo: 'EURC',
          exchangeRate: '0.27',
        });
      },
    );
  });

  it('Swap form shows default token on open', async function () {
    await withStellarFixtures(
      {
        title: this.test?.fullTitle(),
        testSpecificMock: (mockServer) => mockStellarSwapApis(mockServer),
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver, { validateBalance: false });
        await switchToNetworkFromNetworkSelect(driver, STELLAR_NETWORK_NAME);

        const homePage = new HomePage(driver);
        await homePage.checkPageIsLoaded();
        await homePage.checkExpectedBalanceIsDisplayed({
          expectedBalance: XLM_BALANCE_DISPLAY,
          timeout: HOMEPAGE_BALANCE_ASSERTION_TIMEOUT_MS,
        });
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await swapPage.checkSourceToken('XLM');
      },
    );
  });
});
