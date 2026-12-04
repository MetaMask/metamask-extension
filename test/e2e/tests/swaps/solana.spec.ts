import { Suite } from 'mocha';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { Driver } from '../../webdriver/driver';
import { waitUntilAccountTreeSyncIdle } from '../../page-objects/flows/add-account.flow';
import {
  createSwap,
  selectDestinationToken,
} from '../../page-objects/flows/bridge.flow';
import { login } from '../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../page-objects/flows/network.flow';
import HomePage from '../../page-objects/pages/home/homepage';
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

  /**
   * Opens the Solana swap form on the home page of a funded wallet.
   *
   * @param driver - The webdriver instance.
   * @returns The swap page and the home page.
   */
  async function openSwapForm(driver: Driver) {
    await login(driver, { validateBalance: false });
    await waitUntilAccountTreeSyncIdle(driver);
    await switchToNetworkFromNetworkSelect(driver, 'Solana');

    const homePage = new HomePage(driver);
    await homePage.checkPageIsLoaded();
    return { homePage, swapPage: new SwapPage(driver) };
  }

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
        const { homePage, swapPage } = await openSwapForm(driver);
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
        const { homePage, swapPage } = await openSwapForm(driver);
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
        const { homePage, swapPage } = await openSwapForm(driver);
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
        const { homePage, swapPage } = await openSwapForm(driver);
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
            balance: MINIMUM_BALANCE_FOR_RENT_EXEMPTION + 1_000,
          },
        ],
        localNode: false,
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        testSpecificMock: mockSolanaSwapApis,
      },
      async ({ driver }: { driver: Driver }) => {
        const { homePage, swapPage } = await openSwapForm(driver);
        await homePage.clickOnSwapButton();
        await createSwap(driver, {
          amount: 1,
          swapTo: 'SOL',
          swapFrom: 'USDC',
          network: 'Solana',
        });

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
        const { homePage, swapPage } = await openSwapForm(driver);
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
        const { homePage, swapPage } = await openSwapForm(driver);
        await homePage.checkExpectedBalanceIsDisplayed(
          String(SOLANA_PORTFOLIO_SOL_BALANCE),
        );
        await homePage.clickOnSwapButton();
        await swapPage.checkSourceToken('SOL');
      },
    );
  });
});
