import { Anvil } from '../../../seeder/anvil';

type PublicClient = ReturnType<Anvil['getProvider']>['publicClient'];

export async function getTransactionDetails(
  anvil: Anvil,
  txHash: `0x${string}`,
) {
  const { publicClient } = anvil.getProvider();
  const tx = await publicClient.getTransaction({ hash: txHash });
  const receipt = await publicClient.getTransactionReceipt({ hash: txHash });

  const revertReason =
    receipt.status === 'reverted'
      ? await getRevertReason(publicClient, txHash)
      : undefined;

  return { tx, receipt, revertReason };
}

/**
 * Waits until the transaction with the given sender and nonce is mined and
 * returns its details. Use this when the test can't read the full transaction
 * hash, for example after a wallet-initiated send (the UI only shows a
 * shortened hash).
 *
 * @param anvil - The running local Anvil node.
 * @param options - The transaction to wait for.
 * @param options.from - The sender address.
 * @param options.nonce - The sender nonce of the transaction.
 * @param options.timeout - Maximum time to wait, in milliseconds.
 * @returns The transaction, its receipt and the revert reason if it reverted.
 */
export async function waitForMinedTransactionByNonce(
  anvil: Anvil,
  {
    from,
    nonce,
    timeout = 20_000,
  }: { from: string; nonce: number; timeout?: number },
) {
  const { publicClient } = anvil.getProvider();
  const sender = from.toLowerCase();
  const deadline = Date.now() + timeout;
  let nextBlockNumber = 0n;

  while (Date.now() < deadline) {
    const latestBlockNumber = await publicClient.getBlockNumber();

    for (; nextBlockNumber <= latestBlockNumber; nextBlockNumber += 1n) {
      const block = await publicClient.getBlock({
        blockNumber: nextBlockNumber,
        includeTransactions: true,
      });
      const transaction = block.transactions.find(
        (blockTransaction) =>
          blockTransaction.from.toLowerCase() === sender &&
          blockTransaction.nonce === nonce,
      );

      if (transaction) {
        return getTransactionDetails(anvil, transaction.hash);
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(
    `No mined transaction from ${from} with nonce ${nonce} after ${timeout}ms`,
  );
}

async function getRevertReason(
  publicClient: PublicClient,
  txHash: `0x${string}`,
): Promise<string | undefined> {
  try {
    const trace = (await publicClient.transport.request({
      method: 'debug_traceTransaction',
      params: [
        txHash,
        { tracer: 'callTracer', tracerConfig: { withLog: true } },
      ],
    })) as { revertReason?: string };
    return trace?.revertReason;
  } catch {
    return undefined;
  }
}
