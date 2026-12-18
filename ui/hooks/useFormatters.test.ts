import { renderHook, act } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useFormatters } from './useFormatters';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const mockUseSelector = useSelector as unknown as jest.Mock;

function mockAppState(currentLocale: string) {
  const state = {
    localeMessages: { currentLocale },
    metamask: {
      remoteFeatureFlags: {
        extensionRegionFormatting: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      },
    },
  };
  mockUseSelector.mockImplementation((selector) => selector(state));
}

describe('useFormatters', () => {
  let languageSpy: jest.SpyInstance;

  beforeEach(() => {
    languageSpy = jest.spyOn(navigator, 'language', 'get');
  });

  afterEach(() => {
    languageSpy.mockRestore();
  });

  it('combines app language with browser region for formatting', () => {
    mockAppState('en');
    languageSpy.mockReturnValue('de-DE');

    const { result } = renderHook(() => useFormatters());

    // Fixed UTC timestamp at midday to avoid date boundary issues
    const timestamp = new Date('2024-03-15T12:00:00Z').getTime();

    // en-DE uses day-month-year order: "15 Mar 2024"
    // en-US would use month-day-year: "Mar 15, 2024"
    expect(
      result.current.formatMediumDate(timestamp, { timeZone: 'UTC' }),
    ).toBe('15 Mar 2024');
  });

  it('updates formatters when browser language changes', () => {
    mockAppState('en');
    languageSpy.mockReturnValue('en-US');

    const { result } = renderHook(() => useFormatters());

    expect(result.current.formatNumber(1234.5)).toBe('1,234.5');

    act(() => {
      languageSpy.mockReturnValue('de-DE');
      window.dispatchEvent(new Event('languagechange'));
    });

    expect(result.current.formatNumber(1234.5)).toBe('1.234,5');
  });
});
