import { strict as assert } from 'assert';
import { bigIntToHex, Hex } from '@metamask/byte-utils';
import { Suite } from 'mocha';
import {
  ACCOUNT_2,
  DEFAULT_FIXTURE_ACCOUNT,
  WINDOW_TITLES,
} from '../../constants';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../helpers';
import { login } from '../../page-objects/flows/login.flow';
import {
  createDappTransaction,
  createInternalTransaction,
  createInternalTransactionWithMaxAmount,
} from '../../page-objects/flows/transaction.flow';
import AlertModal from '../../page-objects/pages/confirmations/alert-modal';
import GasFeeModal from '../../page-objects/pages/confirmations/gas-fee-modal';
import TransactionConfirmation from '../../page-objects/pages/confirmations/transaction-confirmation';
import ActivityTab from '../../page-objects/pages/home/activity-tab';
import { Anvil } from '../../seeder/anvil';
import ContractAddressRegistry from '../../seeder/contract-address-registry';
import { SMART_CONTRACTS } from '../../seeder/smart-contracts';
import { Driver } from '../../webdriver/driver';
import { waitForMinedTransactionByNonce } from '../confirmations/helpers/anvil-transaction';
import {
  FIRST_TRANSACTION,
  waitForUnapprovedTransactionGasLimit,
} from './helpers';

// EIP-2780 (Amsterdam) gas for a plain ETH transfer.
const NEW_ACCOUNT_TRANSFER_GAS = 204_600n;
const SELF_TRANSFER_GAS = 12_000n;
const TRANSFER_GAS = 21_000n;
const CONTRACT_INTERACTION_GAS = 200_000n;
const PIGGYBANK_DEPOSIT_DATA: Hex = '0xd0e30db0';

// 0.0001 ETH.
const SMALL_AMOUNT_WEI: Hex = '0x5af3107a4000';

// Never funded or used on the local node.
const NEW_ADDRESS: Hex = '0x9F20e9C1468233d09F3834b85B0ca99BFFB168f3';

describe('EIP-2780 transfer gas', function (this: Suite) {
  describe('on an Amsterdam network', function () {
    it('sends ETH to a never-used address with enough gas to create the account', async function () {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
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
          await login(driver);

          await createInternalTransaction({
            driver,
            recipientAddress: NEW_ADDRESS,
            amount: '1',
          });
          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.checkNetworkFeeAlertIsNotDisplayed();
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
            waitUntil: 'disappear',
          });

          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(tx.to?.toLowerCase(), NEW_ADDRESS.toLowerCase());
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, NEW_ACCOUNT_TRANSFER_GAS);
          assert.ok(
            tx.gas >= NEW_ACCOUNT_TRANSFER_GAS,
            `Expected gas limit ${tx.gas} to cover ${NEW_ACCOUNT_TRANSFER_GAS}`,
          );
          assert.strictEqual(await localNodes[0].getBalance(NEW_ADDRESS), 1);
        },
      );
    });

    it('sends ETH to an existing address without reserving the account creation cost', async function () {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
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
          await login(driver);

          await createInternalTransaction({
            driver,
            recipientAddress: ACCOUNT_2,
            amount: '1',
          });
          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
            waitUntil: 'disappear',
          });

          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(tx.to?.toLowerCase(), ACCOUNT_2.toLowerCase());
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, TRANSFER_GAS);
          assert.ok(
            tx.gas < NEW_ACCOUNT_TRANSFER_GAS,
            `Expected gas limit ${tx.gas} to be below ${NEW_ACCOUNT_TRANSFER_GAS}`,
          );
        },
      );
    });

    it('confirms a dapp zero-value transfer to the same account at the self-transfer cost', async function () {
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
          await login(driver);

          await createDappTransaction(driver, {
            maxFeePerGas: undefined,
            maxPriorityFeePerGas: undefined,
            to: DEFAULT_FIXTURE_ACCOUNT,
            value: '0x0',
          });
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

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(
            tx.to?.toLowerCase(),
            DEFAULT_FIXTURE_ACCOUNT.toLowerCase(),
          );
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, SELF_TRANSFER_GAS);
        },
      );
    });

    it('sends the max ETH balance to a never-used address', async function () {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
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
          await login(driver);

          await createInternalTransactionWithMaxAmount({
            driver,
            recipientAddress: NEW_ADDRESS,
          });
          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
            waitForStablyEnabled: true,
            waitUntil: 'disappear',
          });

          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(tx.to?.toLowerCase(), NEW_ADDRESS.toLowerCase());
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, NEW_ACCOUNT_TRANSFER_GAS);

          const senderBalance = await localNodes[0].getBalance(
            DEFAULT_FIXTURE_ACCOUNT as Hex,
          );
          const recipientBalance = await localNodes[0].getBalance(NEW_ADDRESS);
          assert.ok(
            senderBalance < 0.01,
            `Expected the sender to keep only unused fee, got ${senderBalance} ETH`,
          );
          assert.ok(
            recipientBalance > 24.99,
            `Expected the recipient to receive the balance, got ${recipientBalance} ETH`,
          );
        },
      );
    });

    it('fails on chain when a never-used address is sent ETH with a 21,000 gas limit', async function () {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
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
          await login(driver);

          await createInternalTransaction({
            driver,
            recipientAddress: NEW_ADDRESS,
            amount: '1',
          });
          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.openGasFeeModal();
          const gasFeeModal = new GasFeeModal(driver);
          await gasFeeModal.setCustomEIP1559GasFee({
            maxBaseFee: '100',
            priorityFee: '1',
            gasLimit: TRANSFER_GAS.toString(),
          });
          await waitForUnapprovedTransactionGasLimit(driver, TRANSFER_GAS);
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
            waitUntil: 'disappear',
          });

          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkFailedTxNumberDisplayedInActivity(1);

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(tx.to?.toLowerCase(), NEW_ADDRESS.toLowerCase());
          assert.strictEqual(tx.gas, TRANSFER_GAS);
          assert.strictEqual(receipt.status, 'reverted');
          assert.strictEqual(receipt.gasUsed, TRANSFER_GAS);
          assert.strictEqual(await localNodes[0].getBalance(NEW_ADDRESS), 0);
        },
      );
    });

    it('warns on the network fee when a dapp sets 21,000 gas for an ETH send to a never-used address', async function () {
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
          await login(driver);

          await createDappTransaction(driver, {
            gas: bigIntToHex(TRANSFER_GAS),
            maxFeePerGas: undefined,
            maxPriorityFeePerGas: undefined,
            to: NEW_ADDRESS,
            value: SMALL_AMOUNT_WEI,
          });
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.checkNetworkFeeAlertIsDisplayed();

          await transactionConfirmation.clickInlineAlert();
          const alertModal = new AlertModal(driver);
          await alertModal.checkGasLimitTooLowMessageIsDisplayed();
          await alertModal.clickUpdateGasLimitButton();

          const gasFeeModal = new GasFeeModal(driver);
          await gasFeeModal.checkAdvancedEIP1559ModalIsDisplayed();
          await gasFeeModal.checkGasLimitValue(
            NEW_ACCOUNT_TRANSFER_GAS.toString(),
          );
          await gasFeeModal.clickSave();

          await transactionConfirmation.checkNetworkFeeAlertIsNotDisplayed();
          await waitForUnapprovedTransactionGasLimit(
            driver,
            NEW_ACCOUNT_TRANSFER_GAS,
          );
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
          });

          await driver.switchToWindowWithTitle(
            WINDOW_TITLES.ExtensionInFullScreenView,
          );
          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(tx.to?.toLowerCase(), NEW_ADDRESS.toLowerCase());
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, NEW_ACCOUNT_TRANSFER_GAS);
          assert.ok(
            (await localNodes[0].getBalance(NEW_ADDRESS)) > 0,
            'Expected recipient to receive ETH after updating gas limit',
          );
        },
      );
    });

    it('does not warn on the network fee when a dapp sets 21,000 gas for an ETH send to an existing address', async function () {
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
          await login(driver);

          await createDappTransaction(driver, {
            gas: bigIntToHex(TRANSFER_GAS),
            maxFeePerGas: undefined,
            maxPriorityFeePerGas: undefined,
            to: ACCOUNT_2,
            value: SMALL_AMOUNT_WEI,
          });
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.checkNetworkFeeAlertIsNotDisplayed();
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
          });

          await driver.switchToWindowWithTitle(
            WINDOW_TITLES.ExtensionInFullScreenView,
          );
          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, TRANSFER_GAS);
        },
      );
    });

    it('keeps the network fee alert when switching between low, medium, and high gas tiers', async function () {
      await withFixtures(
        {
          dappOptions: { numberOfTestDapps: 1 },
          fixtures: new FixtureBuilderV2()
            .withPermissionControllerConnectedToTestDapp()
            .build(),
          localNodeOptions: { hardfork: 'Amsterdam' },
          title: this.test?.fullTitle(),
        },
        async ({ driver }: { driver: Driver }) => {
          await login(driver);

          await createDappTransaction(driver, {
            gas: bigIntToHex(TRANSFER_GAS),
            maxFeePerGas: undefined,
            maxPriorityFeePerGas: undefined,
            to: NEW_ADDRESS,
            value: SMALL_AMOUNT_WEI,
          });
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.checkNetworkFeeAlertIsDisplayed();

          const gasFeeModal = new GasFeeModal(driver);
          for (const level of ['low', 'high', 'medium'] as const) {
            await transactionConfirmation.openGasFeeModal();
            await gasFeeModal.updateGasFeeLevel(level);
            await transactionConfirmation.checkNetworkFeeAlertIsDisplayed();
          }
        },
      );
    });

    it('does not warn on the network fee for a dapp contract interaction with enough gas', async function () {
      const smartContract = SMART_CONTRACTS.PIGGYBANK;
      await withFixtures(
        {
          dappOptions: { numberOfTestDapps: 1 },
          fixtures: new FixtureBuilderV2()
            .withPermissionControllerConnectedToTestDapp()
            .build(),
          localNodeOptions: { hardfork: 'Amsterdam' },
          smartContract,
          title: this.test?.fullTitle(),
        },
        async ({
          contractRegistry,
          driver,
          localNodes,
        }: {
          contractRegistry?: ContractAddressRegistry;
          driver: Driver;
          localNodes: Anvil[];
        }) => {
          const contractAddress =
            await contractRegistry?.getContractAddress(smartContract);
          assert.ok(contractAddress, 'Expected PiggyBank contract address');

          await login(driver);

          await createDappTransaction(driver, {
            data: PIGGYBANK_DEPOSIT_DATA,
            gas: bigIntToHex(CONTRACT_INTERACTION_GAS),
            maxFeePerGas: undefined,
            maxPriorityFeePerGas: undefined,
            to: contractAddress as Hex,
            value: SMALL_AMOUNT_WEI,
          });
          await driver.switchToWindowWithTitle(WINDOW_TITLES.Dialog);

          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.checkPageIsLoaded();
          await transactionConfirmation.checkNetworkFeeAlertIsNotDisplayed();
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
          });

          await driver.switchToWindowWithTitle(
            WINDOW_TITLES.ExtensionInFullScreenView,
          );
          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(receipt.status, 'success');
        },
      );
    });

    // Skipped until fixed: a custom gas limit below the new-account cost is
    // saved without any warning, and the send fails on chain. TODO: add the bug
    // ticket link.
    // eslint-disable-next-line mocha/no-skipped-tests
    it.skip('warns on the network fee when a custom gas limit is below the cost of sending ETH to a never-used address', async function () {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
          localNodeOptions: { hardfork: 'Amsterdam' },
          title: this.test?.fullTitle(),
        },
        async ({ driver }: { driver: Driver }) => {
          await login(driver);

          await createInternalTransaction({
            driver,
            recipientAddress: NEW_ADDRESS,
            amount: '1',
          });
          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.openGasFeeModal();
          const gasFeeModal = new GasFeeModal(driver);
          await gasFeeModal.setCustomEIP1559GasFee({
            maxBaseFee: '100',
            priorityFee: '1',
            gasLimit: '60000',
          });

          await transactionConfirmation.checkNetworkFeeAlertIsDisplayed();
        },
      );
    });
  });

  describe('on a pre-Amsterdam network', function () {
    it('sends ETH to a never-used address for 21,000 gas', async function () {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
          localNodeOptions: { hardfork: 'prague' },
          title: this.test?.fullTitle(),
        },
        async ({
          driver,
          localNodes,
        }: {
          driver: Driver;
          localNodes: Anvil[];
        }) => {
          await login(driver);

          await createInternalTransaction({
            driver,
            recipientAddress: NEW_ADDRESS,
            amount: '1',
          });
          const transactionConfirmation = new TransactionConfirmation(driver);
          await transactionConfirmation.clickFooterButton({
            button: 'confirm',
            waitUntil: 'disappear',
          });

          const activityTab = new ActivityTab(driver);
          await activityTab.goToActivityList();
          await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);

          const { tx, receipt } = await waitForMinedTransactionByNonce(
            localNodes[0],
            FIRST_TRANSACTION,
          );
          assert.strictEqual(tx.to?.toLowerCase(), NEW_ADDRESS.toLowerCase());
          assert.strictEqual(receipt.status, 'success');
          assert.strictEqual(receipt.gasUsed, TRANSFER_GAS);
          assert.ok(
            tx.gas < NEW_ACCOUNT_TRANSFER_GAS,
            `Expected gas limit ${tx.gas} to be below ${NEW_ACCOUNT_TRANSFER_GAS}`,
          );
          assert.strictEqual(await localNodes[0].getBalance(NEW_ADDRESS), 1);
        },
      );
    });
  });
});
