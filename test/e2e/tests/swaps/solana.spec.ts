import { Suite } from 'mocha';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { Driver } from '../../webdriver/driver';
import {
  createSwap,
  selectDestinationToken,
} from '../../page-objects/flows/bridge.flow';
import { loginAndSwitchToNetwork } from '../../page-objects/flows/login.flow';
import SwapPage from '../../page-objects/pages/swap/swap-page';
import {
  SOLANA_LOW_SOL_WITH_USDC_ACCOUNT,
  SOLANA_PORTFOLIO_SOL_BALANCE,
  SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT,
} from '../solana/fixtures/environments';
import { withSolanaFixtures } from '../solana/fixtures/with-solana-fixtures';
import {
  MINIMUM_BALANCE_FOR_RENT_EXEMPTION,
  mockSolanaSwapApis,
  mockSolanaSwapApisNoQuotes,
} from '../solana/common-solana';

describe('Swap on Solana', function (this: Suite) {
  this.timeout(180_000);

  it('quote displayed between SOL and SPL token', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();

        await createSwap(driver, {
          amount: 1,
          swapFrom: 'SOL',
          swapTo: 'USDC',
          network: 'Solana',
        });

        await swapPage.checkExpectedNetworkFeeIsDisplayed();

        await swapPage.reviewQuote({
          swapToAmount: '136.9',
          swapFrom: 'SOL',
          swapTo: 'USDC',
          swapFromAmount: '1',
        });
      },
    );
  });

  it('no quotes available for the pair', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApisNoQuotes,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'USDC',
          swapFrom: 'SOL',
          network: 'Solana',
        });

        await swapPage.checkNoTradeRouteMessageIsDisplayed();
      },
    );
  });

  it('quote displayed for USDC to SOL swap (reverse direction)', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'SOL',
          swapFrom: 'USDC',
          network: 'Solana',
        });

        await swapPage.waitForSwapQuote();
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkSourceToken('USDC');
        await swapPage.checkDestinationToken('SOL');
        await swapPage.checkSwapAmountsArePopulated();
      },
    );
  });

  it('amount exceeding balance shows insufficient funds', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 999999,
          swapTo: 'USDC',
          swapFrom: 'SOL',
          network: 'Solana',
        });

        await swapPage.checkInsufficientFundsButtonIsDisplayed();
      },
    );
  });

  it('swap is disabled with insufficient funds when SOL cannot cover the network fee', async function () {
    await withSolanaFixtures(
      {
        accounts: [
          {
            ...SOLANA_LOW_SOL_WITH_USDC_ACCOUNT,
            // Above the rent-exempt minimum but below minimum + fee, so only
            // the fee is short. The preset's 0.0005 SOL (500,000 lamports) is
            // already below the minimum, so it would not isolate the fee.
            balance: MINIMUM_BALANCE_FOR_RENT_EXEMPTION + 1_000,
          },
        ],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'SOL',
          swapFrom: 'USDC',
          network: 'Solana',
        });

        await swapPage.checkMoreETHneededIsDisplayed();
        await swapPage.checkInsufficientFundsButtonIsDisplayed();
      },
    );
  });

  it('quote updates when selecting different destination token', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'USDC',
          swapFrom: 'SOL',
          network: 'Solana',
        });

        await swapPage.waitForSwapQuote();
        await swapPage.checkQuoteIsDisplayed();

        await selectDestinationToken(driver, 'JUP');
        await swapPage.waitForSwapQuote();
        await swapPage.checkQuoteIsDisplayed();
        await swapPage.checkDestAmount('556.7');
        await swapPage.checkDestinationToken('JUP');
        await swapPage.checkSourceToken('SOL');
      },
    );
  });

  it('swap form shows default token on open', async function () {
    await withSolanaFixtures(
      {
        accounts: [SOLANA_PORTFOLIO_WITH_USDC_ACCOUNT],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const homePage = await loginAndSwitchToNetwork(driver, 'Solana');
        const swapPage = new SwapPage(driver);
        await homePage.checkExpectedBalanceIsDisplayed(
          String(SOLANA_PORTFOLIO_SOL_BALANCE),
        );
        await homePage.clickOnSwapButton();
        await swapPage.checkSourceToken('SOL');
      },
    );
  });
});
