import { renderHook } from '@testing-library/react';
import { useSectionTracking } from './useSectionTracking';

type Props = [boolean, string, string, string];

describe('useSectionTracking', () => {
  it('captures presented once active, counts switches while active, and resets on resetKey', () => {
    const { result, rerender } = renderHook(
      ([active, key, s, k]: Props) => useSectionTracking(s, active, k, key),
      { initialProps: [false, 'tx-1', 'metamask', 'metamask:0x1111'] as Props },
    );
    expect(result.current.presented).toBeUndefined();
    rerender([true, 'tx-1', 'metamask', 'metamask:0x1111']);
    expect(result.current).toMatchObject({
      presented: 'metamask',
      switchCount: 0,
    });
    rerender([true, 'tx-1', 'metamask', 'metamask:0x2222']);
    rerender([false, 'tx-1', 'money-account', 'money-account']);
    expect(result.current.switchCount).toBe(1);
    rerender([true, 'tx-1', 'money-account', 'money-account']);
    expect(result.current).toStrictEqual({
      presented: 'metamask',
      selected: 'money-account',
      switchCount: 2,
    });
    rerender([true, 'tx-2', 'Ledger', 'Ledger:0x3333']);
    expect(result.current).toStrictEqual({
      presented: 'Ledger',
      selected: 'Ledger',
      switchCount: 0,
    });
  });
});
