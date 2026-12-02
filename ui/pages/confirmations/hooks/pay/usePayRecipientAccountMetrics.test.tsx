import { renderHook } from '@testing-library/react';
import { TransactionType } from '@metamask/transaction-controller';
import { useConfirmContext } from '../../context/confirm';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { usePayRecipientAccountMetrics } from './usePayRecipientAccountMetrics';

jest.mock('../../context/confirm', () => ({ useConfirmContext: jest.fn() }));
jest.mock('../transactions/useTransactionAccountOverride', () => ({
  useTransactionAccountOverride: jest.fn(),
}));

describe('usePayRecipientAccountMetrics', () => {
  const setTx = (type: TransactionType, from = '0x1', id = 'tx-1') =>
    jest.mocked(useConfirmContext).mockReturnValue({
      currentConfirmation: { id, type, txParams: { from } },
    } as never);
  const run = (
    type: TransactionType,
    s: string,
    active = true,
    id = 'tx-1',
  ) => {
    setTx(type, '0x1', id);
    return renderHook((x: string) => usePayRecipientAccountMetrics(x, active), {
      initialProps: s,
    });
  };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(useTransactionAccountOverride).mockReturnValue(undefined);
  });

  // @ts-expect-error Missing from Mocha type definitions
  it.each([
    [TransactionType.perpsDeposit, 'crypto', 'perps'],
    [TransactionType.perpsLighterDepositAndOrder, 'crypto', 'perps'],
    [TransactionType.predictDeposit, 'crypto', 'predict'],
    [TransactionType.predictDepositAndOrder, 'crypto', 'predict'],
    [TransactionType.moneyAccountDeposit, 'crypto', 'money-account'],
    [TransactionType.membershipSubscription, 'crypto', 'money-account'],
    [TransactionType.perpsWithdraw, 'money-account', 'money-account'],
    [TransactionType.predictWithdraw, 'crypto', 'crypto'],
    [TransactionType.musdConversion, 'crypto', 'crypto'],
  ])('maps %s (%s) to %s', (type: TransactionType, s: string, exp: string) => {
    expect(run(type, s).result.current).toStrictEqual({
      presented: exp,
      selected: exp,
      switchCount: 0,
    });
  });

  it('withholds presented when inactive or missing override, and counts switches', () => {
    expect(
      run(TransactionType.perpsDeposit, 'crypto', false).result.current
        .presented,
    ).toBeUndefined();
    expect(
      run(TransactionType.moneyAccountWithdraw, 'crypto').result.current
        .presented,
    ).toBeUndefined();

    const w = run(TransactionType.perpsWithdraw, 'crypto');
    w.rerender('money-account');
    expect(w.result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'money-account',
      switchCount: 1,
    });

    const p = run(TransactionType.perpsDeposit, 'crypto', true, 'tx-2');
    setTx(TransactionType.perpsDeposit, '0x2', 'tx-2');
    p.rerender('crypto');
    expect(p.result.current.switchCount).toBe(1);

    const ov = jest
      .mocked(useTransactionAccountOverride)
      .mockReturnValue('0x1');
    const m = run(TransactionType.moneyAccountWithdraw, 'crypto', true, 'tx-3');
    ov.mockReturnValue('0x2');
    m.rerender('crypto');
    expect(m.result.current.switchCount).toBe(1);
  });
});
