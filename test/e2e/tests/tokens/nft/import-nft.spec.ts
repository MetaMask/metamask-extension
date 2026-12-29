import { withFixtures } from '../../../helpers';
import { SMART_CONTRACTS } from '../../../seeder/smart-contracts';
import FixtureBuilderV2 from '../../../fixtures/fixture-builder-v2';
import AccountListPage from '../../../page-objects/pages/accounts/list-page';
import HeaderNavbar from '../../../page-objects/pages/home/header-navbar';
import Homepage from '../../../page-objects/pages/home/homepage';
import ImportNftPage from '../../../page-objects/pages/asset/import-nft-page';
import NftsTab from '../../../page-objects/pages/home/nfts-tab';
import { login } from '../../../page-objects/flows/login.flow';
import { openAccountMenu } from '../../../page-objects/flows/account-menu.flow';

describe('Import NFT', function () {
  const smartContract = SMART_CONTRACTS.NFTS;

  it('should be able to import an NFT that user owns', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .build(),
        smartContract,
        title: this.test?.fullTitle(),
      },
      async ({ driver, localNodes, contractRegistry }) => {
        const contractAddress =
          contractRegistry.getContractAddress(smartContract);
        await login(driver, {
          localNode: localNodes[0],
        });

        const homepage = new Homepage(driver);
        await homepage.goToNftTab();
        const nftsTab = new NftsTab(driver);
        await nftsTab.openImportNft();
        const importNftPage = new ImportNftPage(driver);
        await importNftPage.checkPageIsLoaded();
        await importNftPage.importNft(contractAddress, '1');
        await nftsTab.checkSuccessImportNftMessageIsDisplayed();
        await nftsTab.checkNftImageIsDisplayed();
      },
    );
  });

  it('should continue to display an imported NFT after importing, adding a new account, and switching back', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .build(),
        smartContract,
        title: this.test?.fullTitle(),
      },
      async ({ driver, localNodes, contractRegistry }) => {
        const contractAddress =
          contractRegistry.getContractAddress(smartContract);
        await login(driver, {
          localNode: localNodes[0],
        });

        // Import a NFT and check that it is displayed in the NFT tab on homepage
        const homepage = new Homepage(driver);
        await homepage.goToNftTab();
        const nftsTab = new NftsTab(driver);
        await nftsTab.openImportNft();
        const importNftPage = new ImportNftPage(driver);
        await importNftPage.checkPageIsLoaded();
        await importNftPage.importNft(contractAddress, '1');
        await nftsTab.checkSuccessImportNftMessageIsDisplayed();
        await nftsTab.checkNftImageIsDisplayed();

        // Create new account with default name Account 2
        const headerNavbar = new HeaderNavbar(driver);
        await openAccountMenu(driver);
        const accountListPage = new AccountListPage(driver);
        await accountListPage.checkPageIsLoaded();
        await accountListPage.checkPageIsLoaded();
        await accountListPage.addMultichainAccount();
        await accountListPage.checkAccountDisplayedInAccountList('Account 2');
        await accountListPage.closeMultichainAccountsPage();
        await homepage.checkLocalNodeBalanceIsDisplayed(localNodes[0]);

        // Switch back to Account 1 and check that the NFT is still displayed
        await openAccountMenu(driver);
        await accountListPage.checkPageIsLoaded();
        await accountListPage.checkAccountDisplayedInAccountList('Account 1');
        await accountListPage.switchToAccount('Account 1');
        await headerNavbar.checkAccountLabel('Account 1');
        await homepage.checkLocalNodeBalanceIsDisplayed(localNodes[0]);
        await nftsTab.checkNftImageIsDisplayed();
      },
    );
  });

  it('should not be able to import an NFT that does not belong to user', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .build(),
        smartContract,
        title: this.test?.fullTitle(),
      },
      async ({ driver, localNodes, contractRegistry }) => {
        const contractAddress =
          contractRegistry.getContractAddress(smartContract);
        await login(driver, {
          localNode: localNodes[0],
        });

        await new Homepage(driver).goToNftTab();
        const nftsTab = new NftsTab(driver);
        await nftsTab.openImportNft();
        const importNftPage = new ImportNftPage(driver);
        await importNftPage.checkPageIsLoaded();
        await importNftPage.importNft(
          contractAddress,
          '2',
          'NFT can’t be added as the ownership details do not match. Make sure you have entered correct information.',
        );
      },
    );
  });
});
