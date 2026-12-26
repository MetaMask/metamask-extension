import { PaymentOverride } from '@metamask/transaction-pay-controller';
import * as BackgroundConnectionModule from '../background-connection';
import {
  updateTransactionPaymentToken,
  setIsMaxAmount,
  setPostQuote,
  setAccountOverride,
  setPaymentOverride,
  createMoneyAccountDepositTransaction,
  createMoneyAccountWithdrawTransaction,
  updateMoneyAccountDepositAmount,
  updateMoneyAccountWithdrawAmount,
  getLastMoneyAccountWithdrawAmount,
  getRejectedMoneyAccountWithdrawAmount,
  subscribeLastMoneyAccountWithdrawAmount,
} from './transaction-pay-controller';

jest.mock('../background-connection');

describe('transaction-pay-controller actions', () => {
  const mockSubmitRequestToBackground = jest.spyOn(
    BackgroundConnectionModule,
    'submitRequestToBackground',
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockSubmitRequestToBackground.mockResolvedValue(undefined);
  });

  describe('updateTransactionPaymentToken', () => {
    it('calls submitRequestToBackground with correct parameters', async () => {
      const params = {
        transactionId: 'tx-123',
        assetId:
          'eip155:1/erc20:0x1234567890abcdef1234567890abcdef12345678' as const,
      };

      await updateTransactionPaymentToken(params);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'TransactionPayController:updatePaymentToken',
        [params],
      );
    });

    it('returns the result from submitRequestToBackground', async () => {
      mockSubmitRequestToBackground.mockResolvedValue(undefined);

      const result = await updateTransactionPaymentToken({
        transactionId: 'tx-123',
        assetId: 'eip155:1/erc20:0x1234567890abcdef1234567890abcdef12345678',
      });

      expect(result).toBeUndefined();
    });
  });

  describe('setIsMaxAmount', () => {
    it('calls submitRequestToBackground with transactionId and true', async () => {
      const transactionId = 'tx-456';

      await setIsMaxAmount(transactionId, true);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayIsMaxAmount',
        [transactionId, true, {}],
      );
    });

    it('calls submitRequestToBackground with transactionId and false', async () => {
      const transactionId = 'tx-789';

      await setIsMaxAmount(transactionId, false);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayIsMaxAmount',
        [transactionId, false, {}],
      );
    });

    it('forwards isMoneyAccountDeposit so Max deposits run non-atomic', async () => {
      await setIsMaxAmount('tx-ma', true, { isMoneyAccountDeposit: true });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayIsMaxAmount',
        ['tx-ma', true, { isMoneyAccountDeposit: true }],
      );
    });
  });

  describe('setPostQuote', () => {
    it('forwards transactionId and options to submitRequestToBackground', async () => {
      await setPostQuote('tx-99', { isHyperliquidSource: true });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayPostQuote',
        ['tx-99', { isHyperliquidSource: true }],
      );
    });

    it('defaults options to an empty object when omitted', async () => {
      await setPostQuote('tx-100');

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayPostQuote',
        ['tx-100', {}],
      );
    });
  });

  describe('setAccountOverride', () => {
    it('calls submitRequestToBackground with setTransactionPayAccountOverride', async () => {
      const transactionId = 'tx-override';
      const accountOverride = 'account-id';

      await setAccountOverride(transactionId, accountOverride);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayAccountOverride',
        [transactionId, accountOverride],
      );
    });
  });

  describe('createMoneyAccountDepositTransaction', () => {
    it('forwards the batch id and selected-account override', async () => {
      const batchId = '0xb47c41d0000000000000000000000000' as const;
      const accountOverride = 'account-id';

      mockSubmitRequestToBackground.mockResolvedValue({
        transactionId: 'tx-deposit',
        batchId,
      });

      await createMoneyAccountDepositTransaction(batchId, accountOverride);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'createMoneyAccountDepositTransaction',
        [batchId, accountOverride],
      );
    });
  });

  describe('createMoneyAccountWithdrawTransaction', () => {
    it('forwards the selected-account override', async () => {
      const accountOverride = 'account-id';

      mockSubmitRequestToBackground.mockResolvedValue({
        transactionId: 'tx-withdraw',
        batchId: '0x1234',
      });

      await createMoneyAccountWithdrawTransaction(accountOverride);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'createMoneyAccountWithdrawTransaction',
        [accountOverride],
      );
    });
  });

  describe('updateMoneyAccountDepositAmount', () => {
    it('forwards the transaction id and human amount', async () => {
      mockSubmitRequestToBackground.mockResolvedValue(true);

      const result = await updateMoneyAccountDepositAmount('tx-deposit', '10');

      expect(result).toBe(true);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'updateMoneyAccountDepositAmount',
        ['tx-deposit', '10'],
      );
    });
  });

  describe('setPaymentOverride', () => {
    it('calls submitRequestToBackground with setTransactionPayPaymentOverride', async () => {
      const transactionId = 'tx-pay-override';
      const refundTo = '0xabcdef1234567890abcdef1234567890abcdef12' as const;

      await setPaymentOverride(transactionId, {
        paymentOverride: PaymentOverride.MoneyAccount,
        refundTo,
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledTimes(1);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayPaymentOverride',
        [
          transactionId,
          {
            paymentOverride: PaymentOverride.MoneyAccount,
            refundTo,
          },
        ],
      );
    });

    it('defaults options to an empty object when omitted', async () => {
      await setPaymentOverride('tx-clear');

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'setTransactionPayPaymentOverride',
        ['tx-clear', { paymentOverride: undefined, refundTo: undefined }],
      );
    });
  });

  describe('updateMoneyAccountWithdrawAmount', () => {
    it('forwards transactionId, amount, and recipient override', async () => {
      const transactionId = 'tx-withdraw';
      const recipientOverride =
        '0xabcdef1234567890abcdef1234567890abcdef12' as const;

      await updateMoneyAccountWithdrawAmount(
        transactionId,
        '0.05',
        recipientOverride,
      );

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'updateMoneyAccountWithdrawAmount',
        [transactionId, '0.05', recipientOverride],
      );
    });

    it('records the last withdraw amount for confirm to re-encode', async () => {
      const transactionId = 'tx-withdraw-last-amount';
      mockSubmitRequestToBackground.mockResolvedValue({ id: transactionId });

      await updateMoneyAccountWithdrawAmount(transactionId, '1.25');

      expect(getLastMoneyAccountWithdrawAmount(transactionId)).toBe('1.25');
    });

    it('records an amount the vaults cannot cover until the next attempt', async () => {
      const transactionId = 'tx-withdraw-refused';
      mockSubmitRequestToBackground.mockRejectedValueOnce(
        new Error('Insufficient Money Account vault balance for withdrawal'),
      );

      await expect(
        updateMoneyAccountWithdrawAmount(transactionId, '5'),
      ).rejects.toThrow('Insufficient Money Account vault balance');
      expect(getRejectedMoneyAccountWithdrawAmount(transactionId)).toBe('5');

      await updateMoneyAccountWithdrawAmount(transactionId, '4');

      expect(
        getRejectedMoneyAccountWithdrawAmount(transactionId),
      ).toBeUndefined();
    });

    it('notifies subscribers once a refused amount is recorded', async () => {
      const transactionId = 'tx-withdraw-notify';
      const seen: (string | undefined)[] = [];
      const unsubscribe = subscribeLastMoneyAccountWithdrawAmount(() =>
        seen.push(getRejectedMoneyAccountWithdrawAmount(transactionId)),
      );
      mockSubmitRequestToBackground.mockRejectedValueOnce(
        new Error('Insufficient Money Account vault balance for withdrawal'),
      );

      await expect(
        updateMoneyAccountWithdrawAmount(transactionId, '5'),
      ).rejects.toThrow('Insufficient');
      unsubscribe();

      expect(seen.at(-1)).toBe('5');
    });

    it('clears a stale refusal when a newer request for the same amount succeeds', async () => {
      const transactionId = 'tx-withdraw-stale-refusal';
      let rejectFirst: (error: Error) => void = () => undefined;
      let resolveSecond: (value: unknown) => void = () => undefined;
      mockSubmitRequestToBackground
        .mockImplementationOnce(
          async () =>
            await new Promise((_resolve, reject) => {
              rejectFirst = reject;
            }),
        )
        .mockImplementationOnce(
          async () =>
            await new Promise((resolve) => {
              resolveSecond = resolve;
            }),
        );

      const first = updateMoneyAccountWithdrawAmount(transactionId, '5').catch(
        () => 'refused',
      );
      const second = updateMoneyAccountWithdrawAmount(transactionId, '5');

      rejectFirst(
        new Error('Insufficient Money Account vault balance for withdrawal'),
      );
      expect(await first).toBe('refused');
      expect(getRejectedMoneyAccountWithdrawAmount(transactionId)).toBe('5');

      resolveSecond({ calls: [] });
      await second;

      expect(
        getRejectedMoneyAccountWithdrawAmount(transactionId),
      ).toBeUndefined();
    });

    it('keeps a refusal for a newer amount when an older amount succeeds', async () => {
      const transactionId = 'tx-withdraw-keep-newer-refusal';
      let resolveFirst: (value: unknown) => void = () => undefined;
      mockSubmitRequestToBackground
        .mockImplementationOnce(
          async () =>
            await new Promise((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockRejectedValueOnce(
          new Error('Insufficient Money Account vault balance for withdrawal'),
        );

      const first = updateMoneyAccountWithdrawAmount(transactionId, '5');
      await expect(
        updateMoneyAccountWithdrawAmount(transactionId, '6'),
      ).rejects.toThrow('Insufficient');

      resolveFirst({ calls: [] });
      await first;

      expect(getRejectedMoneyAccountWithdrawAmount(transactionId)).toBe('6');
    });

    it('does not record an amount when the request fails for another reason', async () => {
      const transactionId = 'tx-withdraw-rpc-error';
      mockSubmitRequestToBackground.mockRejectedValueOnce(
        new Error('RPC error'),
      );

      await expect(
        updateMoneyAccountWithdrawAmount(transactionId, '5'),
      ).rejects.toThrow('RPC error');
      expect(
        getRejectedMoneyAccountWithdrawAmount(transactionId),
      ).toBeUndefined();
    });
  });
});
