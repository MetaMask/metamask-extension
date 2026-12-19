import { Interface } from '@ethersproject/abi';
import { isStrictHexString, type Hex } from '@metamask/byte-utils';
import { TELLER_ABI } from '@metamask/money-account-utils';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import { isAddress } from 'ethers/lib/utils';
import { ActiveSubscriptionStatuses } from '../../../../../shared/constants/subscriptions';
import { getMoneyAccountPremiumVaultConfig } from '../../../../../shared/lib/money/vault-config';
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
 * eligibility. True when the premium vault config targets `chainId` and the
 * Money Account Plus subscription is active, trialing, provisional, or past
 * due.
 *
 * @param messenger - Messenger used to read feature flags and subscriptions.
 * @param chainId - Deposit chain.
 * @returns Whether the premium route is a candidate for this deposit.
 */
export function isPremiumDepositCandidate(
  messenger: MoneyPayMessenger,
  chainId: Hex,
): boolean {
  const { remoteFeatureFlags } = messenger.call(
    'RemoteFeatureFlagController:getState',
  );
  const premiumVaultConfig =
    getMoneyAccountPremiumVaultConfig(remoteFeatureFlags);
  if (premiumVaultConfig?.chainId.toLowerCase() !== chainId.toLowerCase()) {
    return false;
  }

  const { subscriptions } = messenger.call('SubscriptionController:getState');
  const plusSubscription = subscriptions?.find((subscription) =>
    subscription.products.some(
      (product) => product.name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
    ),
  );

  return Boolean(
    plusSubscription &&
    PREMIUM_DEPOSIT_CANDIDATE_STATUSES.has(plusSubscription.status),
  );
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
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${ERROR_PREFIX}${message}`, { cause: error });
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
