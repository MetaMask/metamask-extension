import { Interface } from '@ethersproject/abi';
import { isStrictHexString, type Hex } from '@metamask/byte-utils';
import { TELLER_ABI } from '@metamask/money-account-utils';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import { isAddress } from 'ethers/lib/utils';
import { ActiveSubscriptionStatuses } from '../../../../../shared/constants/subscriptions';
import {
  createSentryError,
  extractMessageFromUnknownError,
} from '../../../../../shared/lib/error';
import {
  getMoneyAccountPremiumVaultConfig,
  type MoneyAccountVaultConfig,
} from '../../../../../shared/lib/money/vault-config';
import { getVaultWhitelistSignature } from '../../transaction/sentinel-api';
import type { MoneyPayMessenger } from './pay-context';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const ERROR_PREFIX = 'Premium Deposit: ';

const PREMIUM_DEPOSIT_CANDIDATE_STATUSES = new Set<string>([
  ...ActiveSubscriptionStatuses,
  SUBSCRIPTION_STATUSES.pastDue,
]);

// shortcut: local premium encoding, move to money-account-utils when Core adds it
const PREMIUM_TELLER_ABI = [
  'function deposit((address depositAsset, uint256 depositAmount, uint256 minimumMint) params, address to, address referralAddress, (uint256 deadline, bytes signature) compliance) payable returns (uint256 shares)',
];

const baseTellerInterface = new Interface(TELLER_ABI);
const premiumTellerInterface = new Interface(PREMIUM_TELLER_ABI);

export type PremiumDepositAuthorization = {
  deadline: number;
  signature: Hex;
};

/**
 * Pre-filters deposits before consulting Sentinel for authoritative
 * eligibility. Returns the premium vault config when it targets `chainId` and
 * the Money Account Plus subscription is active, trialing, provisional, or past
 * due.
 *
 * @param messenger - Messenger used to read feature flags and subscriptions.
 * @param chainId - Deposit chain.
 * @returns The premium vault config, or `undefined` when the premium route is
 * not a candidate for this deposit.
 */
export function getPremiumDepositVaultConfig(
  messenger: MoneyPayMessenger,
  chainId: Hex,
): MoneyAccountVaultConfig | undefined {
  const { remoteFeatureFlags } = messenger.call(
    'RemoteFeatureFlagController:getState',
  );
  const premiumVaultConfig =
    getMoneyAccountPremiumVaultConfig(remoteFeatureFlags);
  if (premiumVaultConfig?.chainId.toLowerCase() !== chainId.toLowerCase()) {
    return undefined;
  }

  const { subscriptions } = messenger.call('SubscriptionController:getState');
  const hasEligiblePlusSubscription = subscriptions?.some(
    (subscription) =>
      PREMIUM_DEPOSIT_CANDIDATE_STATUSES.has(subscription.status) &&
      subscription.products.some(
        (product) => product.name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      ),
  );
  return hasEligiblePlusSubscription ? premiumVaultConfig : undefined;
}

/**
 * Whether a deposit on `chainId` is a premium route candidate. See
 * {@link getPremiumDepositVaultConfig}.
 *
 * @param messenger - Messenger used to read feature flags and subscriptions.
 * @param chainId - Deposit chain.
 * @returns Whether the premium route is a candidate for this deposit.
 */
export function isPremiumDepositCandidate(
  messenger: MoneyPayMessenger,
  chainId: Hex,
): boolean {
  return Boolean(getPremiumDepositVaultConfig(messenger, chainId));
}

/**
 * Requests Sentinel authorization for the exact settled mUSD amount received
 * by the Money Account. Throws on service failures so the mUSD stays in the
 * Money Account for CHOMP to deposit.
 *
 * @param chainId - Deposit chain.
 * @param address - Money Account sending and receiving the deposit.
 * @param amount - Settled raw mUSD amount.
 * @returns Compliance authorization, or `undefined` when Sentinel marks the
 * account ineligible.
 * @throws If `address` is not a valid address, or the Sentinel request fails.
 * The message has the `Premium Deposit: ` prefix and `cause` holds the original
 * error.
 */
export async function getPremiumDepositAuthorization(
  chainId: Hex,
  address: string | undefined,
  amount: string,
): Promise<PremiumDepositAuthorization | undefined> {
  try {
    if (!isStrictHexString(address) || !isAddress(address)) {
      throw new Error('Invalid Money Account address');
    }

    const result = await getVaultWhitelistSignature(chainId, address, amount);
    if (result.eligible) {
      return {
        deadline: result.deadline,
        signature: result.signature,
      };
    }

    return undefined;
  } catch (error) {
    throw createSentryError(
      `${ERROR_PREFIX}${extractMessageFromUnknownError(error)}`,
      error,
    );
  }
}

/**
 * Re-encodes base teller `deposit` calldata into the premium teller `deposit`
 * calldata, preserving `minimumMint` and attaching the Sentinel compliance
 * tuple.
 *
 * @param baseDepositData - Base teller deposit calldata from Core.
 * @param recipient - Money Account receiving the vault shares.
 * @param auth - Sentinel compliance deadline and signature.
 * @returns Encoded premium teller `deposit` calldata.
 */
export function encodePremiumDeposit(
  baseDepositData: Hex,
  recipient: Hex,
  auth: PremiumDepositAuthorization,
): Hex {
  const [depositAsset, depositAmount, minimumMint] =
    baseTellerInterface.decodeFunctionData('deposit', baseDepositData);

  return premiumTellerInterface.encodeFunctionData('deposit', [
    [depositAsset, depositAmount, minimumMint],
    recipient,
    ZERO_ADDRESS,
    [auth.deadline, auth.signature],
  ]) as Hex;
}
