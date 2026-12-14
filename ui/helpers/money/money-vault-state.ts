import BigNumber from 'bignumber.js';
import type { VaultPosition } from '@metamask/money-account-api-data-service';
import { isEqualCaseInsensitive } from '../../../shared/lib/string-utils';

/** Percentage points per unit of a decimal rate. */
const PERCENT = 100;

/** Decimal places the APY percentage is presented to. */
const APY_PERCENT_DP = 1;

export enum MoneyVaultKind {
  Base = 'base',
  Premium = 'premium',
}

export enum MoneyVaultStatus {
  Base = 'base',
  Premium = 'premium',
  Upgrading = 'upgrading',
  Downgrading = 'downgrading',
}

export type MoneyVaultState = {
  /** Which vault holds the funds being shown right now. */
  currentVault: MoneyVaultKind;
  /** Transition-aware vault status for UI badges, pills, and tooltips. */
  status: MoneyVaultStatus;
  /** Effective APY as a decimal (e.g. `0.07` for 7%), or `undefined` if unavailable. */
  effectiveApyDecimal: number | undefined;
  /** Whether the effective APY depends on the base vault APY. */
  usesBaseApy: boolean;
};

export type GetMoneyVaultStateInput = {
  isEntitled: boolean;
  positions: VaultPosition[] | undefined;
  positionsUnavailable?: boolean;
  baseVaultAddress?: string;
  premiumVaultAddress?: string;
  baseApyDecimal: number | undefined;
  premiumApyDecimal: number | undefined;
};

/* eslint-disable @typescript-eslint/naming-convention */
type VaultLike = {
  vault_address?: string;
  vault_key?: string;
};
/* eslint-enable @typescript-eslint/naming-convention */

/**
 * Parses a decimal APY string from the Money API into a finite number.
 *
 * @param value - Raw APY string (e.g. `"0.0663"`).
 * @returns Finite decimal APY, or `undefined` if missing or malformed.
 */
export function parseCurrentApy(value: string | undefined): number | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }
  try {
    const apy = new BigNumber(value);
    return apy.isNaN() || !apy.isFinite() ? undefined : apy.toNumber();
  } catch {
    // `bignumber.js@4` throws on a malformed string rather than returning NaN.
    return undefined;
  }
}

/**
 * Converts a decimal APY (e.g. `0.0663`) to a 1-decimal-place percentage (`6.6`).
 *
 * @param apyDecimal - Decimal APY rate.
 * @returns Rounded percentage number, or `undefined`.
 */
export function toApyPercent(
  apyDecimal: number | undefined,
): number | undefined {
  if (apyDecimal === undefined || !Number.isFinite(apyDecimal)) {
    return undefined;
  }
  // `.toString()` because `bignumber.js@4` throws on a *number* argument
  // with more than 15 significant digits. `round(dp, rm)` because `dp()` in v4
  // is a getter that ignores arguments.
  return new BigNumber(apyDecimal.toString())
    .times(PERCENT)
    .round(APY_PERCENT_DP, BigNumber.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Formats a rounded APY percentage for display (e.g. `"6.6%"`).
 *
 * @param apyPercent - Rounded percentage number.
 * @returns Formatted string, or `undefined`.
 */
export function formatApyPercent(
  apyPercent: number | undefined,
): string | undefined {
  return apyPercent === undefined ? undefined : `${apyPercent}%`;
}

/**
 * Matches a vault record against a configured address (preferred) or `vault_key`.
 *
 * @param vault - Vault or position entry.
 * @param vaultAddress - Configured boringVault address.
 * @param vaultKey - Fallback vault key (`'standard'` or `'premium'`).
 * @returns Whether the entry matches.
 */
export function matchesVault(
  vault: VaultLike,
  vaultAddress: string | undefined,
  vaultKey: 'standard' | 'premium',
): boolean {
  if (vaultAddress && vault.vault_address) {
    return isEqualCaseInsensitive(vault.vault_address, vaultAddress);
  }
  return vault.vault_key === vaultKey;
}

/**
 * Finds a vault or position entry, preferring an exact configured address match
 * over the `vault_key` fallback.
 *
 * @param vaults - List of vaults or positions.
 * @param vaultAddress - Configured boringVault address.
 * @param vaultKey - Fallback vault key (`'standard'` or `'premium'`).
 * @returns Matching entry, or `undefined`.
 */
export function findVault<TVault extends VaultLike>(
  vaults: readonly TVault[] | undefined,
  vaultAddress: string | undefined,
  vaultKey: 'standard' | 'premium',
): TVault | undefined {
  if (!vaults?.length) {
    return undefined;
  }
  if (vaultAddress) {
    const byAddress = vaults.find(
      (vault) =>
        vault.vault_address &&
        isEqualCaseInsensitive(vault.vault_address, vaultAddress),
    );
    if (byAddress) {
      return byAddress;
    }
  }
  return vaults.find((vault) => vault.vault_key === vaultKey);
}

function hasPositiveUsd(value: string | undefined): boolean {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0;
}

/**
 * Checks whether positions hold positive USD in the base or premium vault.
 *
 * @param input - Positions payload and configured vault addresses.
 * @param input.positions - Current Money vault positions from `FETCH_POSITIONS`.
 * @param input.baseVaultAddress - Configured standard boringVault address.
 * @param input.premiumVaultAddress - Configured premium boringVault address.
 * @returns Flags indicating presence in each vault.
 */
export function getVaultPresence({
  positions,
  baseVaultAddress,
  premiumVaultAddress,
}: Pick<
  GetMoneyVaultStateInput,
  'positions' | 'baseVaultAddress' | 'premiumVaultAddress'
>): { inBase: boolean; inPremium: boolean } {
  let inBase = false;
  let inPremium = false;

  for (const position of positions ?? []) {
    if (!hasPositiveUsd(position.current_value_usd)) {
      continue;
    }
    if (matchesVault(position, premiumVaultAddress, 'premium')) {
      inPremium = true;
    } else if (matchesVault(position, baseVaultAddress, 'standard')) {
      inBase = true;
    }
  }

  return { inBase, inPremium };
}

/**
 * Reconciles subscriber entitlement with live vault positions to derive the
 * authoritative vault status and effective APY.
 *
 * CHOMP migrates funds atomically between vaults, so funds in the target vault
 * mean migration is done even if a stale source-vault row remains in positions.
 *
 * @param input - Entitlement, positions, vault addresses, and base/premium APYs.
 * @param input.isEntitled - Whether the user has the `premiumApy` entitlement.
 * @param input.positions - Current Money vault positions from `FETCH_POSITIONS`.
 * @param input.positionsUnavailable - True when positions have not loaded yet.
 * @param input.baseVaultAddress - Configured standard boringVault address.
 * @param input.premiumVaultAddress - Configured premium boringVault address.
 * @param input.baseApyDecimal - Base vault APY as a decimal.
 * @param input.premiumApyDecimal - Premium vault APY as a decimal.
 * @returns Derived vault status and effective APY.
 */
export function getMoneyVaultState({
  isEntitled,
  positions,
  positionsUnavailable = false,
  baseVaultAddress,
  premiumVaultAddress,
  baseApyDecimal,
  premiumApyDecimal,
}: GetMoneyVaultStateInput): MoneyVaultState {
  if (positionsUnavailable || positions === undefined) {
    return isEntitled
      ? {
          currentVault: MoneyVaultKind.Premium,
          status: MoneyVaultStatus.Premium,
          effectiveApyDecimal: premiumApyDecimal,
          usesBaseApy: false,
        }
      : {
          currentVault: MoneyVaultKind.Base,
          status: MoneyVaultStatus.Base,
          effectiveApyDecimal: baseApyDecimal,
          usesBaseApy: true,
        };
  }

  const { inBase, inPremium } = getVaultPresence({
    positions,
    baseVaultAddress,
    premiumVaultAddress,
  });

  if (isEntitled) {
    if (inBase && !inPremium) {
      return {
        currentVault: MoneyVaultKind.Base,
        status: MoneyVaultStatus.Upgrading,
        effectiveApyDecimal: baseApyDecimal,
        usesBaseApy: true,
      };
    }

    return {
      currentVault: MoneyVaultKind.Premium,
      status: MoneyVaultStatus.Premium,
      effectiveApyDecimal: premiumApyDecimal,
      usesBaseApy: false,
    };
  }

  if (inPremium && !inBase) {
    return {
      currentVault: MoneyVaultKind.Premium,
      status: MoneyVaultStatus.Downgrading,
      effectiveApyDecimal: premiumApyDecimal,
      usesBaseApy: false,
    };
  }

  return {
    currentVault: MoneyVaultKind.Base,
    status: MoneyVaultStatus.Base,
    effectiveApyDecimal: baseApyDecimal,
    usesBaseApy: true,
  };
}
