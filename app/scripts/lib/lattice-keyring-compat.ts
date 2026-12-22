import LatticeKeyring from 'eth-lattice-keyring';

type DeviceSignature = {
  r?: Uint8Array;
  s?: Uint8Array;
  v?: Uint8Array | number | bigint | string;
};

type DeviceSession = {
  sign: (...args: unknown[]) => Promise<{ sig?: DeviceSignature } | undefined>;
};

/** The parts of an `@ethereumjs/tx` 10 transaction used to attach a signature. */
type SignableTransaction = {
  type: number;
  common: { chainId(): bigint };
  addSignature(
    v: bigint,
    r: Uint8Array,
    s: Uint8Array,
    convertV?: boolean,
  ): SignableTransaction;
  getSenderAddress(): { toString(): string };
};

type LatticeKeyringInternals = {
  sdkSession: DeviceSession | null | undefined;
  _accountIdxInCurrentWallet(address: string): Promise<number | null>;
};

/**
 * Thrown from the wrapped device `sign` call, after the device has signed, to
 * stop the keyring before it rebuilds the transaction with its own copy of
 * `@ethereumjs/tx` 4.x.
 */
class DeviceSignatureCaptured extends Error {}

/**
 * Wraps a transaction so that the legacy `_type` field resolves to `type`.
 *
 * `eth-lattice-keyring` bundles `@ethereumjs/tx` 4.x and reads `tx._type` to
 * tell legacy, EIP-2930 and EIP-1559 transactions apart. Transactions built
 * with `@ethereumjs/tx` 10 only expose `type`, so without this the keyring
 * treats every transaction as legacy and sends the device a payload that does
 * not match the unsigned transaction.
 *
 * @param tx - The transaction passed to the keyring.
 * @returns A view of the transaction that also exposes `_type`.
 */
export function withLegacyTxType<TransactionType extends object>(
  tx: TransactionType,
): TransactionType {
  if (!('type' in tx) || '_type' in tx) {
    return tx;
  }

  return new Proxy(tx, {
    get(target, property) {
      if (property === '_type') {
        return (target as { type?: unknown }).type;
      }

      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/**
 * Converts the `v` value returned by the device to a bigint.
 *
 * @param value - The value as returned by the device.
 * @returns The value as a bigint.
 */
function toBigInt(value: NonNullable<DeviceSignature['v']>): bigint {
  if (typeof value === 'bigint') {
    return value;
  }

  if (typeof value === 'number') {
    return BigInt(value);
  }

  if (typeof value === 'string') {
    const hex = value.startsWith('0x') ? value.slice(2) : value;
    return BigInt(`0x${hex || '0'}`);
  }

  const hex = Array.from(value, (byte) => byte.toString(16).padStart(2, '0'));
  return BigInt(`0x${hex.join('') || '0'}`);
}

/**
 * Lists the `v` values that could belong to the signature, most likely first.
 *
 * @param tx - The unsigned transaction.
 * @param deviceV - The `v` value returned by the device, if any.
 * @returns The candidate `v` values.
 */
function getCandidateVValues(
  tx: SignableTransaction,
  deviceV: bigint | undefined,
): bigint[] {
  const candidates: bigint[] = [];

  if (tx.type === 0) {
    const chainId = tx.common.chainId();

    if (deviceV !== undefined) {
      candidates.push(deviceV);
    }

    candidates.push(
      chainId * BigInt(2) + BigInt(35),
      chainId * BigInt(2) + BigInt(36),
      BigInt(27),
      BigInt(28),
    );
  } else {
    if (deviceV !== undefined) {
      candidates.push(deviceV >= BigInt(27) ? deviceV - BigInt(27) : deviceV);
    }

    candidates.push(BigInt(0), BigInt(1));
  }

  return [...new Set(candidates)];
}

/**
 * Attaches the signature returned by the device to the original transaction,
 * so the result is a `@ethereumjs/tx` 10 transaction like the ones the other
 * keyrings return.
 *
 * The recovery value is picked by checking which one recovers the signing
 * account, so it does not depend on the format of the `v` the device returns.
 *
 * @param tx - The unsigned transaction.
 * @param address - The address of the account that signed.
 * @param signature - The signature returned by the device.
 * @returns The signed transaction.
 */
export function buildSignedTransaction(
  tx: SignableTransaction,
  address: string,
  signature: DeviceSignature,
): SignableTransaction {
  const { r, s } = signature;

  if (!r || !s) {
    throw new Error('No signature returned.');
  }

  const deviceV = signature.v === undefined ? undefined : toBigInt(signature.v);

  for (const v of getCandidateVValues(tx, deviceV)) {
    try {
      const signed = tx.addSignature(v, r, s);

      if (
        signed.getSenderAddress().toString().toLowerCase() ===
        address.toLowerCase()
      ) {
        return signed;
      }
    } catch {
      // Not a valid signature for this transaction, try the next value.
    }
  }

  throw new Error(
    'The signature returned by the Lattice does not match the selected account.',
  );
}

/**
 * The Lattice keyring, adjusted to sign transactions built with
 * `@ethereumjs/tx` 10.
 *
 * The keyring sends the unsigned transaction to the device and then rebuilds
 * the signed result with its own copy of `@ethereumjs/tx` 4.x. That result is
 * not usable here: its fields are `@ethereumjs/util` 8 types that tx 10 rejects,
 * and the rebuild fails for contract deployments with a tx 10 `Common`. So the
 * signature is taken from the device response and attached to the original
 * transaction instead.
 */
export class LatticeKeyringCompat extends LatticeKeyring {
  static type: string;

  async signTransaction(address: string, tx: object): Promise<unknown> {
    const internals = this as unknown as LatticeKeyringInternals;
    let session = internals.sdkSession;
    let signature: DeviceSignature | undefined;

    // The keyring creates and replaces `sdkSession` while it unlocks, so the
    // session cannot be wrapped up front. Wrap whichever one is current.
    Object.defineProperty(internals, 'sdkSession', {
      configurable: true,
      enumerable: true,
      get: () =>
        session
          ? new Proxy(session, {
              get(target, property) {
                if (property === 'sign') {
                  return async (...args: unknown[]) => {
                    const response = await target.sign(...args);
                    signature = response?.sig;
                    throw new DeviceSignatureCaptured();
                  };
                }

                const value = Reflect.get(target, property, target);
                return typeof value === 'function' ? value.bind(target) : value;
              },
            })
          : session,
      set: (value) => {
        session = value;
      },
    });

    try {
      return await super.signTransaction(address, withLegacyTxType(tx));
    } catch (error) {
      if (!(error instanceof DeviceSignatureCaptured)) {
        throw error;
      }
    } finally {
      Object.defineProperty(internals, 'sdkSession', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: session,
      });
    }

    if (!signature) {
      throw new Error('No signature returned.');
    }

    // The keyring runs this check after signing, so run it here as well.
    if ((await internals._accountIdxInCurrentWallet(address)) === null) {
      throw new Error(
        'Wrong account. Please change your Lattice wallet or switch to an account on your current active wallet.',
      );
    }

    return buildSignedTransaction(
      tx as SignableTransaction,
      address,
      signature,
    );
  }
}

LatticeKeyringCompat.type = LatticeKeyring.type;
