import type { Hex } from '@metamask/utils';
import type { RouteMessenger } from '../messengers/route-messenger';
import { useAsyncResult } from './useAsync';
import { useMessenger } from './useMessenger';

export type PQAlgorithmSupportMessenger = RouteMessenger<
  'TransactionController:getPQKeyringTypes',
  never
>;

/**
 * EXPERIMENTAL. Get the types of the post-quantum keyrings whose algorithms
 * are supported on a chain.
 *
 * @param chainId - Chain ID.
 * @param isAccount - Whether to get the keyrings of post-quantum accounts,
 * rather than of keys registered by upgrades.
 * @returns Supported keyring types, undefined until loaded or if the request
 * failed, and whether loading.
 */
export function usePQAlgorithmSupport(
  chainId?: Hex,
  isAccount = false,
): {
  loading: boolean;
  supported: string[] | undefined;
} {
  const messenger = useMessenger<PQAlgorithmSupportMessenger>();

  const { pending, value } = useAsyncResult(
    async () =>
      chainId
        ? await messenger.call('TransactionController:getPQKeyringTypes', {
            chainId,
            isAccount,
          })
        : undefined,
    [chainId, isAccount, messenger],
  );

  return { loading: pending, supported: value };
}
