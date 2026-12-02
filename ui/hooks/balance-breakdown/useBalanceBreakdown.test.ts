import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import type { BalanceSlice } from '../../../shared/lib/balance-breakdown';
import { getCurrentCurrency } from '../../ducks/metamask/metamask';
import { useMoneySlice } from './useMoneySlice';
import { usePerpsSlice } from './usePerpsSlice';
import { useTokensSlice } from './useTokensSlice';
import {
  createIneligibleBalanceSlice,
  useBalanceBreakdown,
} from './useBalanceBreakdown';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('./useMoneySlice');
jest.mock('./usePerpsSlice');
jest.mock('./useTokensSlice');

const mockUseSelector = jest.mocked(useSelector);
const mockUseMoneySlice = jest.mocked(useMoneySlice);
const mockUsePerpsSlice = jest.mocked(usePerpsSlice);
const mockUseTokensSlice = jest.mocked(useTokensSlice);

describe('useBalanceBreakdown', () => {
  const tokens: BalanceSlice = {
    key: 'tokens',
    isVisible: true,
    valueFiat: 900,
    delta: { amount: 9, percent: 0.01 },
    status: 'ready',
  };
  const money: BalanceSlice = {
    key: 'money',
    isVisible: true,
    valueFiat: 100,
    status: 'ready',
    apyPercent: 4,
  };
  const perps: BalanceSlice = {
    key: 'perps',
    isVisible: true,
    valueFiat: 0,
    status: 'ready',
    value1dAgoFiat: 0,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockImplementation((selector) =>
      selector === getCurrentCurrency
        ? 'eur'
        : { ETH: { conversionRate: 1800, usdConversionRate: 2000 } },
    );
    mockUseTokensSlice.mockReturnValue(tokens);
    mockUseMoneySlice.mockReturnValue(money);
    mockUsePerpsSlice.mockReturnValue(perps);
  });

  it('sums the slices into the hero and keeps Predict and DeFi ineligible', () => {
    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero).toMatchObject({
      totalFiat: 1000,
      userCurrency: 'eur',
      status: 'ready',
      delta: { amount: 9 },
    });
    expect(result.current.slices.money.percentOfTotal).toBeCloseTo(0.1);
    expect(result.current.slices.tokens.percentOfTotal).toBeCloseTo(0.9);
    expect(result.current.slices.predict.status).toBe('ineligible');
    expect(result.current.slices.defi.status).toBe('ineligible');
  });

  it('passes a USD converter using the ETH rates to the USD-valued slices', () => {
    renderHook(() => useBalanceBreakdown());

    const toUserCurrency = mockUseMoneySlice.mock.calls[0][0];
    expect(toUserCurrency(100)).toBeCloseTo(90);
    expect(mockUsePerpsSlice.mock.calls[0][0]).toBe(toUserCurrency);
  });
});

describe('createIneligibleBalanceSlice', () => {
  it('returns a hidden ineligible slice with no value', () => {
    expect(createIneligibleBalanceSlice('predict')).toStrictEqual({
      key: 'predict',
      isVisible: false,
      valueFiat: 0,
      status: 'ineligible',
    });
  });
});
