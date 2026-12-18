import type { Hex } from '@metamask/byte-utils';
import { useQuery } from '@metamask/react-data-query';
import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import { reportMoneyQueryErrorOnce } from '../../helpers/money/report-money-error';
import { useMoneyAccountInfo } from './useMoneyAccountInfo';
import { useMoneyAccountInterest } from './useMoneyAccountInterest';

jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('../../helpers/money/report-money-error', () => ({
  ...jest.requireActual('../../helpers/money/report-money-error'),
  reportMoneyQueryErrorOnce: jest.fn(),
}));

jest.mock('./useMoneyAccountInfo', () => ({
  useMoneyAccountInfo: jest.fn(),
}));

const mockUseQuery = jest.mocked(useQuery);
const mockUseMoneyAccountInfo = jest.mocked(useMoneyAccountInfo);
const mockReportMoneyQueryErrorOnce = jest.mocked(reportMoneyQueryErrorOnce);

const MONEY_ADDRESS: Hex = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';
const VAULT_ADDRESS: Hex = '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae';

const buildState = (chainId = '0x8f') => ({
  metamask: {
    remoteFeatureFlags: {
      moneyAccountVaultConfig: {
        chainId,
        boringVault: VAULT_ADDRESS,
        tellerAddress: '0x2D49EA58A4C70b62c8B56DE971310d9e999c8117',
        accountantAddress: '0x7382c5b8B51B8C4f127B3123C1039581BAA5A06B',
        lensAddress: '0xA816ECd922de94c6879AD23B9A884dB257F20947',
        underlyingToken: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
      },
    },
  },
});

describe('useMoneyAccountInterest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseQuery.mockReturnValue({} as never);
    mockUseMoneyAccountInfo.mockReturnValue({
      isMoneyAccountFeatureEnabled: true,
      hasMoneyAccount: true,
      primaryMoneyAccount: { address: MONEY_ADDRESS },
      isGeoIneligible: false,
    });
  });

  it('fetches the 30-day and since-inception interest windows', () => {
    renderHookWithProvider(() => useMoneyAccountInterest(), buildState());

    expect(mockUseQuery).toHaveBeenNthCalledWith(1, {
      queryKey: [
        MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST,
        MONEY_ADDRESS,
        {
          vaultAddress: VAULT_ADDRESS,
          chainId: 143,
          window: '30d',
        },
      ],
      enabled: true,
    });
    expect(mockUseQuery).toHaveBeenNthCalledWith(2, {
      queryKey: [
        MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST,
        MONEY_ADDRESS,
        {
          vaultAddress: VAULT_ADDRESS,
          chainId: 143,
          window: 'since_inception',
        },
      ],
      enabled: true,
    });
  });

  it('disables both queries when the caller disables earnings', () => {
    renderHookWithProvider(
      () => useMoneyAccountInterest({ enabled: false }),
      buildState(),
    );

    expect(mockUseQuery).toHaveBeenCalledTimes(2);
    expect(mockUseQuery.mock.calls[0][0].enabled).toBe(false);
    expect(mockUseQuery.mock.calls[1][0].enabled).toBe(false);
  });

  it('disables both queries when the Money Account address is unavailable', () => {
    mockUseMoneyAccountInfo.mockReturnValue({
      isMoneyAccountFeatureEnabled: true,
      hasMoneyAccount: false,
      primaryMoneyAccount: undefined,
      isGeoIneligible: false,
    });

    renderHookWithProvider(() => useMoneyAccountInterest(), buildState());

    expect(mockUseQuery.mock.calls[0][0].enabled).toBe(false);
    expect(mockUseQuery.mock.calls[1][0].enabled).toBe(false);
  });

  it('disables both queries when the vault chain ID is unsafe', () => {
    renderHookWithProvider(
      () => useMoneyAccountInterest(),
      buildState('0x20000000000000'),
    );

    expect(mockUseQuery.mock.calls[0][0].enabled).toBe(false);
    expect(mockUseQuery.mock.calls[1][0].enabled).toBe(false);
  });

  it('disables both queries when the vault config is unavailable', () => {
    renderHookWithProvider(() => useMoneyAccountInterest(), {
      metamask: { remoteFeatureFlags: {} },
    });

    expect(mockUseQuery.mock.calls[0][0].enabled).toBe(false);
    expect(mockUseQuery.mock.calls[1][0].enabled).toBe(false);
  });

  it('forwards a 30-day interest fetch failure to Sentry', () => {
    const last30Error = new Error('30d down');
    mockUseQuery
      .mockReturnValueOnce({ isError: true, error: last30Error } as never)
      .mockReturnValueOnce({ isError: false } as never);

    renderHookWithProvider(() => useMoneyAccountInterest(), buildState());

    expect(mockReportMoneyQueryErrorOnce).toHaveBeenCalledTimes(1);
    expect(mockReportMoneyQueryErrorOnce).toHaveBeenCalledWith(
      'interest:30d',
      '[Money Account] Interest fetch failed',
      last30Error,
      { window: '30d', errorName: 'Error' },
    );
  });

  it('reports a lifetime earnings failure under its own Sentry feature tag', () => {
    const sinceInceptionError = Object.assign(
      new Error('Money Account API interest request failed'),
      {
        data: {
          cause: {
            name: 'MoneyAccountApiHttpError',
            httpStatus: 502,
            responseBody: '<html>Bad Gateway</html>',
            responseHeaders: { 'x-amzn-trace-id': 'Root=1-abc' },
          },
        },
      },
    );
    mockUseQuery
      .mockReturnValueOnce({ isError: false } as never)
      .mockReturnValueOnce({
        isError: true,
        error: sinceInceptionError,
      } as never);

    renderHookWithProvider(() => useMoneyAccountInterest(), buildState());

    expect(mockReportMoneyQueryErrorOnce).toHaveBeenCalledTimes(1);
    expect(mockReportMoneyQueryErrorOnce).toHaveBeenCalledWith(
      'interest:since_inception',
      '[Money Account] Lifetime earnings fetch failed',
      sinceInceptionError,
      {
        window: 'since_inception',
        errorName: 'MoneyAccountApiHttpError',
        httpStatus: 502,
        responseBody: '<html>Bad Gateway</html>',
        responseHeaders: { 'x-amzn-trace-id': 'Root=1-abc' },
      },
      { feature: 'money-lifetime-earnings', httpStatus: '502' },
    );
  });
});
