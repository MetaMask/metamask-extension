import LatticeKeyring from 'eth-lattice-keyring';

/**
 * Wraps a transaction so that the legacy `_type` field resolves to `type`.
 *
 * `eth-lattice-keyring` bundles `@ethereumjs/tx` 4.x and reads `tx._type` to
 * tell legacy, EIP-2930 and EIP-1559 transactions apart. Transactions built
 * with `@ethereumjs/tx` 10 only expose `type`, so without this the keyring
 * treats every transaction as legacy: it double-encodes the payload it sends
 * to the device and then fails to rebuild the signed transaction.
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
 * The Lattice keyring, adjusted to sign transactions built with
 * `@ethereumjs/tx` 10.
 */
export class LatticeKeyringCompat extends LatticeKeyring {
  static type: string;

  async signTransaction(
    address: string,
    tx: Parameters<LatticeKeyring['signTransaction']>[1],
  ): ReturnType<LatticeKeyring['signTransaction']> {
    return await super.signTransaction(address, withLegacyTxType(tx));
  }
}

LatticeKeyringCompat.type = LatticeKeyring.type;
