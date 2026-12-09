import { strict as assert } from 'assert';
import { Hex } from '@metamask/utils';
import { Suite } from 'mocha';
import { WINDOW_TITLES } from '../../constants';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../helpers';
import { login } from '../../page-objects/flows/login.flow';
import TransactionConfirmation from '../../page-objects/pages/confirmations/transaction-confirmation';
import ActivityTab from '../../page-objects/pages/home/activity-tab';
import TestDapp from '../../page-objects/pages/test-dapp';
import { Anvil } from '../../seeder/anvil';
import { Driver } from '../../webdriver/driver';
import { waitForMinedTransactionByNonce } from '../confirmations/helpers/anvil-transaction';
import {
  FIRST_TRANSACTION,
  getInitCode,
  getRuntimeCode,
  getSendTransactionScript,
  LARGE_BLOCK_GAS_LIMIT,
  LARGE_CODE_SIZE,
  MAX_CODE_SIZE,
  PRE_AMSTERDAM_MAX_CODE_SIZE,
} from './helpers';

/**
 * Checks that the first transaction deployed a contract with the given code.
 *
 * @param anvil - The local node.
 * @param runtimeCode - The expected runtime code.
 */
async function checkContractDeployed(
  anvil: Anvil,
  runtimeCode: Hex,
): Promise<void> {
  const { receipt } = await waitForMinedTransactionByNonce(
    anvil,
    FIRST_TRANSACTION,
  );
  assert.strictEqual(receipt.status, 'success');
  assert.ok(receipt.contractAddress, 'Expected a deployed contract address');
  assert.strictEqual(await anvil.getCode(receipt.contractAddress), runtimeCode);
}

describe('EIP-7954 maximum contract size', function (this: Suite) {
  describe('on an Amsterdam network', function () {
    it('deploys a contract larger than the pre-Amsterdam 24 KiB limit', async function () {
      await withFixtures(
        {
          dappOptions: { numberOfTestDapps: 1 },
          fixtures: new FixtureBuilderV2()
            .withPermissionControllerConnectedToTestDapp()
            .build(),
          localNodeOptions: {
            gasLimit: LARGE_BLOCK_GAS_LIMIT,
            hardfork: 'Amsterdam',
          },
          title: this.test?.fullTitle(),
        },
        async ({
          driver,
          localNodes,
        }: {
          driver: Driver;
          localNodes: Anvil[];
        }) => {
          const runtimeCode = getRuntimeCode(LARGE_CODE_SIZE);
          await login(driver);

          const testDapp = new TestDapp(driver);
          await testDapp.openTestDappPage();
          await driver.executeScript(
            getSendTransactionScript({ data: getInitCode(runtimeCode) }),
          );
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
          });

          await driver.switchToWindowWithTitle(
            WINDOW_TITLES.ExtensionInFullScreenView,
          );
          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          await checkContractDeployed(localNodes[0], runtimeCode);
        },
      );
    });

    // The wallet rejects initcode above the pre-Amsterdam limit of 49,152
    // bytes when signing, so the confirmation fails with "Failed to sign
    // transaction".
    // TODO: add the bug ticket link.
    // eslint-disable-next-line mocha/no-skipped-tests
    it.skip('deploys a contract at the 64 KiB maximum', async function () {
      await withFixtures(
        {
          dappOptions: { numberOfTestDapps: 1 },
          fixtures: new FixtureBuilderV2()
            .withPermissionControllerConnectedToTestDapp()
            .build(),
          localNodeOptions: {
            gasLimit: LARGE_BLOCK_GAS_LIMIT,
            hardfork: 'Amsterdam',
          },
          title: this.test?.fullTitle(),
        },
        async ({
          driver,
          localNodes,
        }: {
          driver: Driver;
          localNodes: Anvil[];
        }) => {
          const runtimeCode = getRuntimeCode(MAX_CODE_SIZE);
          await login(driver);

          const testDapp = new TestDapp(driver);
          await testDapp.openTestDappPage();
          await driver.executeScript(
            getSendTransactionScript({ data: getInitCode(runtimeCode) }),
          );
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
          });

          await driver.switchToWindowWithTitle(
            WINDOW_TITLES.ExtensionInFullScreenView,
          );
          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          await checkContractDeployed(localNodes[0], runtimeCode);
        },
      );
    });
  });

  describe('on a pre-Amsterdam network', function () {
    it('warns on the network fee when deploying a contract larger than 24 KiB', async function () {
      await withFixtures(
        {
          dappOptions: { numberOfTestDapps: 1 },
          fixtures: new FixtureBuilderV2()
            .withPermissionControllerConnectedToTestDapp()
            .build(),
          localNodeOptions: { hardfork: 'prague' },
          title: this.test?.fullTitle(),
        },
        async ({ driver }: { driver: Driver }) => {
          await login(driver);

          const testDapp = new TestDapp(driver);
          await testDapp.openTestDappPage();
          await driver.executeScript(
            getSendTransactionScript({
              data: getInitCode(
                getRuntimeCode(PRE_AMSTERDAM_MAX_CODE_SIZE + 1),
              ),
            }),
          );
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.checkNetworkFeeAlertIsDisplayed();
        },
      );
    });
  });
});
