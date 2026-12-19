import { strict as assert } from 'assert';
import { Hex } from '@metamask/byte-utils';
import { Suite } from 'mocha';
import { getContractAddress } from 'viem';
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
} from './helpers';

const FACTORY_ADDRESS: Hex = '0x4e59b44847b379578588920cA78FbF26c0B4956C';
const FACTORY_CODE: Hex =
  '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3';

const SALT: Hex = `0x${'00'.repeat(31)}01`;
const SMALL_CODE_SIZE = 100;

/**
 * Returns the factory deploy transaction for the given runtime code. The
 * factory calldata is the salt followed by the initcode.
 *
 * @param runtimeCode - The runtime code to deploy.
 * @returns The transaction parameters.
 */
function getFactoryDeployTransaction(runtimeCode: Hex): { data: Hex; to: Hex } {
  return {
    data: `${SALT}${getInitCode(runtimeCode).slice(2)}`,
    to: FACTORY_ADDRESS,
  };
}

/**
 * Returns the CREATE2 address the factory deploys the given runtime code to.
 *
 * @param runtimeCode - The runtime code to deploy.
 * @returns The contract address.
 */
function getFactoryDeployAddress(runtimeCode: Hex): Hex {
  return getContractAddress({
    bytecode: getInitCode(runtimeCode),
    from: FACTORY_ADDRESS,
    opcode: 'CREATE2',
    salt: SALT,
  });
}

/**
 * Checks that the first transaction called the factory and deployed the given
 * code at its CREATE2 address.
 *
 * @param anvil - The local node.
 * @param runtimeCode - The expected runtime code.
 */
async function checkFactoryDeployed(
  anvil: Anvil,
  runtimeCode: Hex,
): Promise<void> {
  const { tx, receipt } = await waitForMinedTransactionByNonce(
    anvil,
    FIRST_TRANSACTION,
  );
  assert.strictEqual(tx.to?.toLowerCase(), FACTORY_ADDRESS.toLowerCase());
  assert.strictEqual(receipt.status, 'success');
  assert.strictEqual(
    await anvil.getCode(getFactoryDeployAddress(runtimeCode)),
    runtimeCode,
  );
}

describe('EIP-7997 deterministic factory', function (this: Suite) {
  it('deploys a contract through the factory at its CREATE2 address', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .build(),
        localNodeOptions: { hardfork: 'Amsterdam' },
        title: this.test?.fullTitle(),
      },
      async ({
        driver,
        localNodes,
      }: {
        driver: Driver;
        localNodes: Anvil[];
      }) => {
        assert.strictEqual(
          await localNodes[0].getCode(FACTORY_ADDRESS),
          FACTORY_CODE,
        );
        const runtimeCode = getRuntimeCode(SMALL_CODE_SIZE);
        await login(driver);

        const testDapp = new TestDapp(driver);
        await testDapp.openTestDappPage();
        await driver.executeScript(
          getSendTransactionScript(getFactoryDeployTransaction(runtimeCode)),
        );
        await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

        const transactionConfirmation = new TransactionConfirmation(driver);
        await transactionConfirmation.checkPageIsLoaded();
        await transactionConfirmation.clickFooterButton({ button: 'confirm' });

        await driver.switchToWindowWithTitle(
          WINDOW_TITLES.ExtensionInFullScreenView,
        );
        const activityTab = new ActivityTab(driver);
        await activityTab.goToActivityList();
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

        await checkFactoryDeployed(localNodes[0], runtimeCode);
      },
    );
  });

  it('deploys a contract larger than the pre-Amsterdam 24 KiB limit through the factory', async function () {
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
          getSendTransactionScript(getFactoryDeployTransaction(runtimeCode)),
        );
        await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

        const transactionConfirmation = new TransactionConfirmation(driver);
        await transactionConfirmation.checkPageIsLoaded();
        await transactionConfirmation.clickFooterButton({ button: 'confirm' });

        await driver.switchToWindowWithTitle(
          WINDOW_TITLES.ExtensionInFullScreenView,
        );
        const activityTab = new ActivityTab(driver);
        await activityTab.goToActivityList();
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

        await checkFactoryDeployed(localNodes[0], runtimeCode);
      },
    );
  });

  it('warns on the network fee when the CREATE2 address is already used', async function () {
    await withFixtures(
      {
        dappOptions: { numberOfTestDapps: 1 },
        fixtures: new FixtureBuilderV2()
          .withPermissionControllerConnectedToTestDapp()
          .build(),
        localNodeOptions: { hardfork: 'Amsterdam' },
        title: this.test?.fullTitle(),
      },
      async ({
        driver,
        localNodes,
      }: {
        driver: Driver;
        localNodes: Anvil[];
      }) => {
        const runtimeCode = getRuntimeCode(SMALL_CODE_SIZE);
        await localNodes[0].getProvider().testClient.setCode({
          address: getFactoryDeployAddress(runtimeCode),
          bytecode: '0x00',
        });
        await login(driver);

        const testDapp = new TestDapp(driver);
        await testDapp.openTestDappPage();
        await driver.executeScript(
          getSendTransactionScript(getFactoryDeployTransaction(runtimeCode)),
        );
        await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

        const transactionConfirmation = new TransactionConfirmation(driver);
        await transactionConfirmation.checkPageIsLoaded();
        await transactionConfirmation.checkNetworkFeeAlertIsDisplayed();
      },
    );
  });
});
