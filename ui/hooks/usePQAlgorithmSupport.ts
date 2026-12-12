import type { Hex } from '@metamask/utils';
import { getPQAlgorithmSupport } from '../store/actions';
import { useAsyncResult } from './useAsync';

/**
 * EXPERIMENTAL. Get the types of the post-quantum keyrings whose algorithms
 * are supported on a chain.
 *
 * @param chainId - Chain ID.
 * @returns Supported keyring types, undefined until loaded or if the request
 * failed, and whether loading.
 */
export function usePQAlgorithmSupport(chainId?: Hex): {
  loading: boolean;
  supported: string[] | undefined;
} {
  const { pending, value } = useAsyncResult(
    async () => (chainId ? await getPQAlgorithmSupport(chainId) : undefined),
    [chainId],
  );

  return { loading: pending, supported: value };
}
