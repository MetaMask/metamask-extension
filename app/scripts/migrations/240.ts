import { hasProperty, isObject } from '@metamask/type-utils';
import { isStrictHexString } from '@metamask/byte-utils';
import { captureException } from '../../../shared/lib/sentry';
import type { Migrate } from './types';

export const version = 240;

/**
 * Migration 240: remove local transactions that have no valid top-level `chainId`.
 *
 * Transactions created before `chainId` was stored on the transaction only
 * carry `metamaskNetworkId`, which cannot be safely mapped to a chain ID (for
 * example, Ethereum Classic also used network ID `1`).
 *
 * @param versionedData - Versioned MetaMask extension state; what we persist
 * to disk.
 * @param changedKeys - `Set` to track which controller keys were modified.
 */
export const migrate = (async (versionedData, changedKeys) => {
  versionedData.meta.version = version;

  const data = versionedData.data as Record<string, unknown>;
  if (!hasProperty(data, 'TransactionController')) {
    return;
  }

  const transactionController = data.TransactionController;
  if (!isObject(transactionController)) {
    captureException(
      new Error(
        `Migration ${version}: Invalid TransactionController state: '${typeof transactionController}'`,
      ),
    );
    return;
  }

  const { transactions } = transactionController;
  if (!Array.isArray(transactions)) {
    return;
  }

  const validTransactions = transactions.filter(
    (tx) => isObject(tx) && isStrictHexString(tx.chainId),
  );

  if (validTransactions.length === transactions.length) {
    return;
  }

  transactionController.transactions = validTransactions;
  changedKeys.add('TransactionController');
}) satisfies Migrate;
