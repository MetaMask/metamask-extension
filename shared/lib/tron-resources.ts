import type { Balance, CaipAssetId } from '@metamask/keyring-api';
import type { CaipChainId } from '@metamask/utils';
import type { Json } from '@metamask/type-utils';
import type { AssetBalance } from '@metamask/assets-controller';
import { TRON_SPECIAL_ASSET_CAIP_TYPES } from '../constants/multichain/assets';

/**
 * The CAIP asset type of Tron's native asset (TRX), used to locate the TRX
 * balance entry whose metadata carries energy and bandwidth data.
 */
const TRON_NATIVE_ASSET_TYPE = 'slip44:195';

/**
 * A Tron resource quantity. `null` means the value is not available (missing,
 * explicitly null or malformed in the source data) and must never be treated
 * as a real zero.
 */
export type TronResourceValues = {
  current: number | null;
  max: number | null;
};

/**
 * A snapshot of Tron energy and bandwidth data for one account on one Tron
 * chain.
 */
export type TronResourcesSnapshot = {
  energy: TronResourceValues;
  bandwidth: TronResourceValues;
};

/**
 * Parses a raw Tron resource value into a finite number.
 * Returns `null` for null, undefined, empty strings and anything that is not
 * a finite number, so callers can distinguish "unavailable" from a real zero.
 *
 * @param raw - The raw value from balance metadata or a balance amount.
 * @returns The parsed finite number, or null when unavailable.
 */
export function parseTronResourceValue(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }

  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return null;
}

function asRecord(value: unknown): Record<string, Json> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, Json>)
    : null;
}

/**
 * Extracts Tron energy and bandwidth data from the metadata of the TRX
 * native balance entry, using the structure:
 * `metadata.bandwidth.{limit,available}` and `metadata.energy.{limit,available}`.
 *
 * @param metadata - The `metadata` field of the TRX balance entry, if any.
 * @returns A snapshot when an energy or bandwidth metadata section is present,
 * otherwise null (the metadata path is not in use for this balance).
 */
export function getTronResourcesFromMetadata(
  metadata: unknown,
): TronResourcesSnapshot | null {
  const record = asRecord(metadata);
  if (!record) {
    return null;
  }

  const energy = asRecord(record.energy);
  const bandwidth = asRecord(record.bandwidth);

  if (!energy && !bandwidth) {
    return null;
  }

  return {
    energy: {
      current: parseTronResourceValue(energy?.available),
      max: parseTronResourceValue(energy?.limit),
    },
    bandwidth: {
      current: parseTronResourceValue(bandwidth?.available),
      max: parseTronResourceValue(bandwidth?.limit),
    },
  };
}

/**
 * Flattens TRX balance metadata into special-asset CAIP-19 amount entries.
 * Only `available` (current) values are emitted; missing or malformed values
 * are omitted so legacy special-asset balances can fill them in.
 *
 * @param assetBalance - The TRX native balance entry, if any.
 * @param chainId - The CAIP chain ID of the Tron network.
 * @returns Amounts keyed by `${chainId}/slip44:energy` and
 * `${chainId}/slip44:bandwidth`.
 */
export const getTronResourceAmountsFromMetadata = (
  assetBalance: AssetBalance | undefined,
  chainId: CaipChainId,
): Record<CaipAssetId, string> => {
  const metadata =
    assetBalance && 'metadata' in assetBalance
      ? assetBalance.metadata
      : undefined;
  const snapshot = getTronResourcesFromMetadata(metadata);
  if (!snapshot) {
    return {};
  }

  const amounts: Record<string, string> = {};
  if (snapshot.energy.current !== null) {
    amounts[`${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.ENERGY}`] = String(
      snapshot.energy.current,
    );
  }
  if (snapshot.bandwidth.current !== null) {
    amounts[`${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.BANDWIDTH}`] = String(
      snapshot.bandwidth.current,
    );
  }
  return amounts as Record<CaipAssetId, string>;
};

/**
 * Extracts Tron energy and bandwidth data from the Tron special assets
 * emitted as individual balance entries (legacy data path).
 *
 * @param balances - The balance entries for one account, keyed by CAIP asset
 * ID.
 * @param chainId - The CAIP chain ID of the Tron network.
 * @returns A snapshot; fields without a corresponding balance entry are null.
 */
export function getTronResourcesFromSpecialAssetBalances(
  balances: Record<CaipAssetId, Balance>,
  chainId: CaipChainId,
): TronResourcesSnapshot {
  const getAmountForCaipType = (caipType: string): number | null => {
    const assetId = `${chainId}/${caipType}` as CaipAssetId;
    return parseTronResourceValue(balances?.[assetId]?.amount);
  };

  return {
    energy: {
      current: getAmountForCaipType(TRON_SPECIAL_ASSET_CAIP_TYPES.ENERGY),
      max: getAmountForCaipType(TRON_SPECIAL_ASSET_CAIP_TYPES.MAXIMUM_ENERGY),
    },
    bandwidth: {
      current: getAmountForCaipType(TRON_SPECIAL_ASSET_CAIP_TYPES.BANDWIDTH),
      max: getAmountForCaipType(
        TRON_SPECIAL_ASSET_CAIP_TYPES.MAXIMUM_BANDWIDTH,
      ),
    },
  };
}

/**
 * Whether any Tron resource special-asset balance entry exists for the given
 * chain, i.e. whether the legacy data path has delivered any data at all.
 *
 * @param balances - The balance entries for one account, keyed by CAIP asset
 * ID.
 * @param chainId - The CAIP chain ID of the Tron network.
 * @returns True when at least one resource special-asset entry exists.
 */
export function hasTronSpecialAssetBalances(
  balances: Record<CaipAssetId, Balance>,
  chainId: CaipChainId,
): boolean {
  return [
    TRON_SPECIAL_ASSET_CAIP_TYPES.ENERGY,
    TRON_SPECIAL_ASSET_CAIP_TYPES.MAXIMUM_ENERGY,
    TRON_SPECIAL_ASSET_CAIP_TYPES.BANDWIDTH,
    TRON_SPECIAL_ASSET_CAIP_TYPES.MAXIMUM_BANDWIDTH,
  ].some((caipType) => {
    const assetId = `${chainId}/${caipType}` as CaipAssetId;
    return Boolean(balances?.[assetId]);
  });
}

/**
 * The CAIP asset ID of the TRX native asset on the given Tron chain.
 *
 * @param chainId - The CAIP chain ID of the Tron network.
 * @returns The TRX native asset ID.
 */
export function getTronNativeAssetId(chainId: CaipChainId): CaipAssetId {
  return `${chainId}/${TRON_NATIVE_ASSET_TYPE}` as CaipAssetId;
}
