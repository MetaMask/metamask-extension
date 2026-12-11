import { renderHook, act } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useFormattingLocale } from './useFormattingLocale';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const mockUseSelector = useSelector as unknown as jest.Mock;

describe('useFormattingLocale', () => {
  let languageSpy: jest.SpyInstance;

  beforeEach(() => {
    mockUseSelector.mockReturnValue('en');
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
});
