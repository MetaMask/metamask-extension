import { Messenger } from '@metamask/messenger';
import type {
  AccountsControllerGetAccountByAddressAction,
  AccountsControllerSetSelectedAccountAction,
} from '@metamask/accounts-controller';
import type {
  KeyringControllerAddNewKeyringAction,
  KeyringControllerGetKeyringsByTypeAction,
  KeyringControllerGetSigningPublicKeyAction,
  KeyringControllerWithKeyringAction,
} from '@metamask/keyring-controller';
import type {
  NetworkControllerGetNetworkClientByIdAction,
  NetworkControllerGetStateAction,
} from '@metamask/network-controller';
import type {
  TransactionControllerGetPQAccountDeployParamsAction,
  TransactionControllerGetPQKeyringTypesAction,
  TransactionControllerGetStateAction,
  TransactionControllerSetPQRegistrationAction,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import type { LegacyBackgroundApiServiceAddTransactionAction } from './legacy-background-api-service-method-action-types';
import type { PQAccountServiceMethodActions } from './pq-account-service-method-action-types';

export const SERVICE_NAME = 'PQAccountService';

const MESSENGER_EXPOSED_METHODS = [
  'addPQAccount',
  'setPQ7702KeyRegistration',
] as const;

type AllowedActions =
  | AccountsControllerGetAccountByAddressAction
  | AccountsControllerSetSelectedAccountAction
  | KeyringControllerAddNewKeyringAction
  | KeyringControllerGetKeyringsByTypeAction
  | KeyringControllerGetSigningPublicKeyAction
  | KeyringControllerWithKeyringAction
  | LegacyBackgroundApiServiceAddTransactionAction
  | NetworkControllerGetNetworkClientByIdAction
  | NetworkControllerGetStateAction
  | TransactionControllerGetPQAccountDeployParamsAction
  | TransactionControllerGetPQKeyringTypesAction
  | TransactionControllerGetStateAction
  | TransactionControllerSetPQRegistrationAction;

/**
 * The messenger for the PQAccountService.
 */
export type PQAccountServiceMessenger = Messenger<
  typeof SERVICE_NAME,
  PQAccountServiceMethodActions | AllowedActions,
  never
>;

/**
 * EXPERIMENTAL. Creates post-quantum accounts, and registers post-quantum keys
 * with EIP-7702 upgrades, creating the post-quantum keyrings they need.
 */
export class PQAccountService {
  readonly name = SERVICE_NAME;

  readonly #messenger: PQAccountServiceMessenger;

  /**
   * @param options - Options.
   * @param options.messenger - Messenger of the service.
   */
  constructor({ messenger }: { messenger: PQAccountServiceMessenger }) {
    this.#messenger = messenger;

    this.#messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );
  }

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
  async addPQAccount(
    requestedKeyringType?: string,
    deployFrom?: Hex,
  ): Promise<{ address: Hex; deployTransactionId?: string }> {
    const networkClientId = this.#getSelectedNetworkClientId();

    const { chainId } = this.#messenger.call(
      'NetworkController:getNetworkClientById',
      networkClientId,
    ).configuration;

    const keyringType = await this.#getSupportedPQKeyringType(
      chainId,
      requestedKeyringType,
      true,
    );

    await this.#getOrCreatePQKeyring(keyringType);

    const [address] = (await this.#messenger.call(
      'KeyringController:withKeyring',
      { type: keyringType },
      async ({ keyring }) => await keyring.addAccounts(1),
    )) as Hex[];

    const account = this.#messenger.call(
      'AccountsController:getAccountByAddress',
      address,
    );

    if (account) {
      this.#messenger.call('AccountsController:setSelectedAccount', account.id);
    }

    const deployTransactionId = deployFrom
      ? await this.#addPQAccountDeployTransaction({
          address,
          from: deployFrom,
          keyringType,
          networkClientId,
        })
      : undefined;

    return { address, deployTransactionId };
  }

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
  async setPQ7702KeyRegistration(
    transactionId: string,
    enabled: boolean,
    disableECDSA = false,
    requestedKeyringType?: string,
  ): Promise<void> {
    const { transactions } = this.#messenger.call(
      'TransactionController:getState',
    );

    const transactionMeta = transactions.find((tx) => tx.id === transactionId);

    if (!transactionMeta) {
      throw new Error(`Transaction with ID ${transactionId} not found.`);
    }

    const keyringType = enabled
      ? await this.#getSupportedPQKeyringType(
          transactionMeta.chainId,
          requestedKeyringType,
        )
      : undefined;

    if (keyringType) {
      await this.#getOrCreatePQKeyring(keyringType);
    }

    await this.#messenger.call('TransactionController:setPQRegistration', {
      disableECDSA,
      keyringType,
      transactionId,
    });
  }

  /**
   * Add a transaction deploying a post-quantum account, sent and paid by
   * another account, for the user to confirm.
   *
   * @param request - Request.
   * @param request.address - Address of the post-quantum account.
   * @param request.from - Account sending the transaction.
   * @param request.keyringType - Type of the keyring holding its key.
   * @param request.networkClientId - ID of the network client to deploy on.
   * @returns The transaction ID.
   */
  async #addPQAccountDeployTransaction({
    address,
    from,
    keyringType,
    networkClientId,
  }: {
    address: Hex;
    from: Hex;
    keyringType: string;
    networkClientId: string;
  }): Promise<string> {
    const publicKey = await this.#messenger.call(
      'KeyringController:getSigningPublicKey',
      {
        from: address,
        keyringType,
      },
    );

    const { data, to } = this.#messenger.call(
      'TransactionController:getPQAccountDeployParams',
      {
        keyringType,
        publicKey,
      },
    );

    const { id } = await this.#messenger.call(
      'LegacyBackgroundApiService:addTransaction',
      { data, from, to, value: '0x0' },
      { networkClientId },
    );

    return id;
  }

  /**
   * Create a post-quantum keyring if missing. The keyring controller adds the
   * root secret of every SRP to it.
   *
   * @param keyringType - Keyring type.
   */
  async #getOrCreatePQKeyring(keyringType: string): Promise<void> {
    if (
      this.#messenger.call('KeyringController:getKeyringsByType', keyringType)
        .length > 0
    ) {
      return;
    }

    await this.#messenger.call('KeyringController:addNewKeyring', keyringType);
  }

  /**
   * Get the ID of the selected network client.
   *
   * @returns Network client ID.
   */
  #getSelectedNetworkClientId(): string {
    return this.#messenger.call('NetworkController:getState')
      .selectedNetworkClientId;
  }

  /**
   * Get a post-quantum keyring type supported on a chain.
   *
   * @param chainId - Chain ID.
   * @param keyringType - Requested keyring type, if any.
   * @param isAccount - Whether the keyring is of a post-quantum account,
   * rather than of a key registered by an upgrade.
   * @returns The requested keyring type, or the first supported one.
   * @throws If the keyring type is not supported on the chain.
   */
  async #getSupportedPQKeyringType(
    chainId: Hex,
    keyringType?: string,
    isAccount = false,
  ): Promise<string> {
    const supported = await this.#messenger.call(
      'TransactionController:getPQKeyringTypes',
      {
        chainId,
        isAccount,
      },
    );
    const supportedKeyringType = keyringType ?? supported[0];

    if (!supportedKeyringType || !supported.includes(supportedKeyringType)) {
      throw new Error('PQ algorithm not supported on this network');
    }

    return supportedKeyringType;
  }
}
