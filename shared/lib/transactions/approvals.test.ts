import { Interface } from '@ethersproject/abi';
import {
  buildApproveTransactionData,
  buildIncreaseAllowanceTransactionData,
  buildPermit2ApproveTransactionData,
} from '../../../test/data/confirmations/token-approve';
import {
  buildApprovalForAllResetData,
  buildErc20ApprovalResetData,
  buildErc721ApprovalResetData,
  buildPermit2ApprovalResetData,
  updateApprovalAmount,
} from './approvals';

const SPENDER_MOCK = '0x0c54FcCd2e384b4BB6f2E405Bf5Cbc15a017AaFb';
const TOKEN_ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const AMOUNT_MOCK = 123;
const EXPIRATION_MOCK = 456;

describe('Approvals Utils', () => {
  describe('updateApprovalAmount', () => {
    it('updates legacy approval amount', () => {
      expect(
        updateApprovalAmount(
          buildApproveTransactionData(SPENDER_MOCK, AMOUNT_MOCK),
          1.23,
          5,
        ),
      ).toStrictEqual(buildApproveTransactionData(SPENDER_MOCK, 123000));
    });

    it('updates increaseAllowance amount', () => {
      expect(
        updateApprovalAmount(
          buildIncreaseAllowanceTransactionData(SPENDER_MOCK, AMOUNT_MOCK),
          1.23,
          5,
        ),
      ).toStrictEqual(
        buildIncreaseAllowanceTransactionData(SPENDER_MOCK, 123000),
      );
    });

    it('does not throw when newAmount has more than 15 significant digits', () => {
      // 17 decimals so that newAmount * 10^decimals is an integer smallest-unit amount.
      expect(() =>
        updateApprovalAmount(
          buildApproveTransactionData(SPENDER_MOCK, AMOUNT_MOCK),
          0.07086574003221964,
          17,
        ),
      ).not.toThrow();
    });

    it('updates Permit2 approval amount', () => {
      expect(
        updateApprovalAmount(
          buildPermit2ApproveTransactionData(
            SPENDER_MOCK,
            TOKEN_ADDRESS_MOCK,
            AMOUNT_MOCK,
            EXPIRATION_MOCK,
          ),
          1.23,
          5,
        ),
      ).toStrictEqual(
        buildPermit2ApproveTransactionData(
          SPENDER_MOCK,
          TOKEN_ADDRESS_MOCK,
          123000,
          EXPIRATION_MOCK,
        ),
      );
    });
  });

  describe('buildErc20ApprovalResetData', () => {
    it('encodes approve(spender, 0)', () => {
      const iface = new Interface(['function approve(address,uint256)']);
      const [spender, amount] = iface.decodeFunctionData(
        'approve',
        buildErc20ApprovalResetData(SPENDER_MOCK),
      );

      expect(spender).toBe(SPENDER_MOCK);
      expect(amount.toString()).toBe('0');
    });
  });

  describe('buildErc721ApprovalResetData', () => {
    it('encodes approve(address(0), tokenId)', () => {
      const iface = new Interface(['function approve(address,uint256)']);
      const [approved, tokenId] = iface.decodeFunctionData(
        'approve',
        buildErc721ApprovalResetData('0x1f'),
      );

      expect(approved).toBe('0x0000000000000000000000000000000000000000');
      expect(tokenId.toString()).toBe('31');
    });
  });

  describe('buildPermit2ApprovalResetData', () => {
    it('encodes approve(token, spender, 0, 0)', () => {
      const iface = new Interface([
        'function approve(address,address,uint160,uint48)',
      ]);
      const [token, spender, amount, expiration] = iface.decodeFunctionData(
        'approve',
        buildPermit2ApprovalResetData(TOKEN_ADDRESS_MOCK, SPENDER_MOCK),
      );

      expect(token.toLowerCase()).toBe(TOKEN_ADDRESS_MOCK.toLowerCase());
      expect(spender).toBe(SPENDER_MOCK);
      expect(amount.toString()).toBe('0');
      expect(expiration.toString()).toBe('0');
    });
  });

  describe('buildApprovalForAllResetData', () => {
    it('encodes setApprovalForAll(operator, false)', () => {
      const iface = new Interface(['function setApprovalForAll(address,bool)']);
      const [operator, approved] = iface.decodeFunctionData(
        'setApprovalForAll',
        buildApprovalForAllResetData(SPENDER_MOCK),
      );

      expect(operator).toBe(SPENDER_MOCK);
      expect(approved).toBe(false);
    });
  });
});
