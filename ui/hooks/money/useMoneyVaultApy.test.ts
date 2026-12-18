/* eslint-disable @typescript-eslint/naming-convention -- API fixtures use snake_case */
import { it } from '@jest/globals';
import type {
  VaultSummary,
  VaultsResponse,
} from '@metamask/money-account-api-data-service';
import { useQuery } from '@metamask/react-data-query';
import {
  MoneyAccountFeature,
  PRODUCT_TYPES,
} from '@metamask/subscription-controller';
import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import { captureException } from '../../../shared/lib/sentry';
import { MoneyVaultKind } from '../../helpers/money/money-vault-state';
import { resetReportedMoneyQueryErrorsForTests } from '../../helpers/money/report-money-error';
import { useMoneyVaultApy } from './useMoneyVaultApy';

jest.mock('@metamask/react-data-query', () => ({ useQuery: jest.fn() }));
jest.mock('../../../shared/lib/sentry', () => ({
  ...jest.requireActual('../../../shared/lib/sentry'),
  captureException: jest.fn(),
}));

const baseVault: VaultSummary = {
  chain_id: 143,
  vault_address: '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae',
  vault_key: 'standard',
  name: 'Standard',
  asset_symbol: 'mUSD',
  asset_decimals: 6,
  asset_contract_address: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
  current_apy: '0.045',
  as_of_block: 1,
  as_of_timestamp: '2026-01-01T00:00:00Z',
  data_freshness: 'live',
  indexer_lag_seconds: 0,
};
const premiumVault: VaultSummary = {
  ...baseVault,
  name: 'Premium',
  vault_address: '0x1111111111111111111111111111111111111111',
  vault_key: 'premium',
  current_apy: '0.092',
};

function stubCatalog(
  status: 'success' | 'pending' | 'error',
  data?: VaultsResponse,
) {
  jest.mocked(useQuery).mockReturnValue({
    data,
    isLoading: status === 'pending',
    isError: status === 'error',
    isSuccess: status === 'success',
    error: status === 'error' ? new Error('Catalog unavailable') : null,
  } as ReturnType<typeof useQuery>);
}

function renderApy({
  isEntitled = true,
  control = {},
  enabled = true,
  vault,
}: {
  isEntitled?: boolean;
  control?: {
    vaultApyOverride?: number;
    vaultApyFallback?: number;
    premiumVaultApyOverride?: number;
    premiumVaultApyFallback?: number;
  };
  enabled?: boolean;
  vault?: MoneyVaultKind;
} = {}) {
  return renderHookWithProvider(() => useMoneyVaultApy({ enabled, vault }), {
    metamask: {
      productEntitlements: {
        [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
          entitlements: { [MoneyAccountFeature.PremiumApy]: isEntitled },
        },
      },
      remoteFeatureFlags: { earnMoneyVaultApyControl: control },
    },
  });
}

describe('useMoneyVaultApy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetReportedMoneyQueryErrorsForTests();
  });

  it.each<[boolean, string]>([
    [true, '9.2%'],
    [false, '4.5%'],
  ])(
    'reads both catalog rates without an account (entitled: %s)',
    (isEntitled, expected) => {
      stubCatalog('success', { vaults: [baseVault, premiumVault] });
      const { result } = renderApy({ isEntitled });

      expect(result.current).toMatchObject({
        baseApyDecimal: 0.045,
        premiumApyDecimal: 0.092,
        apyPercentFormatted: expected,
        isApyLoading: false,
      });
      expect(useQuery).toHaveBeenCalledTimes(1);
      expect(useQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_VAULTS],
          enabled: true,
        }),
      );
    },
  );

  it('waits for settlement before using a positive premium fallback', () => {
    stubCatalog('pending');
    const { result, rerender } = renderApy({
      control: { premiumVaultApyFallback: 0.08 },
    });
    expect(result.current.apyDecimal).toBeUndefined();
    expect(result.current.isApyLoading).toBe(true);

    stubCatalog('error');
    rerender();
    expect(result.current.apyDecimal).toBe(0.08);
    expect(result.current.isApyLoading).toBe(false);
  });

  it.each(['0', '0.00049', 'invalid'])(
    'replaces unusable live premium APY %s with the positive fallback',
    (rate) => {
      stubCatalog('success', {
        vaults: [{ ...premiumVault, current_apy: rate }],
      });
      expect(
        renderApy({ control: { premiumVaultApyFallback: 0.08 } }).result.current
          .apyPercentFormatted,
      ).toBe('8%');
    },
  );

  it.each([0, 0.00049])(
    'does not use base or a fallback of %s when the catalog has no premium entry',
    (fallback) => {
      stubCatalog('success', { vaults: [baseVault] });
      expect(
        renderApy({ control: { premiumVaultApyFallback: fallback } }).result
          .current.apyDecimal,
      ).toBeUndefined();
    },
  );

  it('leaves an unconfigured, rounded-to-zero premium rate unavailable', () => {
    stubCatalog('success', {
      vaults: [{ ...premiumVault, current_apy: '0.0001' }],
    });
    expect(renderApy().result.current.apyDecimal).toBeUndefined();
  });

  it('honors an explicit zero override over the live rate and fallback, even when disabled', () => {
    stubCatalog('success', { vaults: [premiumVault] });
    expect(
      renderApy({
        enabled: false,
        control: { premiumVaultApyOverride: 0, premiumVaultApyFallback: 0.08 },
      }).result.current.apyPercentFormatted,
    ).toBe('0%');
  });

  it('reports a recurring failure again only after enabled recovery, not after reset or a disabled cache hit', () => {
    stubCatalog('error');
    const active = renderApy();
    expect(captureException).toHaveBeenCalledTimes(1);

    stubCatalog('pending');
    active.rerender();
    stubCatalog('success', { vaults: [] });
    renderApy({ enabled: false });
    stubCatalog('error');
    active.rerender();
    expect(captureException).toHaveBeenCalledTimes(1);

    stubCatalog('success', { vaults: [] });
    active.rerender();
    stubCatalog('error');
    active.rerender();
    expect(captureException).toHaveBeenCalledTimes(2);
  });

  it.each<[boolean, MoneyVaultKind, string]>([
    [true, MoneyVaultKind.Base, '4.5%'],
    [false, MoneyVaultKind.Premium, '9.2%'],
  ])(
    'selects the explicit vault rate over entitlement (entitled: %s, vault: %s)',
    (isEntitled, vault, expected) => {
      stubCatalog('success', { vaults: [baseVault, premiumVault] });
      expect(
        renderApy({ isEntitled, vault }).result.current.apyPercentFormatted,
      ).toBe(expected);
    },
  );

  it('applies base APY precedence: override > live (including 0%) > fallback', () => {
    stubCatalog('success', { vaults: [{ ...baseVault, current_apy: '0' }] });
    expect(
      renderApy({
        isEntitled: false,
        control: { vaultApyFallback: 0.04 },
      }).result.current.apyPercentFormatted,
    ).toBe('0%');

    expect(
      renderApy({
        isEntitled: false,
        control: { vaultApyOverride: 0.08, vaultApyFallback: 0.04 },
      }).result.current.apyPercentFormatted,
    ).toBe('8%');

    stubCatalog('error');
    expect(
      renderApy({
        isEntitled: false,
        control: { vaultApyFallback: 0.04 },
      }).result.current.apyPercentFormatted,
    ).toBe('4%');
  });
});
