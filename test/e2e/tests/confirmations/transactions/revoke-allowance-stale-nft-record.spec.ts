import { toHex } from '@metamask/controller-utils';
import {
  DAPP_URL,
  DEFAULT_FIXTURE_ACCOUNT_LOWERCASE,
  WINDOW_TITLES,
} from '../../../constants';
import FixtureBuilderV2 from '../../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../../helpers';
import { login } from '../../../page-objects/flows/login.flow';
import ERC20ApproveTransactionConfirmation from '../../../page-objects/pages/confirmations/erc20-approve-transaction-confirmation';
import ActivityTab from '../../../page-objects/pages/home/activity-tab';
import HomePage from '../../../page-objects/pages/home/homepage';
import TestDapp from '../../../page-objects/pages/test-dapp';
import { SMART_CONTRACTS } from '../../../seeder/smart-contracts';
import { mocked4BytesApprove, TestSuiteArguments } from './shared';

const APPROVE_ZERO_SPENDER = '0x9bc5baF874d2DA8D216aE9f137804184EE5AfEF4';

function staleErc20NftRecord(tokenId: string) {
  return {
    allNfts: {
      [DEFAULT_FIXTURE_ACCOUNT_LOWERCASE]: {
        [toHex(1337)]: [
          {
            address: `__FIXTURE_SUBSTITUTION__CONTRACT${SMART_CONTRACTS.HST}`,
            tokenId,
            name: 'TST',
            description: '',
            image: '',
            symbol: 'TST',
            standard: 'ERC20',
            favorite: false,
            isCurrentlyOwned: true,
            chainId: 1337,
          },
        ],
      },
    },
  };
}

describe('Confirmation Redesign ERC20 Approvals with stale ERC20 NFT records', function () {
  const smartContract = SMART_CONTRACTS.HST;

  it('revokes an ERC20 allowance when the approval amount matches a stale ERC20 record in allNfts', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .withNftController(staleErc20NftRecord('70000'))
          .build(),
        smartContract,
        testSpecificMock: mocked4BytesApprove,
        title: this.test?.fullTitle(),
      },
      async ({ driver, contractRegistry, localNodes }: TestSuiteArguments) => {
        const contractAddress =
          await contractRegistry?.getContractAddress(smartContract);
        await login(driver, { localNode: localNodes?.[0] });
        const testDapp = new TestDapp(driver);
        await testDapp.openTestDappPage({ contractAddress });
        await testDapp.checkPageIsLoaded();

        await testDapp.clickApproveTokens();

        await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);
        const txConfirmation = new ERC20ApproveTransactionConfirmation(driver);
        await txConfirmation.editSpendingCap('0');
        await txConfirmation.checkRevokeTitle();

        await txConfirmation.clickScrollToBottomButton();
        await txConfirmation.clickFooterButton({ button: 'confirm' });

        await driver.switchToWindowWithTitle(
          WINDOW_TITLES.ExtensionInFullScreenView,
        );
        const homePage = new HomePage(driver);
        await homePage.goToActivityList();
        const activityTab = new ActivityTab(driver);
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);
        await activityTab.clickConfirmedTransaction();
        await activityTab.checkTransactionDetailsTitle('Revoked spending cap');
      },
    );
  });

  it('renders the Remove permission confirmation for a zero approval matching a stale ERC20 record in allNfts', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .withNftController(staleErc20NftRecord('0'))
          .build(),
        smartContract,
        testSpecificMock: mocked4BytesApprove,
        title: this.test?.fullTitle(),
      },
      async ({ driver, contractRegistry, localNodes }: TestSuiteArguments) => {
        const contractAddress =
          await contractRegistry?.getContractAddress(smartContract);
        const publicAddress = (await localNodes?.[0]?.getAccounts())?.[0];
        await login(driver, { localNode: localNodes?.[0] });

        const approveZeroData = `0x095ea7b3${APPROVE_ZERO_SPENDER.slice(
          2,
        ).padStart(64, '0')}${'0'.repeat(64)}`;
        const transaction = {
          data: approveZeroData,
          to: contractAddress,
          from: publicAddress,
        };
        await driver.openNewPage(
          `${DAPP_URL}/request?method=eth_sendTransaction&params=${encodeURIComponent(
            JSON.stringify([transaction]),
          )}`,
        );

        await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);
        const txConfirmation = new ERC20ApproveTransactionConfirmation(driver);
        await txConfirmation.checkRevokeTitle();
      },
    );
  });
});
