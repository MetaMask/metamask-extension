import type { Hex } from '@metamask/byte-utils';

/**
 * Whether this user has a usable Money Account, and its address when derivable.
 *
 * When unavailable (geo-blocked, unknown location, etc.), the address is still
 * returned so the UI can show the user's existing balance.
 */
export type MoneyAccountAvailability =
  | { isAvailable: true; address: Hex }
  | { isAvailable: false; address?: Hex };
