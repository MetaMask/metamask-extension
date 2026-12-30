import { Suite } from 'mocha';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../helpers';
import { NetworkId, NetworkName } from '../../helpers/network-constants';
import { waitUntilAccountTreeSyncIdle } from '../../page-objects/flows/add-account.flow';
import { login } from '../../page-objects/flows/login.flow';
import { switchToNetworkFromNetworkSelect } from '../../page-objects/flows/network.flow';
import HeaderNavbar from '../../page-objects/pages/home/header-navbar';
import HomePage from '../../page-objects/pages/home/homepage';
import NetworkFilter from '../../page-objects/pages/networks/network-filter';
import NetworksPage from '../../page-objects/pages/networks/networks-page';
import SelectNetworkModal from '../../page-objects/pages/networks/select-network-modal';
import { Driver } from '../../webdriver/driver';

const SOLANA_NETWORK_NAME = NetworkName.SOLANA;

// Anvil is still needed because the extension polls EVM networks even in
// Solana-only flows.
const SOLANA_LOCAL_NODE_OPTIONS = ['anvil'];

describe('Solana - Network', function (this: Suite) {
  this.timeout(180_000);

  it('shows Solana across the default wallet mainnet flow', async function () {
    await withFixtures(
      {
        fixtures: new FixtureBuilderV2().build(),
        title: this.test?.fullTitle(),
        localNodeOptions: SOLANA_LOCAL_NODE_OPTIONS,
      },
      async ({ driver }: { driver: Driver }) => {
        await login(driver);
        // Non-EVM networks stay disabled in the network filter until the
        // account tree sync has created the Solana account.
        await waitUntilAccountTreeSyncIdle(driver);
        const homePage = new HomePage(driver);
        const selectNetworkModal = new SelectNetworkModal(driver);
        const networkFilter = new NetworkFilter(driver);
        const headerNavbar = new HeaderNavbar(driver);
        const networksPage = new NetworksPage(driver);

        // Selecting Solana from the home network filter switches to it.
        await switchToNetworkFromNetworkSelect(driver, SOLANA_NETWORK_NAME);
        await networkFilter.checkLabelIs(SOLANA_NETWORK_NAME);

        // Solana is listed in the Tokens tab network selector.
        await homePage.goToTokensTab();
        await networkFilter.open();
        await selectNetworkModal.checkPageIsLoaded();
        await selectNetworkModal.checkNetworkIsListed(SOLANA_NETWORK_NAME);
        await selectNetworkModal.close();

        // Solana is listed on the networks page and discoverable.
        await headerNavbar.openGlobalNetworksMenu();
        await networksPage.checkPageIsLoaded();
        await networksPage.fillNetworkSearchInput(SOLANA_NETWORK_NAME);
        await networksPage.openNetworkListOptions(NetworkId.SOLANA);
        await networksPage.checkDiscoverButtonIsVisible();
        // The back button is not rendered while the header is in search mode,
        // so navigating home is the reliable way out.
        await homePage.navigateToHome();
      },
    );
  });
});
