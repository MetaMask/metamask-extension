import { renderHook } from '@testing-library/react';
import { useSectionTracking } from './useSectionTracking';

type Props = [boolean, string, string, string];

describe('useSectionTracking', () => {
  it('captures presented once active, counts switches while active, and resets on resetKey', () => {
    const { result, rerender } = renderHook(
      ([active, key, s, k]: Props) => useSectionTracking(s, active, k, key),
      { initialProps: [false, 'tx-1', 'metamask', 'metamask:0x1111'] as Props },
    );
    const expectRes = (p: string | undefined, s: string, c: number) =>
      expect(result.current).toStrictEqual({
        presented: p,
        selected: s,
        switchCount: c,
      });
    expectRes(undefined, 'metamask', 0);
    rerender([true, 'tx-1', 'metamask', 'metamask:0x1111']);
    expectRes('metamask', 'metamask', 0);
    rerender([true, 'tx-1', 'metamask', 'metamask:0x2222']);
    rerender([false, 'tx-1', 'money-account', 'money-account']);
    expect(result.current.switchCount).toBe(2);
    rerender([true, 'tx-1', 'metamask', 'metamask:0x2222']);
    expectRes('metamask', 'metamask', 3);
    rerender([true, 'tx-2', 'Ledger', 'Ledger:0x3333']);
    expectRes('Ledger', 'Ledger', 0);
  });
});
