import { renderHook } from '@testing-library/react';
import { TransactionType } from '@metamask/transaction-controller';
import { useConfirmContext } from '../../context/confirm';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { usePayRecipientAccountMetrics } from './usePayRecipientAccountMetrics';

jest.mock('../../context/confirm', () => ({ useConfirmContext: jest.fn() }));
jest.mock('../transactions/useTransactionAccountOverride', () => ({
  useTransactionAccountOverride: jest.fn(),
}));

const T = TransactionType;
const CASES: [TransactionType, string, string][] = [
  [T.perpsDeposit, 'crypto', 'perps'],
  [T.perpsLighterDepositAndOrder, 'crypto', 'perps'],
  [T.predictDeposit, 'crypto', 'predict'],
  [T.predictDepositAndOrder, 'crypto', 'predict'],
  [T.moneyAccountDeposit, 'crypto', 'money-account'],
  [T.membershipSubscription, 'crypto', 'money-account'],
  [T.perpsWithdraw, 'money-account', 'money-account'],
  [T.predictWithdraw, 'crypto', 'crypto'],
  [T.musdConversion, 'crypto', 'crypto'],
];

describe('usePayRecipientAccountMetrics', () => {
  const run = (type: TransactionType, s: string, on = true, from = '0x1') => {
    jest.mocked(useConfirmContext).mockReturnValue({
      currentConfirmation: { id: type, type, txParams: { from } },
    } as never);
    return renderHook((x: string) => usePayRecipientAccountMetrics(x, on), {
      initialProps: s,
    });
  };
  it('maps sections, withholds inactive presented, and counts switches', () => {
    jest.resetAllMocks();
    const ov = jest
      .mocked(useTransactionAccountOverride)
      .mockReturnValue(undefined);
    CASES.forEach(([t, s, e]) =>
      expect(run(t, s).result.current.selected).toBe(e),
    );
    expect(
      run(T.perpsDeposit, 'crypto', false).result.current.presented,
    ).toBeUndefined();
    expect(
      run(T.moneyAccountWithdraw, 'crypto').result.current.presented,
    ).toBeUndefined();
    const w = run(T.perpsWithdraw, 'crypto');
    w.rerender('money-account');
    expect(w.result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'money-account',
      switchCount: 1,
    });
    const p = run(T.perpsDeposit, 'crypto');
    jest.mocked(useConfirmContext).mockReturnValue({
      currentConfirmation: {
        id: T.perpsDeposit,
        type: T.perpsDeposit,
        txParams: { from: '0x2' },
      },
    } as never);
    p.rerender('crypto');
    expect(p.result.current.switchCount).toBe(1);
    ov.mockReturnValue('0x1');
    const m = run(T.moneyAccountWithdraw, 'crypto');
    ov.mockReturnValue('0x2');
    m.rerender('crypto');
    expect(m.result.current.switchCount).toBe(1);
  });
});
