import React from 'react';
import { Provider } from 'react-redux';
import { act, renderHook } from '@testing-library/react';
import type { Hex } from '@metamask/utils';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import configureStore from '../../../../store/store';
import { getMockConfirmStateForTransaction } from '../../../../../test/data/confirmations/helper';
import {
  CONTRACT_INTERACTION_SENDER_ADDRESS,
  genUnapprovedContractInteractionConfirmation,
} from '../../../../../test/data/confirmations/contract-interaction';
import { ConfirmContext } from '../../context/confirm';
import { usePayRecipientAccountMetrics } from './usePayRecipientAccountMetrics';

const ACCOUNT_ONE_ID = 'account-1';
const ACCOUNT_TWO_ID = 'account-2';
const ACCOUNT_ONE_ADDRESS = '0x1111111111111111111111111111111111111111' as Hex;
const ACCOUNT_TWO_ADDRESS = '0x2222222222222222222222222222222222222222' as Hex;

function buildAccount(id: string, address: string) {
  return {
    address,
    id,
    metadata: {
      importTime: 0,
      name: id,
      keyring: { type: 'HD Key Tree' },
      lastSelected: 0,
    },
    options: {},
    methods: ['eth_signTransaction'],
    scopes: ['eip155:0'],
    type: 'eip155:eoa',
  };
}

function createHarness({
  accountOverride,
  from = CONTRACT_INTERACTION_SENDER_ADDRESS as Hex,
  transactionType,
}: {
  accountOverride?: string;
  from?: Hex;
  transactionType: TransactionType;
}) {
  const transaction = {
    ...genUnapprovedContractInteractionConfirmation({ address: from }),
    type: transactionType,
  } as TransactionMeta;

  const state = getMockConfirmStateForTransaction(transaction, {
    appState: {},
    metamask: {
      internalAccounts: {
        accounts: {
          [ACCOUNT_ONE_ID]: buildAccount(ACCOUNT_ONE_ID, ACCOUNT_ONE_ADDRESS),
          [ACCOUNT_TWO_ID]: buildAccount(ACCOUNT_TWO_ID, ACCOUNT_TWO_ADDRESS),
        },
        selectedAccount: ACCOUNT_ONE_ID,
      },
      accountIdByAddress: {
        [ACCOUNT_ONE_ADDRESS]: ACCOUNT_ONE_ID,
        [ACCOUNT_TWO_ADDRESS]: ACCOUNT_TWO_ID,
      },
      transactionData: accountOverride
        ? { [transaction.id]: { accountOverride } }
        : {},
    },
  });

  const store = configureStore(state);
  let currentConfirmation = transaction;

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>
      <ConfirmContext.Provider
        value={{ currentConfirmation } as ReturnType<typeof Object>}
      >
        {children}
      </ConfirmContext.Provider>
    </Provider>
  );

  return {
    setCurrentConfirmation(next: TransactionMeta) {
      currentConfirmation = next;
    },
    store,
    transaction,
    wrapper,
  };
}

describe('usePayRecipientAccountMetrics', () => {
  // @ts-expect-error This is missing from the Mocha type definitions
  it.each([
    [TransactionType.perpsDeposit, 'crypto', 'perps'],
    [TransactionType.perpsLighterDeposit, 'crypto', 'perps'],
    [TransactionType.perpsDepositAndOrder, 'crypto', 'perps'],
    [TransactionType.perpsLighterDepositAndOrder, 'crypto', 'perps'],
    [TransactionType.predictDeposit, 'crypto', 'predict'],
    [TransactionType.predictDepositAndOrder, 'crypto', 'predict'],
    [TransactionType.moneyAccountDeposit, 'crypto', 'money-account'],
    [TransactionType.membershipSubscription, 'crypto', 'money-account'],
    [TransactionType.perpsWithdraw, 'money-account', 'money-account'],
    [TransactionType.perpsLighterWithdraw, 'crypto', 'crypto'],
    [TransactionType.predictWithdraw, 'crypto', 'crypto'],
    [TransactionType.musdConversion, 'crypto', 'crypto'],
  ])(
    'resolves recipient section for %s with payWithSection %s to %s',
    (
      transactionType: TransactionType,
      payWithSection: string,
      expectedSection: string,
    ) => {
      const { wrapper } = createHarness({ transactionType });
      const { result } = renderHook(
        () => usePayRecipientAccountMetrics(payWithSection, true),
        { wrapper },
      );

      expect(result.current).toStrictEqual({
        presented: expectedSection,
        selected: expectedSection,
        switchCount: 0,
      });
    },
  );

  it('does not capture presented when hasPayToken is false', () => {
    const { wrapper } = createHarness({
      transactionType: TransactionType.perpsDeposit,
    });
    const { result } = renderHook(
      () => usePayRecipientAccountMetrics('crypto', false),
      { wrapper },
    );

    expect(result.current).toStrictEqual({
      presented: undefined,
      selected: 'perps',
      switchCount: 0,
    });
  });

  it('waits for accountOverride before presenting moneyAccountWithdraw', () => {
    const { wrapper: withoutOverride } = createHarness({
      transactionType: TransactionType.moneyAccountWithdraw,
    });
    const { result } = renderHook(
      () => usePayRecipientAccountMetrics('crypto', true),
      { wrapper: withoutOverride },
    );

    expect(result.current).toStrictEqual({
      presented: undefined,
      selected: 'crypto',
      switchCount: 0,
    });

    const { wrapper: withOverride } = createHarness({
      accountOverride: ACCOUNT_ONE_ID,
      transactionType: TransactionType.moneyAccountWithdraw,
    });
    const { result: readyResult } = renderHook(
      () => usePayRecipientAccountMetrics('crypto', true),
      { wrapper: withOverride },
    );

    expect(readyResult.current).toStrictEqual({
      presented: 'crypto',
      selected: 'crypto',
      switchCount: 0,
    });
  });

  it('increments switchCount when perpsWithdraw recipient section changes', () => {
    const { wrapper } = createHarness({
      transactionType: TransactionType.perpsWithdraw,
    });

    const { result, rerender } = renderHook(
      ({ payWithSection }: { payWithSection: string }) =>
        usePayRecipientAccountMetrics(payWithSection, true),
      {
        initialProps: { payWithSection: 'crypto' },
        wrapper,
      },
    );

    expect(result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'crypto',
      switchCount: 0,
    });

    rerender({ payWithSection: 'money-account' });

    expect(result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'money-account',
      switchCount: 1,
    });
  });

  it('increments switchCount when perpsDeposit destination account changes', () => {
    const { setCurrentConfirmation, transaction, wrapper } = createHarness({
      from: ACCOUNT_ONE_ADDRESS,
      transactionType: TransactionType.perpsDeposit,
    });

    const { result, rerender } = renderHook(
      () => usePayRecipientAccountMetrics('crypto', true),
      { wrapper },
    );

    expect(result.current).toStrictEqual({
      presented: 'perps',
      selected: 'perps',
      switchCount: 0,
    });

    setCurrentConfirmation({
      ...transaction,
      txParams: {
        ...transaction.txParams,
        from: ACCOUNT_TWO_ADDRESS,
      },
    });
    rerender();

    expect(result.current).toStrictEqual({
      presented: 'perps',
      selected: 'perps',
      switchCount: 1,
    });
  });

  it('increments switchCount when moneyAccountWithdraw recipient account override changes', () => {
    const { store, transaction, wrapper } = createHarness({
      accountOverride: ACCOUNT_ONE_ID,
      transactionType: TransactionType.moneyAccountWithdraw,
    });

    const { result } = renderHook(
      () => usePayRecipientAccountMetrics('crypto', true),
      { wrapper },
    );

    expect(result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'crypto',
      switchCount: 0,
    });

    act(() => {
      store.dispatch({
        type: 'UPDATE_METAMASK_STATE',
        value: {
          transactionData: {
            [transaction.id]: { accountOverride: ACCOUNT_TWO_ID },
          },
        },
      });
    });

    expect(result.current).toStrictEqual({
      presented: 'crypto',
      selected: 'crypto',
      switchCount: 1,
    });
  });
});
