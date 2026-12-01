import { renderHook } from '@testing-library/react';
import { useSectionTracking } from './useSectionTracking';

describe('useSectionTracking', () => {
  it('does not capture presented while inactive', () => {
    const { result } = renderHook(() =>
      useSectionTracking('metamask', false, 'metamask:0x1111', 'tx-1'),
    );

    expect(result.current).toStrictEqual({
      presented: undefined,
      selected: 'metamask',
      switchCount: 0,
    });
  });

  it('captures presented on the first active render with zero switches', () => {
    const { result, rerender } = renderHook(
      ({ isActive, section, switchKey }) =>
        useSectionTracking(section, isActive, switchKey, 'tx-1'),
      {
        initialProps: {
          isActive: false,
          section: 'metamask',
          switchKey: 'metamask:0x1111',
        },
      },
    );

    rerender({
      isActive: true,
      section: 'Ledger',
      switchKey: 'Ledger:0x2222',
    });

    expect(result.current).toStrictEqual({
      presented: 'Ledger',
      selected: 'Ledger',
      switchCount: 0,
    });
  });

  it('increments switchCount when switchKey changes while active and keeps presented', () => {
    const { result, rerender } = renderHook(
      ({ isActive, section, switchKey }) =>
        useSectionTracking(section, isActive, switchKey, 'tx-1'),
      {
        initialProps: {
          isActive: true,
          section: 'metamask',
          switchKey: 'metamask:0x1111',
        },
      },
    );

    rerender({
      isActive: true,
      section: 'metamask',
      switchKey: 'metamask:0x2222',
    });

    expect(result.current).toStrictEqual({
      presented: 'metamask',
      selected: 'metamask',
      switchCount: 1,
    });

    rerender({
      isActive: true,
      section: 'money-account',
      switchKey: 'money-account',
    });

    expect(result.current).toStrictEqual({
      presented: 'metamask',
      selected: 'money-account',
      switchCount: 2,
    });
  });

  it('ignores changes while inactive and counts the change once active again', () => {
    const { result, rerender } = renderHook(
      ({ isActive, section, switchKey }) =>
        useSectionTracking(section, isActive, switchKey, 'tx-1'),
      {
        initialProps: {
          isActive: true,
          section: 'metamask',
          switchKey: 'metamask:0x1111',
        },
      },
    );

    rerender({
      isActive: false,
      section: 'money-account',
      switchKey: 'money-account',
    });

    expect(result.current.switchCount).toBe(0);

    rerender({
      isActive: true,
      section: 'money-account',
      switchKey: 'money-account',
    });

    expect(result.current).toStrictEqual({
      presented: 'metamask',
      selected: 'money-account',
      switchCount: 1,
    });
  });

  it('resets presented and switchCount when resetKey changes', () => {
    const { result, rerender } = renderHook(
      ({ resetKey, section, switchKey }) =>
        useSectionTracking(section, true, switchKey, resetKey),
      {
        initialProps: {
          resetKey: 'tx-1',
          section: 'metamask',
          switchKey: 'metamask:0x1111',
        },
      },
    );

    rerender({
      resetKey: 'tx-1',
      section: 'money-account',
      switchKey: 'money-account',
    });
    expect(result.current.switchCount).toBe(1);

    rerender({
      resetKey: 'tx-2',
      section: 'Ledger',
      switchKey: 'Ledger:0x3333',
    });

    expect(result.current).toStrictEqual({
      presented: 'Ledger',
      selected: 'Ledger',
      switchCount: 0,
    });
  });
});
