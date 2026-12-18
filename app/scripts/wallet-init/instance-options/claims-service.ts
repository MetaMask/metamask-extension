import type { WalletOptions } from '@metamask/wallet';
import { loadShieldConfig } from '../../../../shared/lib/shield/config';

type ClaimsServiceInstanceOptions = NonNullable<
  WalletOptions['instanceOptions']['claimsService']
>;

/**
 * Builds the service options required by the wallet-owned ClaimsController.
 *
 * @returns The ClaimsService instance options.
 */
export function getClaimsServiceInstanceOptions(): ClaimsServiceInstanceOptions {
  const { claimsApiUrl } = loadShieldConfig();

  return {
    baseUrl: claimsApiUrl,
    // Unbound fetch throws "Illegal invocation" in the service worker.
    fetchFunction: globalThis.fetch.bind(globalThis),
  };
}
