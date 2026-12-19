import { BalanceChangeResult } from '@metamask/assets-controllers';
import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { getIntlLocale } from '../../../../ducks/locale/locale';
import { getCurrentCurrency } from '../../../../ducks/metamask/metamask';
import { selectAnyEnabledNetworksAreAvailable } from '../../../../selectors';
import { selectBalanceChangeBySelectedAccountGroup } from '../../../../selectors/assets';
import { useAccountGroupBalanceDisplay } from './useAccountGroupBalanceDisplay';

jest.mock('react-redux');
jest.mock('../../../../ducks/locale/locale');
jest.mock('../../../../ducks/metamask/metamask');
jest.mock('../../../../selectors');
jest.mock('../../../../selectors/assets');

const mockUseSelector = jest.mocked(useSelector);
const mockSelectBalanceChangeBySelectedAccountGroup = jest.mocked(
  selectBalanceChangeBySelectedAccountGroup,
);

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

    mockUseSelector.mockImplementation((selector) => {
      if (selector === getCurrentCurrency) {
        return 'USD';
      }

      if (selector === getIntlLocale) {
        return 'en-US';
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
      amountChange: 100.5,
      percentChange: 0.0525,
      isLoading: false,
    });
  });
});
