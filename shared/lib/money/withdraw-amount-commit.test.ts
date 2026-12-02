import { Interface } from '@ethersproject/abi';
import { abiERC20 } from '@metamask/metamask-eth-abis';
import { MUSD_TOKEN_ADDRESS } from '@metamask/money-account-utils';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { CaipAssetType, Hex } from '@metamask/utils';
import { CHAIN_IDS } from '../../constants/network';
import {
  getMoneyAccountWithdrawTransferTarget,
  isDirectMoneyAccountWithdraw,
  isQuotedMoneyAccountWithdraw,
  isSelfTransferMoneyAccountWithdraw,
} from './withdraw-amount-commit';

const MONEY_ACCOUNT_ADDRESS =
  '0x111111111111111111111111111111111111abcd' as Hex;
const RECIPIENT_ADDRESS = '0x2222222222222222222222222222222222222222' as Hex;
const TELLER_ADDRESS = '0x3333333333333333333333333333333333333333' as Hex;
const USDC_MONAD_ADDRESS = '0x4444444444444444444444444444444444444444' as Hex;
const POLYGON_POL_ASSET_ID = 'eip155:137/slip44:966' as CaipAssetType;
const MONAD_MUSD_ASSET_ID =
  `eip155:143/erc20:${MUSD_TOKEN_ADDRESS}` as CaipAssetType;
const MAINNET_MUSD_ASSET_ID =
  `eip155:1/erc20:${MUSD_TOKEN_ADDRESS}` as CaipAssetType;
const MONAD_USDC_ASSET_ID =
  `eip155:143/erc20:${USDC_MONAD_ADDRESS}` as CaipAssetType;
const SOLANA_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501' as CaipAssetType;

const ERC20_INTERFACE = new Interface(abiERC20);

function encodeTransfer(to: Hex, amount = '1000000'): Hex {
  return ERC20_INTERFACE.encodeFunctionData('transfer', [to, amount]) as Hex;
}

function buildWithdrawBatch({
  chainId = CHAIN_IDS.MONAD,
  from = MONEY_ACCOUNT_ADDRESS,
  transferTo = RECIPIENT_ADDRESS,
  transferData,
  nestedTransactions,
  type = TransactionType.batch,
}: {
  chainId?: Hex;
  from?: Hex;
  transferTo?: Hex;
  transferData?: Hex;
  nestedTransactions?: TransactionMeta['nestedTransactions'];
  type?: TransactionType;
} = {}): TransactionMeta {
  return {
    id: 'withdraw-tx-1',
    chainId,
    networkClientId: 'monad-mainnet',
    status: TransactionStatus.unapproved,
    time: 0,
    type,
    txParams: { from },
    nestedTransactions: nestedTransactions ?? [
      {
        to: TELLER_ADDRESS,
        data: '0xabcd1234',
        type: TransactionType.moneyAccountWithdraw,
      },
      {
        to: MUSD_TOKEN_ADDRESS,
        data: transferData ?? encodeTransfer(transferTo),
        type: TransactionType.tokenMethodTransfer,
      },
    ],
  };
}

describe('withdraw-amount-commit', () => {
  describe('isDirectMoneyAccountWithdraw', () => {
    it('returns true when no payment token is selected', () => {
      expect(
        isDirectMoneyAccountWithdraw({
          paymentToken: undefined,
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(true);
    });

    it('returns true when payment token matches same-chain mUSD', () => {
      expect(
        isDirectMoneyAccountWithdraw({
          paymentToken: {
            address: `0x${MUSD_TOKEN_ADDRESS.slice(2).toUpperCase()}` as Hex,
            chainId: CHAIN_IDS.MONAD,
          },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(true);
    });

    it('returns true when nestedTransactions is absent and token matches chain mUSD', () => {
      const tx = buildWithdrawBatch({
        nestedTransactions: [],
        type: TransactionType.moneyAccountWithdraw,
      });

      expect(
        isDirectMoneyAccountWithdraw({
          paymentToken: {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
          },
          transaction: tx,
        }),
      ).toBe(true);
    });

    it('returns false when payment token is a different token on the same chain', () => {
      expect(
        isDirectMoneyAccountWithdraw({
          paymentToken: {
            address: USDC_MONAD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
          },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(false);
    });

    it('returns false when payment token is mUSD on a different chain', () => {
      expect(
        isDirectMoneyAccountWithdraw({
          paymentToken: {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MAINNET,
          },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(false);
    });
  });

  describe('isQuotedMoneyAccountWithdraw', () => {
    it('returns false for non-withdraw transactions', () => {
      const tx: TransactionMeta = {
        id: 'deposit-1',
        chainId: CHAIN_IDS.MONAD,
        networkClientId: 'monad-mainnet',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: MONEY_ACCOUNT_ADDRESS },
        type: TransactionType.moneyAccountDeposit,
      };

      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: { assetId: POLYGON_POL_ASSET_ID },
          transaction: tx,
        }),
      ).toBe(false);
    });

    it('returns false when no payment token is selected', () => {
      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: undefined,
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(false);
    });

    it('returns false when payment token is same-chain mUSD', () => {
      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: { assetId: MONAD_MUSD_ASSET_ID },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(false);
    });

    it('returns true when payment token is another token on Monad', () => {
      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: { assetId: MONAD_USDC_ASSET_ID },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(true);
    });

    it('returns true when payment token is on another chain', () => {
      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: { assetId: POLYGON_POL_ASSET_ID },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(true);
    });

    it('returns true when payment token is mUSD on another chain', () => {
      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: { assetId: MAINNET_MUSD_ASSET_ID },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(true);
    });

    it('returns true when payment token is a non-EVM asset', () => {
      expect(
        isQuotedMoneyAccountWithdraw({
          paymentToken: { assetId: SOLANA_ASSET_ID },
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(true);
    });
  });

  describe('isSelfTransferMoneyAccountWithdraw', () => {
    it('returns true when nested transfer pays txParams.from', () => {
      const tx = buildWithdrawBatch({
        from: `0x${MONEY_ACCOUNT_ADDRESS.slice(2).toUpperCase()}` as Hex,
        transferTo: MONEY_ACCOUNT_ADDRESS,
      });

      expect(isSelfTransferMoneyAccountWithdraw(tx)).toBe(true);
    });

    it('returns false when nested transfer pays another recipient', () => {
      const tx = buildWithdrawBatch({
        from: MONEY_ACCOUNT_ADDRESS,
        transferTo: RECIPIENT_ADDRESS,
      });

      expect(isSelfTransferMoneyAccountWithdraw(tx)).toBe(false);
    });

    it('returns false for non-withdraw transactions', () => {
      const tx: TransactionMeta = {
        id: 'send-1',
        chainId: CHAIN_IDS.MONAD,
        networkClientId: 'monad-mainnet',
        status: TransactionStatus.unapproved,
        time: 0,
        txParams: { from: MONEY_ACCOUNT_ADDRESS },
        type: TransactionType.simpleSend,
      };

      expect(isSelfTransferMoneyAccountWithdraw(tx)).toBe(false);
    });

    it('returns false when nested transfer calldata is empty', () => {
      const tx = buildWithdrawBatch({
        transferData: '0x' as Hex,
      });

      expect(isSelfTransferMoneyAccountWithdraw(tx)).toBe(false);
    });
  });

  describe('getMoneyAccountWithdrawTransferTarget', () => {
    it('returns recipient for same-chain mUSD', () => {
      expect(
        getMoneyAccountWithdrawTransferTarget({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          paymentToken: {
            address: MUSD_TOKEN_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
          },
          recipient: RECIPIENT_ADDRESS,
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(RECIPIENT_ADDRESS);
    });

    it('returns moneyAccountAddress for another token or chain', () => {
      expect(
        getMoneyAccountWithdrawTransferTarget({
          moneyAccountAddress: MONEY_ACCOUNT_ADDRESS,
          paymentToken: {
            address: USDC_MONAD_ADDRESS,
            chainId: CHAIN_IDS.MONAD,
          },
          recipient: RECIPIENT_ADDRESS,
          transaction: buildWithdrawBatch(),
        }),
      ).toBe(MONEY_ACCOUNT_ADDRESS);
    });
  });
});
