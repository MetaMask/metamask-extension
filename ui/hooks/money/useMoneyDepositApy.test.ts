import { it } from '@jest/globals';
import { useQuery } from '@metamask/react-data-query';
import {
  MoneyAccountFeature,
  PRODUCT_TYPES,
} from '@metamask/subscription-controller';
import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import { useMoneyDepositApy } from './useMoneyDepositApy';

jest.mock('@metamask/react-data-query', () => ({ useQuery: jest.fn() }));

describe('useMoneyDepositApy', () => {
  it.each<[number | undefined, number | undefined, string | undefined]>([
    [0.04, 4, '4%'],
    [0, 0, '0%'],
    [undefined, undefined, undefined],
  ])(
    'uses the standard deposit rate (%s) even for an entitled account',
    (vaultApyOverride, percent, formatted) => {
      jest.mocked(useQuery).mockReturnValue({
        data: { vaults: [] },
        isLoading: false,
        isSuccess: true,
      } as ReturnType<typeof useQuery>);
      const { result } = renderHookWithProvider(() => useMoneyDepositApy(), {
        metamask: {
          productEntitlements: {
            [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
              entitlements: { [MoneyAccountFeature.PremiumApy]: true },
            },
          },
          remoteFeatureFlags: {
            earnMoneyVaultApyControl: {
              vaultApyOverride,
              premiumVaultApyOverride: 0.09,
            },
          },
        },
      });

      expect(result.current).toStrictEqual({
        apyDecimal: vaultApyOverride,
        apyPercent: percent,
        apyPercentFormatted: formatted,
        isApyLoading: false,
      });
    },
  );
});
