import { it } from '@jest/globals';
import { defaultAbiCoder, Interface } from '@ethersproject/abi';
import type { Hex } from '@metamask/byte-utils';
import { TELLER_ABI } from '@metamask/money-account-utils';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
  type SubscriptionStatus,
} from '@metamask/subscription-controller';
import { getVaultWhitelistSignature } from '../../transaction/sentinel-api';
import {
  encodePremiumDeposit,
  getPremiumDepositAuthorization,
  isPremiumDepositCandidate,
} from './premium-deposit';
import {
  createMoneyPayMessengerMock,
  MONEY_ACCOUNT_ADDRESS_MOCK,
  VAULT_CONFIG_MOCK,
} from './test-mocks';

jest.mock('../../transaction/sentinel-api', () => ({
  getVaultWhitelistSignature: jest.fn(),
}));

const getVaultWhitelistSignatureMock = jest.mocked(getVaultWhitelistSignature);

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const PREMIUM_VAULT_CONFIG_MOCK = {
  ...VAULT_CONFIG_MOCK,
  boringVault: '0x1111111111111111111111111111111111111111' as Hex,
  tellerAddress: '0x2222222222222222222222222222222222222222' as Hex,
  accountantAddress: '0x3333333333333333333333333333333333333333' as Hex,
  lensAddress: '0x4444444444444444444444444444444444444444' as Hex,
};

function createPlusSubscription(status: SubscriptionStatus) {
  return {
    id: 'sub-1',
    status,
    products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
  };
}

describe('premium-deposit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('isPremiumDepositCandidate', () => {
    it.each([
      SUBSCRIPTION_STATUSES.active,
      SUBSCRIPTION_STATUSES.trialing,
      SUBSCRIPTION_STATUSES.provisional,
      SUBSCRIPTION_STATUSES.pastDue,
    ])('returns true when Plus subscription status is %s', (status) => {
      const { messenger } = createMoneyPayMessengerMock({
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
          moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
        },
        subscriptions: [createPlusSubscription(status)],
      });

      expect(
        isPremiumDepositCandidate(messenger, VAULT_CONFIG_MOCK.chainId),
      ).toBe(true);
    });

    it.each([
      SUBSCRIPTION_STATUSES.paused,
      SUBSCRIPTION_STATUSES.canceled,
      SUBSCRIPTION_STATUSES.unpaid,
      SUBSCRIPTION_STATUSES.awaitingFunds,
    ])('returns false when Plus subscription status is %s', (status) => {
      const { messenger } = createMoneyPayMessengerMock({
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
          moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
        },
        subscriptions: [createPlusSubscription(status)],
      });

      expect(
        isPremiumDepositCandidate(messenger, VAULT_CONFIG_MOCK.chainId),
      ).toBe(false);
    });

    it('returns true when an active Plus subscription follows a canceled one', () => {
      const { messenger } = createMoneyPayMessengerMock({
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
          moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
        },
        subscriptions: [
          createPlusSubscription(SUBSCRIPTION_STATUSES.canceled),
          createPlusSubscription(SUBSCRIPTION_STATUSES.active),
        ],
      });

      expect(
        isPremiumDepositCandidate(messenger, VAULT_CONFIG_MOCK.chainId),
      ).toBe(true);
    });

    it('returns false when there is no Plus subscription', () => {
      const { messenger } = createMoneyPayMessengerMock({
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
          moneyAccountPremiumVaultConfig: PREMIUM_VAULT_CONFIG_MOCK,
        },
        subscriptions: [
          {
            id: 'sub-shield',
            status: SUBSCRIPTION_STATUSES.active,
            products: [{ name: PRODUCT_TYPES.SHIELD }],
          },
        ],
      });

      expect(
        isPremiumDepositCandidate(messenger, VAULT_CONFIG_MOCK.chainId),
      ).toBe(false);
    });

    it('returns false when the premium vault config targets another chain', () => {
      const { messenger } = createMoneyPayMessengerMock({
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
          moneyAccountPremiumVaultConfig: {
            ...PREMIUM_VAULT_CONFIG_MOCK,
            chainId: '0x1',
          },
        },
        subscriptions: [createPlusSubscription(SUBSCRIPTION_STATUSES.active)],
      });

      expect(
        isPremiumDepositCandidate(messenger, VAULT_CONFIG_MOCK.chainId),
      ).toBe(false);
    });

    it('returns false when the premium vault config is missing', () => {
      const { messenger } = createMoneyPayMessengerMock({
        remoteFeatureFlags: {
          moneyAccountVaultConfig: VAULT_CONFIG_MOCK,
        },
        subscriptions: [createPlusSubscription(SUBSCRIPTION_STATUSES.active)],
      });

      expect(
        isPremiumDepositCandidate(messenger, VAULT_CONFIG_MOCK.chainId),
      ).toBe(false);
    });
  });

  describe('getPremiumDepositAuthorization', () => {
    it('returns deadline and signature when Sentinel marks the account eligible', async () => {
      getVaultWhitelistSignatureMock.mockResolvedValueOnce({
        eligible: true,
        deadline: 1800000000,
        signature: '0x1234',
      });

      const result = await getPremiumDepositAuthorization(
        VAULT_CONFIG_MOCK.chainId,
        MONEY_ACCOUNT_ADDRESS_MOCK,
        '1000000',
      );

      expect(getVaultWhitelistSignatureMock).toHaveBeenCalledWith(
        VAULT_CONFIG_MOCK.chainId,
        MONEY_ACCOUNT_ADDRESS_MOCK,
        '1000000',
      );
      expect(result).toStrictEqual({
        deadline: 1800000000,
        signature: '0x1234',
      });
    });

    it('returns undefined when Sentinel marks the account ineligible', async () => {
      getVaultWhitelistSignatureMock.mockResolvedValueOnce({
        eligible: false,
      });

      const result = await getPremiumDepositAuthorization(
        VAULT_CONFIG_MOCK.chainId,
        MONEY_ACCOUNT_ADDRESS_MOCK,
        '1000000',
      );

      expect(result).toBeUndefined();
    });

    it('throws with prefix when Sentinel fails', async () => {
      getVaultWhitelistSignatureMock.mockRejectedValueOnce(
        new Error('Sentinel API: timeout'),
      );

      await expect(
        getPremiumDepositAuthorization(
          VAULT_CONFIG_MOCK.chainId,
          MONEY_ACCOUNT_ADDRESS_MOCK,
          '1000000',
        ),
      ).rejects.toThrow('Premium Deposit: Sentinel API: timeout');
    });

    it.each([undefined, '', '0x1234', 'not-an-address'])(
      'throws without calling Sentinel for invalid address %p',
      async (invalidAddress) => {
        await expect(
          getPremiumDepositAuthorization(
            VAULT_CONFIG_MOCK.chainId,
            invalidAddress,
            '1000000',
          ),
        ).rejects.toThrow('Premium Deposit: Invalid Money Account address');
        expect(getVaultWhitelistSignatureMock).not.toHaveBeenCalled();
      },
    );
  });

  describe('encodePremiumDeposit', () => {
    it('re-encodes base deposit calldata for the premium teller with compliance tuple', () => {
      const baseInterface = new Interface(TELLER_ABI);
      const baseDepositData = baseInterface.encodeFunctionData('deposit', [
        VAULT_CONFIG_MOCK.underlyingToken,
        '500000',
        '998000',
        ZERO_ADDRESS,
      ]) as Hex;

      const encoded = encodePremiumDeposit(
        baseDepositData,
        MONEY_ACCOUNT_ADDRESS_MOCK,
        {
          deadline: 1800000000,
          signature: '0x1234',
        },
      );

      expect(encoded.slice(0, 10)).toBe('0x7bad3765');

      const [deposit, recipient, referralAddress, compliance] =
        defaultAbiCoder.decode(
          [
            'tuple(address,uint256,uint256)',
            'address',
            'address',
            'tuple(uint256,bytes)',
          ],
          `0x${encoded.slice(10)}`,
        );

      expect(deposit[0].toLowerCase()).toBe(
        VAULT_CONFIG_MOCK.underlyingToken.toLowerCase(),
      );
      expect(deposit[1].toString()).toBe('500000');
      expect(deposit[2].toString()).toBe('998000');
      expect(recipient.toLowerCase()).toBe(
        MONEY_ACCOUNT_ADDRESS_MOCK.toLowerCase(),
      );
      expect(referralAddress).toBe(ZERO_ADDRESS);
      expect(compliance[0].toNumber()).toBe(1800000000);
      expect(compliance[1]).toBe('0x1234');
    });
  });
});
