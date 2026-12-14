import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import {
  DEFAULT_ROUTE,
  PREVIOUS_ROUTE,
} from '../../../../helpers/constants/routes';
import mockState from '../../../../../test/data/mock-state.json';
import { ConfirmContextProvider, useConfirmContext } from '.';

const mockNavigate = jest.fn();

let mockWindowSearch = '';
let mockLocationKey = 'test';
let mockRouteParams: { id?: string } = {};

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(mockWindowSearch), jest.fn()],
  useParams: () => mockRouteParams,
  useLocation: () => ({
    pathname: '/confirm-transaction',
    search: mockWindowSearch,
    hash: '',
    state: null,
    key: mockLocationKey,
  }),
}));

let mockCurrentConfirmation: { id: string; type: string } | undefined;

jest.mock('../../hooks/useCurrentConfirmation', () => {
  return {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    __esModule: true,
    default: () => ({
      currentConfirmation: mockCurrentConfirmation,
    }),
  };
});

jest.mock('../../hooks/useSyncConfirmPath', () => {
  return {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    __esModule: true,
    default: () => undefined,
  };
});

const middleware = [thunk];

function createStore() {
  return configureMockStore(middleware)({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      pendingApprovals: {},
    },
  });
}

function renderContextProvider(store: ReturnType<typeof createStore>) {
  return renderHook(() => useConfirmContext(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <ConfirmContextProvider>
          {children as React.ReactElement}
        </ConfirmContextProvider>
      </Provider>
    ),
  });
}

describe('ConfirmContextProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockWindowSearch = '';
    mockLocationKey = 'test';
    mockRouteParams = {};
    window.history.replaceState({}, '', '/');
    mockCurrentConfirmation = { id: 'test-id', type: 'transaction' };
  });

  it('navigates to DEFAULT_ROUTE when confirmation disappears and no goBackTo', () => {
    const store = createStore();
    const { rerender } = renderContextProvider(store);

    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, { replace: true });
  });

  it('does not navigate when confirmation disappears after suppressAutoExit is called', () => {
    const store = createStore();
    const { result, rerender } = renderContextProvider(store);

    result.current.suppressAutoExit();
    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('pops in-app history when a pushed confirmation disappears', () => {
    mockWindowSearch = '?goBackTo=/money-home/earn&goBackAction=pop';
    mockLocationKey = 'earn-page';
    window.history.replaceState(
      {},
      '',
      '/?goBackTo=/money-home/earn&goBackAction=pop',
    );
    const store = createStore();
    const { rerender } = renderContextProvider(store);

    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);
  });

  it('replaces when a pushed confirmation is the first history entry', () => {
    mockWindowSearch = '?goBackTo=/money-home/earn&goBackAction=pop';
    mockLocationKey = 'default';
    window.history.replaceState(
      {},
      '',
      '/?goBackTo=/money-home/earn&goBackAction=pop',
    );
    const store = createStore();
    const { rerender } = renderContextProvider(store);

    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).toHaveBeenCalledWith('/money-home/earn', {
      replace: true,
    });
  });

  it('navigates to goBackTo when confirmation disappears and goBackTo is present', () => {
    mockWindowSearch = '?goBackTo=/perps/trade/BTC';
    window.history.replaceState({}, '', '/?goBackTo=/perps/trade/BTC');
    const store = createStore();
    const { rerender } = renderContextProvider(store);

    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).toHaveBeenCalledWith('/perps/trade/BTC', {
      replace: true,
    });
  });

  describe('goToAfterSubmit', () => {
    const GO_TO_AFTER_SUBMIT = '/perps/trade/BTC';

    beforeEach(() => {
      mockWindowSearch = `?goToAfterSubmit=${GO_TO_AFTER_SUBMIT}`;
      window.history.replaceState({}, '', `/${mockWindowSearch}`);
      mockRouteParams = { id: 'confirmation-a' };
      mockCurrentConfirmation = { id: 'confirmation-a', type: 'transaction' };
    });

    it('navigates to goToAfterSubmit when the owning confirmation is removed', () => {
      const store = createStore();
      const { rerender } = renderContextProvider(store);

      mockCurrentConfirmation = undefined;
      rerender();

      expect(mockNavigate).toHaveBeenCalledWith(GO_TO_AFTER_SUBMIT, {
        replace: true,
      });
    });

    it('navigates to goToAfterSubmit when the confirmation loads after the provider mounts', () => {
      mockCurrentConfirmation = undefined;
      const store = createStore();
      const { rerender } = renderContextProvider(store);

      mockCurrentConfirmation = { id: 'confirmation-a', type: 'transaction' };
      rerender();
      expect(mockNavigate).not.toHaveBeenCalled();

      mockCurrentConfirmation = undefined;
      rerender();

      expect(mockNavigate).toHaveBeenCalledWith(GO_TO_AFTER_SUBMIT, {
        replace: true,
      });
    });

    it('does not use goToAfterSubmit when a different confirmation is removed', () => {
      const store = createStore();
      const { rerender } = renderContextProvider(store);

      mockRouteParams = { id: 'confirmation-b' };
      mockCurrentConfirmation = { id: 'confirmation-b', type: 'transaction' };
      mockWindowSearch = '';
      window.history.replaceState({}, '', '/');
      rerender();
      expect(mockNavigate).not.toHaveBeenCalled();

      mockCurrentConfirmation = undefined;
      rerender();

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, {
        replace: true,
      });
    });
  });

  it('does not navigate when confirmation is still present', () => {
    const store = createStore();
    const { rerender } = renderContextProvider(store);

    rerender();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not navigate when currentConfirmationOverride is set', () => {
    const store = createStore();

    const override = {
      id: 'override-id',
      type: 'transaction',
    };

    const { rerender } = renderHook(() => useConfirmContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <Provider store={store}>
          <ConfirmContextProvider
            currentConfirmationOverride={override as never}
          >
            {children as React.ReactElement}
          </ConfirmContextProvider>
        </Provider>
      ),
    });

    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('ignores unsafe goBackTo values (absolute URLs)', () => {
    mockWindowSearch = '?goBackTo=https%3A%2F%2Fevil.com%2Fphishing';
    window.history.replaceState(
      {},
      '',
      '/?goBackTo=https%3A%2F%2Fevil.com%2Fphishing',
    );
    const store = createStore();
    const { rerender } = renderContextProvider(store);

    mockCurrentConfirmation = undefined;
    rerender();

    expect(mockNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, { replace: true });
  });

  it('keeps goBackTo from initial URL when location search is cleared after mount', () => {
    mockWindowSearch = '?goBackTo=/asset/keep';
    window.history.replaceState({}, '', '/?goBackTo=/asset/keep');
    const store = createStore();
    const { result, rerender } = renderContextProvider(store);

    expect(result.current.goBackTo).toBe('/asset/keep');
    mockWindowSearch = '';
    window.history.replaceState({}, '', '/');
    rerender();
    expect(result.current.goBackTo).toBe('/asset/keep');
  });

  describe('max token fee', () => {
    const adjustment = { data: '0x1234', simulationKey: 'key' };

    it('records the adjustment and keeps it when the transaction settles', () => {
      const { result } = renderContextProvider(createStore());

      expect(result.current.maxTokenFee).toBeUndefined();

      act(() => {
        result.current.setMaxTokenFeeAdjustment('test-id', adjustment);
      });

      expect(result.current.maxTokenFee).toStrictEqual({
        transactionId: 'test-id',
        adjustment,
      });

      act(() => {
        result.current.setMaxTokenFeeSettled('test-id');
      });

      expect(result.current.maxTokenFee).toStrictEqual({
        transactionId: 'test-id',
        adjustment,
        isSettled: true,
      });
    });

    it('does not carry an adjustment over to another transaction', () => {
      const { result } = renderContextProvider(createStore());

      act(() => {
        result.current.setMaxTokenFeeAdjustment('other-id', adjustment);
        result.current.setMaxTokenFeeSettled('test-id');
      });

      expect(result.current.maxTokenFee).toStrictEqual({
        transactionId: 'test-id',
        isSettled: true,
      });
    });

    it('does not reopen a settled transaction with a late adjustment', () => {
      const { result } = renderContextProvider(createStore());

      act(() => {
        result.current.setMaxTokenFeeSettled('test-id');
        result.current.setMaxTokenFeeAdjustment('test-id', adjustment);
      });

      expect(result.current.maxTokenFee).toStrictEqual({
        transactionId: 'test-id',
        isSettled: true,
      });
    });

    it('ignores progress recorded for a previous confirmation', () => {
      const { result, rerender } = renderContextProvider(createStore());

      act(() => {
        result.current.setMaxTokenFeeSettled('test-id');
      });

      mockCurrentConfirmation = { id: 'next-id', type: 'transaction' };
      rerender();

      expect(result.current.maxTokenFee).toBeUndefined();
    });
  });
});
