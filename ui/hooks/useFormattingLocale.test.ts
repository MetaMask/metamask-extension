import { renderHook, act } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useFormattingLocale } from './useFormattingLocale';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const mockUseSelector = useSelector as unknown as jest.Mock;

function mockAppState(currentLocale: string, regionFormattingEnabled = true) {
  const state = {
    localeMessages: { currentLocale },
    metamask: {
      remoteFeatureFlags: {
        extensionRegionFormatting: {
          enabled: regionFormattingEnabled,
          minimumVersion: '0.0.0',
        },
      },
    },
  };
  mockUseSelector.mockImplementation((selector) => selector(state));
}

describe('useFormattingLocale', () => {
  let languageSpy: jest.SpyInstance;

  beforeEach(() => {
    mockAppState('en');
    languageSpy = jest.spyOn(navigator, 'language', 'get');
  });

  afterEach(() => {
    languageSpy.mockRestore();
  });

  it('combines app language with browser region', () => {
    languageSpy.mockReturnValue('de-DE');

    const { result } = renderHook(() => useFormattingLocale());

    expect(result.current).toBe('en-DE');
  });

  it('updates when browser language changes', () => {
    languageSpy.mockReturnValue('de-DE');

    const { result } = renderHook(() => useFormattingLocale());

    act(() => {
      languageSpy.mockReturnValue('fr-CA');
      window.dispatchEvent(new Event('languagechange'));
    });

    expect(result.current).toBe('en-CA');
  });

  it('returns the app locale when the flag is off', () => {
    mockAppState('pt_BR', false);
    languageSpy.mockReturnValue('de-DE');

    const { result } = renderHook(() => useFormattingLocale());

    expect(result.current).toBe('pt-BR');
  });
});
