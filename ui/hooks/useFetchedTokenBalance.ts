import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getSelectedInternalAccount } from '../../shared/lib/selectors/accounts';
import {
  getTokenStandardAndDetails,
  getTokenStandardAndDetailsByChain,
} from '../store/actions';
import { stringifyBalance } from './useTokenBalances';

type UseFetchedTokenBalanceOptions = {
  address: string;
  decimals?: number;
  chainId?: string | null;
};

/**
 * Fetches, once, the selected account's balance of a single token and returns
 * it formatted for display. Intended for tokens that are not yet tracked by
 * the wallet (e.g. a dapp-suggested token), so their balance can't be read
 * from AssetsController state. It does not poll.
 *
 * @param options - The options bag.
 * @param options.address - The token contract address.
 * @param options.decimals - The token decimals, if known. Falls back to the
 * decimals reported by the token contract.
 * @param options.chainId - The chain the token lives on. Defaults to the
 * selected network.
 * @returns The formatted balance, or `undefined` while loading or on failure.
 */
export function useFetchedTokenBalance({
  address,
  decimals,
  chainId,
}: UseFetchedTokenBalanceOptions): string | undefined {
  const userAddress = useSelector(getSelectedInternalAccount)?.address;
  const [balance, setBalance] = useState<{
    key: string;
    value: string;
  }>();

  const key = `${chainId ?? ''}:${address}:${userAddress ?? ''}`;

  useEffect(() => {
    if (!userAddress || !address) {
      return undefined;
    }

    let cancelled = false;

    const fetchBalance = async () => {
      try {
        const details = chainId
          ? await getTokenStandardAndDetailsByChain(
              address,
              userAddress,
              undefined,
              chainId,
            )
          : await getTokenStandardAndDetails(address, userAddress);

        if (cancelled || details?.balance === undefined) {
          return;
        }

        const tokenDecimals =
          decimals ??
          (details.decimals === undefined
            ? undefined
            : Number(details.decimals));

        setBalance({
          key,
          value: stringifyBalance(String(details.balance), tokenDecimals),
        });
      } catch {
        // Leave the balance undefined; the caller renders an empty value.
      }
    };

    fetchBalance();

    return () => {
      cancelled = true;
    };
  }, [address, chainId, decimals, key, userAddress]);

  return balance?.key === key ? balance.value : undefined;
}
