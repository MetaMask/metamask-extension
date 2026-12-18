import { Hex } from '@metamask/byte-utils';
import { DEFAULT_FIXTURE_ACCOUNT } from '../../constants';
import { getCleanAppState } from '../../helpers';
import { Driver } from '../../webdriver/driver';

// Each test starts from a fresh node, so its transaction is the account's
// first.
export const FIRST_TRANSACTION = { from: DEFAULT_FIXTURE_ACCOUNT, nonce: 0 };

// Fits the deploy of a 64 KiB contract, which costs about 1,560 gas per byte of
// code under EIP-8037 and so does not fit in the default 30M gas block.
export const LARGE_BLOCK_GAS_LIMIT = 200_000_000;

// EIP-7954 code size limits.
export const PRE_AMSTERDAM_MAX_CODE_SIZE = 24_576;
export const MAX_CODE_SIZE = 65_536;
export const MAX_INIT_CODE_SIZE = 131_072;

// Above the pre-Amsterdam code size limit, with initcode below the
// pre-Amsterdam initcode limit of 49,152 bytes.
export const LARGE_CODE_SIZE = 40_960;

/**
 * Returns runtime code of the given size: a `STOP` followed by `JUMPDEST`s.
 *
 * @param size - The code size in bytes.
 * @returns The runtime code.
 */
export function getRuntimeCode(size: number): Hex {
  return `0x00${'5b'.repeat(size - 1)}`;
}

/**
 * Returns initcode that deploys the given runtime code. The 13-byte header
 * copies the code after it into memory and returns it.
 *
 * @param runtimeCode - The runtime code to deploy.
 * @returns The initcode.
 */
export function getInitCode(runtimeCode: Hex): Hex {
  const size = (runtimeCode.length - 2) / 2;
  return `0x62${size.toString(16).padStart(6, '0')}80600d6000396000f3${runtimeCode.slice(2)}`;
}

/**
 * Waits until the unapproved transaction uses the given gas limit. Saving the
 * gas fee modal updates the transaction asynchronously, so confirming right
 * after saving can submit the previous gas limit.
 *
 * @param driver - The webdriver instance.
 * @param gasLimit - The expected gas limit.
 */
export async function waitForUnapprovedTransactionGasLimit(
  driver: Driver,
  gasLimit: bigint,
): Promise<void> {
  await driver.waitUntil(
    async () => {
      const uiState = await getCleanAppState(driver);
      const transactions: { status: string; txParams?: { gas?: string } }[] =
        uiState?.metamask?.transactions ?? [];
      return transactions.some(
        ({ status, txParams }) =>
          status === 'unapproved' &&
          txParams?.gas !== undefined &&
          BigInt(txParams.gas) === gasLimit,
      );
    },
    { timeout: 10000, interval: 200 },
  );
}

type DappTransaction = {
  data: Hex;
  to?: Hex;
};

/**
 * Returns a script that requests `eth_sendTransaction` from the dapp page
 * without waiting for the result. Unlike `createDappTransaction`, it does not
 * send the request in the page URL, which the test dapp server rejects above
 * 16 KB, so it supports large calldata.
 *
 * @param transaction - The transaction parameters, sent from the default
 * fixture account.
 * @returns The script to execute on the test dapp page.
 */
export function getSendTransactionScript(transaction: DappTransaction): string {
  const request = {
    method: 'eth_sendTransaction',
    params: [{ from: DEFAULT_FIXTURE_ACCOUNT, ...transaction }],
  };
  return `window.ethereum.request(${JSON.stringify(request)});`;
}
