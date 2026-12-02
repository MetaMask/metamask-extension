import { BalanceChangeResult } from '@metamask/assets-controllers';
import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { getIntlLocale } from '../../../../ducks/locale/locale';
import { getCurrentCurrency } from '../../../../ducks/metamask/metamask';
import { TextColor } from '../../../../helpers/constants/design-system';
import {
  getPrivacyMode,
  selectAnyEnabledNetworksAreAvailable,
} from '../../../../selectors';
import { selectBalanceChangeBySelectedAccountGroup } from '../../../../selectors/assets';
import { determineBalanceColor } from './get-display-balance';
import { useAccountGroupBalanceDisplay } from './useAccountGroupBalanceDisplay';

jest.mock('react-redux');
jest.mock('../../../../ducks/locale/locale');
jest.mock('../../../../ducks/metamask/metamask');
jest.mock('../../../../selectors');
jest.mock('../../../../selectors/assets');
jest.mock('./get-display-balance');

const mockUseSelector = jest.mocked(useSelector);
const mockSelectBalanceChangeBySelectedAccountGroup = jest.mocked(
  selectBalanceChangeBySelectedAccountGroup,
);
const mockDetermineBalanceColor = jest.mocked(determineBalanceColor);

// type utility for testing purposes only
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MockVar = any;

describe('useAccountGroupBalanceDisplay', () => {
  let mockBalanceChange: BalanceChangeResult;

  beforeEach(() => {
    mockBalanceChange = {
      amountChangeInUserCurrency: 100.5,
      percentChange: 5.25,
      period: '1d',
      currentTotalInUserCurrency: 0,
      previousTotalInUserCurrency: 0,
      userCurrency: 'USD',
    };

    const mockBalanceSelector = jest.fn().mockReturnValue(mockBalanceChange);

    mockSelectBalanceChangeBySelectedAccountGroup.mockReturnValue(
      mockBalanceSelector as MockVar,
    );
    mockDetermineBalanceColor.mockReturnValue(TextColor.successDefault);

    mockUseSelector.mockImplementation((selector) => {
      if (selector === getCurrentCurrency) {
        return 'USD';
      }

      if (selector === getIntlLocale) {
        return 'en-US';
      }

      if (selector === getPrivacyMode) {
        return false;
      }

      if (selector === selectAnyEnabledNetworksAreAvailable) {
        return true;
      }

      if (selector === mockBalanceSelector) {
        return mockBalanceSelector();
      }

      throw new Error(`unmocked selector called: ${selector.name}`);
    });
  });

  it('returns correct data structure', () => {
    const { result } = renderHook(() => useAccountGroupBalanceDisplay('1d'));

    expect(result.current).toEqual({
      privacyMode: false,
      color: TextColor.successDefault,
      amountChange: 100.5,
      percentChange: 0.0525,
      portfolioChange: mockBalanceChange,
      isLoading: false,
    });
  });

  it('uses deltaOverride in place of the account group change', () => {
    const { result } = renderHook(() =>
      useAccountGroupBalanceDisplay('1d', { amount: -20, percent: -0.01 }),
    );

    expect(result.current.amountChange).toBe(-20);
    expect(result.current.percentChange).toBeCloseTo(-0.01);
    expect(result.current.isLoading).toBe(false);
  });

  it('shows a zero percent change when deltaOverride has no percent', () => {
    const { result } = renderHook(() =>
      useAccountGroupBalanceDisplay('1d', { amount: 5 }),
    );

    expect(result.current.amountChange).toBe(5);
    expect(result.current.percentChange).toBe(0);
  });

  it('is not loading with a deltaOverride while networks are unavailable', () => {
    mockUseSelector.mockImplementation((selector) => {
      if (selector === getPrivacyMode) {
        return false;
      }
      if (selector === selectAnyEnabledNetworksAreAvailable) {
        return false;
      }
      return undefined;
    });

    const { result } = renderHook(() =>
      useAccountGroupBalanceDisplay('1d', { amount: 0, percent: 0 }),
    );

    expect(result.current.isLoading).toBe(false);
  });
});
