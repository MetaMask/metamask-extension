/**
 * This file is auto generated.
 * Do not edit manually.
 */

import type { PQAccountService } from './pq-account-service';

/**
 * Create a post-quantum (EIP-8141 frame) account and select it.
 *
 * @param requestedKeyringType - Type of the post-quantum keyring, which
 * determines the signature algorithm. Defaults to the first supported on
 * the current network.
 * @param deployFrom - Account to deploy the new account from on the current
 * network, with a transaction to confirm, if any. Otherwise the account is
 * deployed by its first transaction.
 * @returns The new account address, and the ID of the deploy transaction if
 * any.
 */
export type PQAccountServiceAddPQAccountAction = {
  type: `PQAccountService:addPQAccount`;
  handler: PQAccountService['addPQAccount'];
};

/**
 * Set whether an unapproved EIP-7702 upgrade to the PQ Lean DeleGator also
 * registers a post-quantum key for the account, derived from the SRP, as its
 * only signer, so that later transactions are sent as post-quantum
 * transactions. The transaction controller then detects the key when
 * signing.
 *
 * @param transactionId - The ID of the upgrade transaction.
 * @param enabled - Whether to register the post-quantum key.
 * @param disableECDSA - Whether to also permanently disable the account's
 * ECDSA authority. Ignored unless the key is registered.
 * @param requestedKeyringType - Type of the post-quantum keyring, which
 * determines the signature algorithm. Defaults to the first supported on
 * the transaction's chain.
 */
export type PQAccountServiceSetPQ7702KeyRegistrationAction = {
  type: `PQAccountService:setPQ7702KeyRegistration`;
  handler: PQAccountService['setPQ7702KeyRegistration'];
};

/**
 * Union of all PQAccountService action types.
 */
export type PQAccountServiceMethodActions =
  | PQAccountServiceAddPQAccountAction
  | PQAccountServiceSetPQ7702KeyRegistrationAction;
