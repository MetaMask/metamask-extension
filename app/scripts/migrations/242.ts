import { isObject } from '@metamask/type-utils';
import type { Migrate } from './types';

export const version = 242;

/**
 * Resets ProfileMetricsController proof backfill state so all opted-in wallets
 * re-enqueue their accounts on the next unlock and re-submit Proof of
 * Ownership to the authentication API.
 *
 * @param versionedData - The persisted state to migrate.
 * @param changedKeys - The controllers whose changes must be persisted.
 */
export const migrate = (async (versionedData, changedKeys) => {
  versionedData.meta.version = version;

  const data = versionedData.data as Record<string, unknown>;
  const profileMetricsState = data.ProfileMetricsController;
  if (!isObject(profileMetricsState)) {
    return;
  }

  const isAlreadyReset =
    profileMetricsState.proofBackfillEnqueued === false &&
    Array.isArray(profileMetricsState.reportedAccounts) &&
    profileMetricsState.reportedAccounts.length === 0 &&
    isObject(profileMetricsState.syncQueue) &&
    Object.keys(profileMetricsState.syncQueue).length === 0;

  if (isAlreadyReset) {
    return;
  }

  profileMetricsState.proofBackfillEnqueued = false;
  profileMetricsState.reportedAccounts = [];
  profileMetricsState.syncQueue = {};
  changedKeys.add('ProfileMetricsController');
}) satisfies Migrate;
