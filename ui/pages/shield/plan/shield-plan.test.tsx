import React from 'react';
import { it } from '@jest/globals';
import configureMockStore from 'redux-mock-store';
import {
  DEFAULT_ROUTE,
  SETTINGS_ROUTE,
} from '../../../helpers/constants/routes';
import * as environment from '../../../../shared/lib/environment';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import mockState from '../../../../test/data/mock-state.json';
import ShieldPlan from './shield-plan';

const mockUseNavigate = jest.fn();
const mockUseLocation = jest.fn();
jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
    useLocation: () => mockUseLocation(),
  };
});

describe('ShieldPlan', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest
      .spyOn(environment, 'getIsMetaMaskShieldFeatureEnabled')
      .mockReturnValue(true);
    mockUseLocation.mockReturnValue({
      pathname: '/shield-plan',
      search: '',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the plan page when Shield is enabled', () => {
    const mockStore = configureMockStore([])(mockState);
    const { getByTestId } = renderWithProvider(<ShieldPlan />, mockStore);

    expect(getByTestId('parent-selector-shield-plan-page')).toBeInTheDocument();
  });

  it.each([
    ['?source=settings', SETTINGS_ROUTE],
    ['', DEFAULT_ROUTE],
  ])(
    'redirects from the plan page with query %j when Shield is off',
    (search, route) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(false);
      mockUseLocation.mockReturnValue({ pathname: '/shield-plan', search });
      const mockStore = configureMockStore([])(mockState);
      const { queryByTestId } = renderWithProvider(<ShieldPlan />, mockStore);

      expect(mockUseNavigate).toHaveBeenCalledWith(route, { replace: true });
      expect(
        queryByTestId('parent-selector-shield-plan-page'),
      ).not.toBeInTheDocument();
    },
  );
});
