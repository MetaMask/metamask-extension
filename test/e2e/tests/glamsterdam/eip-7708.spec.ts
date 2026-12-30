import { strict as assert } from 'assert';
import { Hex } from '@metamask/byte-utils';
import { Suite } from 'mocha';
import { hexToBigInt, pad, parseEther, toEventSelector } from 'viem';
import { ACCOUNT_2, DEFAULT_FIXTURE_ACCOUNT } from '../../constants';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../helpers';
import { login } from '../../page-objects/flows/login.flow';
import { sendTransaction } from '../../page-objects/flows/transaction.flow';
import ActivityTab from '../../page-objects/pages/home/activity-tab';
import { Anvil } from '../../seeder/anvil';
import { Driver } from '../../webdriver/driver';
import { waitForMinedTransactionByNonce } from '../confirmations/helpers/anvil-transaction';
import { FIRST_TRANSACTION } from './helpers';

// EIP-7708 emits ETH transfer logs from this system address.
const ETH_TRANSFER_LOG_ADDRESS: Hex =
  '0xfffffffffffffffffffffffffffffffffffffffe';
const TRANSFER_TOPIC = toEventSelector('Transfer(address,address,uint256)');

describe('EIP-7708 ETH transfer logs', function (this: Suite) {
  it('emits a Transfer log when ETH is sent on an Amsterdam network', async function () {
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

        await sendTransaction({
          driver,
          recipientAddress: ACCOUNT_2,
          amount: '1',
        });

        const activityTab = new ActivityTab(driver);
        await activityTab.goToActivityList();
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);
        await activityTab.checkTxAmountInActivity('-1 ETH');

        const { receipt } = await waitForMinedTransactionByNonce(
          localNodes[0],
          FIRST_TRANSACTION,
        );
        assert.strictEqual(receipt.status, 'success');
        assert.strictEqual(receipt.logs.length, 1);

        const [log] = receipt.logs;
        assert.strictEqual(log.address.toLowerCase(), ETH_TRANSFER_LOG_ADDRESS);
        assert.deepStrictEqual(log.topics, [
          TRANSFER_TOPIC,
          pad(DEFAULT_FIXTURE_ACCOUNT.toLowerCase() as Hex),
          pad(ACCOUNT_2.toLowerCase() as Hex),
        ]);
        assert.strictEqual(hexToBigInt(log.data), parseEther('1'));
      },
    );
  });

  it('does not emit a log when ETH is sent on a pre-Amsterdam network', async function () {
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

        await sendTransaction({
          driver,
          recipientAddress: ACCOUNT_2,
          amount: '1',
        });

        const activityTab = new ActivityTab(driver);
        await activityTab.goToActivityList();
        await activityTab.checkConfirmedTxNumberDisplayedInActivity(1);
        await activityTab.checkTxAmountInActivity('-1 ETH');

        const { receipt } = await waitForMinedTransactionByNonce(
          localNodes[0],
          FIRST_TRANSACTION,
        );
        assert.strictEqual(receipt.status, 'success');
        assert.strictEqual(receipt.logs.length, 0);
      },
    );
  });
});
