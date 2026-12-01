import { renderHook } from '@testing-library/react';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { useConfirmContext } from '../../context/confirm';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { usePayRecipientAccountMetrics } from './usePayRecipientAccountMetrics';

jest.mock('../../context/confirm', () => ({ useConfirmContext: jest.fn() }));
jest.mock('../transactions/useTransactionAccountOverride', () => ({
  useTransactionAccountOverride: jest.fn(),
}));

const ADDR_ONE = '0x1111111111111111111111111111111111111111';
const ADDR_TWO = '0x2222222222222222222222222222222222222222';

describe('usePayRecipientAccountMetrics', () => {
  const setTx = (type: TransactionType, from = ADDR_ONE, id = 'tx-1') =>
    jest.mocked(useConfirmContext).mockReturnValue({
      currentConfirmation: { id, type, txParams: { from } } as TransactionMeta,
    } as ReturnType<typeof useConfirmContext>);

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
    setTx(type);
    const { result } = renderHook(() => usePayRecipientAccountMetrics(s, true));
    expect(result.current.presented).toBe(exp);
    expect(result.current.selected).toBe(exp);
    expect(result.current.switchCount).toBe(0);
  });

  it('withholds presented when inactive or missing override, and counts switches', () => {
    const check = (type: TransactionType, active: boolean) => {
      setTx(type);
      return renderHook(() => usePayRecipientAccountMetrics('crypto', active))
        .result.current.presented;
    };
    expect(check(TransactionType.perpsDeposit, false)).toBeUndefined();
    expect(check(TransactionType.moneyAccountWithdraw, true)).toBeUndefined();

    setTx(TransactionType.perpsWithdraw);
    const w = renderHook(
      (s: string) => usePayRecipientAccountMetrics(s, true),
      {
        initialProps: 'crypto',
      },
    );
    w.rerender('money-account');
    expect(w.result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'money-account',
      switchCount: 1,
    });

    setTx(TransactionType.perpsDeposit, ADDR_ONE, 'tx-2');
    const p = renderHook(() => usePayRecipientAccountMetrics('crypto', true));
    setTx(TransactionType.perpsDeposit, ADDR_TWO, 'tx-2');
    p.rerender();
    expect(p.result.current.switchCount).toBe(1);

    setTx(TransactionType.moneyAccountWithdraw, ADDR_ONE, 'tx-3');
    jest.mocked(useTransactionAccountOverride).mockReturnValue(ADDR_ONE);
    const m = renderHook(() => usePayRecipientAccountMetrics('crypto', true));
    jest.mocked(useTransactionAccountOverride).mockReturnValue(ADDR_TWO);
    m.rerender();
    expect(m.result.current.switchCount).toBe(1);
  });
});
