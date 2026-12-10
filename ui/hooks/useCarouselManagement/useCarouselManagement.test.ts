import { renderHook, act, waitFor } from '@testing-library/react';
import { useSelector, useStore } from 'react-redux';
import {
  getSelectedAccountCachedBalance,
  getSlides,
  getUseExternalServices,
  getShowDownloadMobileAppSlide,
} from '../../selectors';
import { getRemoteFeatureFlags } from '../../../shared/lib/selectors/remote-feature-flags';
import { getBasicFunctionalityToken } from '../../../shared/lib/basic-functionality-token';
import { getBasicFunctionalityTokenSelector } from '../../selectors/basic-functionality-token';
import { getSelectedInternalAccount } from '../../../shared/lib/selectors/accounts';
import { getCurrentLocale } from '../../ducks/locale/locale';
import { updateSlides } from '../../store/actions';
import type { CarouselSlide } from '../../../shared/constants/app-state';
import { useDispatch } from '../../store/hooks';
import { useCarouselManagement } from './useCarouselManagement';
import { fetchCarouselSlidesFromContentful } from './fetchCarouselSlidesFromContentful';

jest.mock('../../store/hooks', () => ({
  useDispatch: jest.fn(),
}));

jest.mock('./fetchCarouselSlidesFromContentful');
jest.mock('../../ducks/locale/locale', () => ({
  getCurrentLocale: jest.fn(),
}));
jest.mock('react-redux', () => ({
  useSelector: jest.fn((selector) => selector()),
  useStore: jest.fn(),
}));
jest.mock('../../store/actions', () => ({
  updateSlides: jest.fn(),
  getUserProfileLineage: jest.fn().mockResolvedValue({
    lineage: [{ agent: 'extension' }],
  }),
}));

const mockFetch = jest.mocked(fetchCarouselSlidesFromContentful);
const mockUpdateSlides = jest.mocked(updateSlides);
const mockUseSelector = jest.mocked(useSelector);
const mockUseStore = jest.mocked(useStore);
const mockUseAppDispatch = jest.mocked(useDispatch);

const slide = (
  variableName: string,
  overrides: Partial<CarouselSlide> = {},
): CarouselSlide => ({
  id: `ctf_${variableName}`,
  title: variableName,
  description: `${variableName}_desc`,
  image: `/${variableName}.svg`,
  variableName,
  ...overrides,
});

const ZERO_BALANCE = '0x0';

// selector stubs
const mockGetSlides = jest.fn();
const mockGetSelectedAccountCachedBalance = jest.fn();
const mockGetUseExternalServices = jest.fn();
const mockGetBasicFunctionalityToken = jest.fn();
const mockGetSelectedInternalAccount = jest
  .fn()
  .mockReturnValue({ address: '0xabc' });
const mockGetShowDownloadMobileAppSlide = jest.fn().mockReturnValue(true);
const mockGetRemoteFeatureFlags = jest.fn();
const mockGetCurrentLocale = jest.fn().mockReturnValue('en-US');

describe('useCarouselManagement (simple Contentful tests)', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockFetch.mockResolvedValue({
      prioritySlides: [],
      regularSlides: [slide('fund'), slide('downloadMobileApp')],
    });

    type MockSelector = (state: unknown) => unknown;

    mockUseAppDispatch.mockReturnValue(jest.fn());
    mockUseStore.mockReturnValue({
      getState: jest.fn(() => ({
        metamask: { slides: mockGetSlides() },
      })),
      dispatch: jest.fn(),
      subscribe: jest.fn(),
      replaceReducer: jest.fn(),
    } as unknown as ReturnType<typeof useStore>);
    mockUseSelector.mockImplementation(
      <TSelected>(selector: (state: unknown) => TSelected): TSelected => {
        if (selector === getSlides) {
          return mockGetSlides() as TSelected;
        }
        if (selector === getSelectedAccountCachedBalance) {
          return mockGetSelectedAccountCachedBalance() as TSelected;
        }
        if (selector === (getSelectedInternalAccount as MockSelector)) {
          return mockGetSelectedInternalAccount() as TSelected;
        }
        if (selector === getUseExternalServices) {
          return mockGetUseExternalServices() as TSelected;
        }
        if (selector === (getBasicFunctionalityTokenSelector as MockSelector)) {
          return mockGetBasicFunctionalityToken() as TSelected;
        }
        if (selector === getShowDownloadMobileAppSlide) {
          return mockGetShowDownloadMobileAppSlide() as TSelected;
        }
        if (selector === (getRemoteFeatureFlags as MockSelector)) {
          return mockGetRemoteFeatureFlags() as TSelected;
        }
        if (selector === (getCurrentLocale as MockSelector)) {
          return mockGetCurrentLocale() as TSelected;
        }
        return undefined as unknown as TSelected;
      },
    );

    // defaults
    mockGetSlides.mockReturnValue([]);
    mockGetSelectedAccountCachedBalance.mockReturnValue(ZERO_BALANCE);
    mockGetUseExternalServices.mockReturnValue(false);
    mockGetBasicFunctionalityToken.mockReturnValue(
      getBasicFunctionalityToken({ useExternalServices: true }),
    );
    mockGetRemoteFeatureFlags.mockReturnValue({
      contentfulCarouselEnabled: true,
    });
    mockGetCurrentLocale.mockReturnValue('en');
  });

  const getDispatchedSlides = (): CarouselSlide[] => {
    expect(mockUpdateSlides).toHaveBeenCalled();
    return mockUpdateSlides.mock.calls[0][0];
  };

  test('does not fetch slides while Basic Functionality is off', async () => {
    mockGetBasicFunctionalityToken.mockReturnValue(undefined);

    renderHook(() => useCarouselManagement());
    await waitFor(() => expect(mockUpdateSlides).toHaveBeenCalledWith([]));

    expect(mockFetch).not.toHaveBeenCalled();
  });

  test('zero balance, fund first and undismissable', async () => {
    renderHook(() => useCarouselManagement());
    await waitFor(() => expect(mockUpdateSlides).toHaveBeenCalled());

    const updated = getDispatchedSlides();
    expect(updated.map((s) => s.variableName)).toEqual(['fund']);

    const fund = updated.find((s) => s.variableName === 'fund');
    expect(fund?.undismissable).toBe(true);
  });

  test('contentful disabled, empty array', async () => {
    mockGetRemoteFeatureFlags.mockReturnValue({
      contentfulCarouselEnabled: false,
    });

    renderHook(() => useCarouselManagement());
    await waitFor(() => expect(mockUpdateSlides).toHaveBeenCalled());

    expect(getDispatchedSlides()).toEqual([]);
  });

  test('lineage is called only once per account, not in infinite loop', async () => {
    const mockGetUserProfileLineage = jest.requireMock(
      '../../store/actions',
    ).getUserProfileLineage;

    mockGetUseExternalServices.mockReturnValue(true);
    mockGetRemoteFeatureFlags.mockReturnValue({
      contentfulCarouselEnabled: true,
    });

    const { rerender } = renderHook(() => useCarouselManagement());

    // Flush async state updates from getUserProfileLineageAction() (React 18 requires act()).
    await act(async () => {
      await mockGetUserProfileLineage.mock.results[0]?.value;
    });
    await act(async () => {
      await mockFetch.mock.results[0]?.value;
    });
    expect(mockUpdateSlides).toHaveBeenCalled();

    mockGetUserProfileLineage.mockClear();
    mockUpdateSlides.mockClear();

    mockGetSlides.mockReturnValue([slide('fund')]);

    rerender();

    // Wait a bit to ensure any potential loops would manifest
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Lineage should NOT be called again just because slides changed
    // (it should only be called when account/settings change)
    expect(mockGetUserProfileLineage).not.toHaveBeenCalled();

    mockGetSelectedInternalAccount.mockReturnValue({ address: '0xnew' });
    rerender();

    await waitFor(() => expect(mockGetUserProfileLineage).toHaveBeenCalled());

    expect(mockGetUserProfileLineage).toHaveBeenCalledTimes(1);
  });
});
