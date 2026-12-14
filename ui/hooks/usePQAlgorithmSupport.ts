import type { Hex } from '@metamask/utils';
import { getPQAlgorithmSupport } from '../store/actions';
import { useAsyncResult } from './useAsync';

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
  const { pending, value } = useAsyncResult(
    async () =>
      chainId ? await getPQAlgorithmSupport(chainId, isAccount) : undefined,
    [chainId, isAccount],
  );

  return { loading: pending, supported: value };
}
