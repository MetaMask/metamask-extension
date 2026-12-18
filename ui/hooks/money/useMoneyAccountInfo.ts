import { useQuery } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import type { Hex } from '@metamask/byte-utils';
import { selectMoneyAccountFeatureEnabled } from '../../selectors/money/money-account-feature-flags';
import { getUseExternalServices } from '../../selectors';
import type { RouteMessengerInstance } from '../../pages/money/messenger';
import {
  selectPrimaryMoneyAccount,
  type PrimaryMoneyAccount,
} from '../../selectors/money-account';
import { useMessenger } from '../useMessenger';

/**
 * The Money Account.
 *
 * Mobile's `primaryMoneyAccount` is the account object held by
 * `MoneyAccountController`; every consumer of it reads `?.address`.
 *
 * The address is always present, because the availability gate derives it from
 * the seed and will not report an available account without one. The rest of
 * the account object is whatever `MoneyAccountController` holds, and is
 * `undefined` until it has created the keyring — which the gate does not wait
 * for, so there is a window where the account is known to be usable but the
 * controller has not caught up. Modelling that as optional keeps the address,
 * which is all any current consumer reads, unconditional.
 */
export type MoneyAccount = {
  address: Hex;
} & Partial<Omit<PrimaryMoneyAccount, 'address'>>;

export type UseMoneyAccountInfoResult = {
  /**
   * Whether the Money Account feature is usable: the remote flag is on *and*
   * basic functionality (`useExternalServices`) is on. The toggle is folded in
   * here so every consumer inherits it from this single check.
   */
  isMoneyAccountFeatureEnabled: boolean;
  hasMoneyAccount: boolean;
  /** The Money Account. Present when the address is derivable, even for geo-ineligible users. */
  primaryMoneyAccount: MoneyAccount | undefined;
  /**
   * Whether the user didn't meet the geolocation eligibility criteria.
   * When true, the user may still have a balance to display, but
   * cannot perform Money operations.
   */
  isGeoIneligible: boolean;
};

/**
 * Query key for the background availability gate.
 */
export const MONEY_ACCOUNT_AVAILABILITY_QUERY_KEY = [
  'moneyAccountAvailability',
] as const;

const UNAVAILABLE: UseMoneyAccountInfoResult = {
  isMoneyAccountFeatureEnabled: false,
  hasMoneyAccount: false,
  primaryMoneyAccount: undefined,
  isGeoIneligible: false,
};

/**
 * @returns The feature flag, whether a money account exists, and its address.
 */
export function useMoneyAccountInfo(): UseMoneyAccountInfoResult {
  const isBasicFunctionalityEnabled = useSelector(getUseExternalServices);
  const isMoneyAccountFeatureEnabled =
    useSelector(selectMoneyAccountFeatureEnabled) &&
    Boolean(isBasicFunctionalityEnabled);
  const messenger = useMessenger<RouteMessengerInstance>();

  // The controller's account, when it has one. Never a substitute for the gate:
  // a created keyring says nothing about whether the account was upgraded, so
  // it cannot decide `hasMoneyAccount`.
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);

  // Skipped entirely when the feature is off (flag off or basic functionality
  // off), mirroring the background gate's own ordering: such a user costs no
  // seed access, no RPC, and no geolocation fetch.
  const { data: availability } = useQuery({
    queryKey: MONEY_ACCOUNT_AVAILABILITY_QUERY_KEY,
    queryFn: () =>
      messenger.call('MoneyAccountAvailabilityService:getAvailability'),
    enabled: isMoneyAccountFeatureEnabled,
  });

  if (!isMoneyAccountFeatureEnabled) {
    // A disabled query keeps serving whatever it last cached, so the flag is
    // required here too
    return UNAVAILABLE;
  }

  const isGeoIneligible =
    availability?.isAvailable === false && Boolean(availability.address);

  return {
    isMoneyAccountFeatureEnabled,
    hasMoneyAccount: availability?.isAvailable ?? false,
    // Return the account if available, OR if unavailable but has an address
    // (so the balance breakdown can show their existing balance).
    primaryMoneyAccount: availability?.address
      ? { ...primaryMoneyAccount, address: availability.address }
      : undefined,
    isGeoIneligible,
  };
}

export default useMoneyAccountInfo;
