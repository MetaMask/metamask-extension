/* eslint-disable @typescript-eslint/naming-convention */
import type { VaultPosition } from '@metamask/money-account-api-data-service';
import {
  PAYMENT_TYPES,
  type SubscriptionPaymentMethod,
} from '@metamask/subscription-controller';
import {
  findVault,
  formatApyPercent,
  getMoneyVaultState,
  MoneyVaultKind,
  MoneyVaultStatus,
  parseCurrentApy,
  readVaultAddress,
  toApyPercent,
} from './money-vault-state';

const BASE_VAULT_ADDRESS = '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae';
const PREMIUM_VAULT_ADDRESS = '0x1111111111111111111111111111111111111111';

function makePosition(
  overrides: Partial<VaultPosition> &
    Pick<VaultPosition, 'vault_key' | 'current_value_usd'>,
): VaultPosition {
  return {
    vault_address:
      overrides.vault_key === 'premium'
        ? PREMIUM_VAULT_ADDRESS
        : BASE_VAULT_ADDRESS,
    current_apy: overrides.vault_key === 'premium' ? '0.09' : '0.04',
    ...overrides,
  } as VaultPosition;
}

describe('money-vault-state helpers', () => {
  describe('parseCurrentApy / toApyPercent / formatApyPercent', () => {
    it('parses valid APY strings and handles >15-sig-fig floats in bignumber.js@4', () => {
      const parsed = parseCurrentApy('0.06632893279913232');
      expect(parsed).toBe(0.06632893279913232);
      expect(toApyPercent(parsed)).toBe(6.6);
      expect(formatApyPercent(toApyPercent(parsed))).toBe('6.6%');
    });

    it('returns undefined for malformed, empty, or non-finite values', () => {
      expect(parseCurrentApy(undefined)).toBeUndefined();
      expect(parseCurrentApy('')).toBeUndefined();
      expect(parseCurrentApy('not-a-number')).toBeUndefined();
      expect(parseCurrentApy('Infinity')).toBeUndefined();
      expect(toApyPercent(undefined)).toBeUndefined();
      expect(toApyPercent(Number.NaN)).toBeUndefined();
      expect(formatApyPercent(undefined)).toBeUndefined();
    });
  });

  describe('findVault', () => {
    it('prefers configured vault address (case-insensitive) over vault_key', () => {
      const byKey = makePosition({
        vault_key: 'premium',
        vault_address: '0x2222222222222222222222222222222222222222',
        current_value_usd: '10',
        current_apy: '0.05',
      });
      const byAddress = makePosition({
        vault_key: 'standard',
        vault_address: PREMIUM_VAULT_ADDRESS.toLowerCase(),
        current_value_usd: '20',
        current_apy: '0.09',
      });

      expect(
        findVault([byKey, byAddress], PREMIUM_VAULT_ADDRESS, 'premium'),
      ).toBe(byAddress);
    });

    it('falls back to vault_key when address is not configured or not found', () => {
      const premium = makePosition({
        vault_key: 'premium',
        current_value_usd: '10',
      });
      expect(findVault([premium], undefined, 'premium')).toBe(premium);
    });
  });

  describe('readVaultAddress', () => {
    it('returns tokenAddress for crypto payment methods', () => {
      const method = {
        type: PAYMENT_TYPES.byCrypto,
        crypto: { tokenAddress: PREMIUM_VAULT_ADDRESS },
      } as unknown as SubscriptionPaymentMethod;
      expect(readVaultAddress(method)).toBe(PREMIUM_VAULT_ADDRESS);
    });

    it('returns undefined for card or missing payment methods', () => {
      expect(readVaultAddress(undefined)).toBeUndefined();
      expect(
        readVaultAddress({
          type: PAYMENT_TYPES.byCard,
        } as unknown as SubscriptionPaymentMethod),
      ).toBeUndefined();
    });
  });

  describe('getMoneyVaultState', () => {
    const baseInput = {
      baseVaultAddress: BASE_VAULT_ADDRESS,
      premiumVaultAddress: PREMIUM_VAULT_ADDRESS,
      baseApyDecimal: 0.04,
      premiumApyDecimal: 0.09,
    };

    it('falls back to entitlement when positions are unavailable or undefined', () => {
      expect(
        getMoneyVaultState({
          ...baseInput,
          isEntitled: true,
          positions: undefined,
        }),
      ).toStrictEqual({
        currentVault: MoneyVaultKind.Premium,
        status: MoneyVaultStatus.Premium,
        effectiveApyDecimal: 0.09,
        usesBaseApy: false,
      });

      expect(
        getMoneyVaultState({
          ...baseInput,
          isEntitled: false,
          positions: [
            makePosition({ vault_key: 'premium', current_value_usd: '100' }),
          ],
          positionsUnavailable: true,
        }),
      ).toStrictEqual({
        currentVault: MoneyVaultKind.Base,
        status: MoneyVaultStatus.Base,
        effectiveApyDecimal: 0.04,
        usesBaseApy: true,
      });
    });

    it('returns Base when non-entitled and no premium funds', () => {
      expect(
        getMoneyVaultState({
          ...baseInput,
          isEntitled: false,
          positions: [
            makePosition({ vault_key: 'standard', current_value_usd: '100' }),
          ],
        }),
      ).toStrictEqual({
        currentVault: MoneyVaultKind.Base,
        status: MoneyVaultStatus.Base,
        effectiveApyDecimal: 0.04,
        usesBaseApy: true,
      });
    });

    it('returns Premium when entitled and no base funds remain', () => {
      expect(
        getMoneyVaultState({
          ...baseInput,
          isEntitled: true,
          positions: [
            makePosition({ vault_key: 'premium', current_value_usd: '100' }),
          ],
        }),
      ).toStrictEqual({
        currentVault: MoneyVaultKind.Premium,
        status: MoneyVaultStatus.Premium,
        effectiveApyDecimal: 0.09,
        usesBaseApy: false,
      });
    });

    it('returns Upgrading with base APY when entitled and funds are still in base vault', () => {
      expect(
        getMoneyVaultState({
          ...baseInput,
          isEntitled: true,
          positions: [
            makePosition({ vault_key: 'standard', current_value_usd: '100' }),
          ],
        }),
      ).toStrictEqual({
        currentVault: MoneyVaultKind.Base,
        status: MoneyVaultStatus.Upgrading,
        effectiveApyDecimal: 0.04,
        usesBaseApy: true,
      });
    });

    it('returns Downgrading with premium APY when non-entitled and funds remain in premium vault', () => {
      expect(
        getMoneyVaultState({
          ...baseInput,
          isEntitled: false,
          positions: [
            makePosition({ vault_key: 'premium', current_value_usd: '100' }),
          ],
        }),
      ).toStrictEqual({
        currentVault: MoneyVaultKind.Premium,
        status: MoneyVaultStatus.Downgrading,
        effectiveApyDecimal: 0.09,
        usesBaseApy: false,
      });
    });

    it('computes USD-weighted APY when funds are split across both vaults', () => {
      const upgrading = getMoneyVaultState({
        ...baseInput,
        isEntitled: true,
        positions: [
          makePosition({ vault_key: 'standard', current_value_usd: '25' }),
          makePosition({ vault_key: 'premium', current_value_usd: '75' }),
        ],
      });
      expect(upgrading.status).toBe(MoneyVaultStatus.Upgrading);
      expect(upgrading.usesBaseApy).toBe(true);
      expect(upgrading.effectiveApyDecimal).toBeCloseTo(0.0775, 6);

      const downgrading = getMoneyVaultState({
        ...baseInput,
        isEntitled: false,
        positions: [
          makePosition({ vault_key: 'standard', current_value_usd: '50' }),
          makePosition({ vault_key: 'premium', current_value_usd: '50' }),
        ],
      });
      expect(downgrading.status).toBe(MoneyVaultStatus.Downgrading);
      expect(downgrading.usesBaseApy).toBe(true);
      expect(downgrading.effectiveApyDecimal).toBeCloseTo(0.065, 6);
    });

    it('returns undefined effective APY for split funds if either leg APY is missing', () => {
      const result = getMoneyVaultState({
        ...baseInput,
        premiumApyDecimal: undefined,
        isEntitled: true,
        positions: [
          makePosition({ vault_key: 'standard', current_value_usd: '25' }),
          makePosition({ vault_key: 'premium', current_value_usd: '75' }),
        ],
      });
      expect(result.status).toBe(MoneyVaultStatus.Upgrading);
      expect(result.effectiveApyDecimal).toBeUndefined();
    });
  });
});
