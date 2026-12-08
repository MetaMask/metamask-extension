import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getSelectedInternalAccount } from '../../shared/lib/selectors/accounts';
import { getCurrentChainId } from '../../shared/lib/selectors/networks';
import {
  findNetworkClientIdByChainId,
  getERC20BalanceOf,
  getERC20TokenDecimals,
} from '../store/actions';
import { stringifyBalance } from './useTokenBalances';

// The background serializes `BN` as hex without a `0x` prefix.
function hexBalanceToDecimalString(value: string): string {
  return BigInt(`0x${value.replace(/^0x/u, '')}`).toString(10);
}

type UseFetchedTokenBalanceOptions = {
  address: string;
  decimals?: number;
  chainId?: string | null;
};

/**
 * Fetches, once, the selected account's balance of an ERC-20 token that may not
 * be tracked yet (e.g. a dapp-suggested token). Does not poll.
 *
 * @param options - The options bag.
 * @param options.address - The token contract address.
 * @param options.decimals - The token decimals; read from the contract if omitted.
 * @param options.chainId - The token's chain; defaults to the selected network.
 * @returns The formatted `balance` and whether the fetch failed (`error`).
 */
export function useFetchedTokenBalance({
  address,
  decimals,
  chainId,
}: UseFetchedTokenBalanceOptions): {
  balance: string | undefined;
  error: boolean;
} {
  const userAddress = useSelector(getSelectedInternalAccount)?.address;
  const selectedChainId = useSelector(getCurrentChainId);
  const targetChainId = chainId ?? selectedChainId;
  const [result, setResult] = useState<{
    key: string;
    value?: string;
    error?: boolean;
  }>();

  const key = `${targetChainId ?? ''}:${address}:${userAddress ?? ''}`;

  useEffect(() => {
    if (!userAddress || !address || !targetChainId) {
      return undefined;
    }

    let cancelled = false;

    const fetchBalance = async () => {
      try {
        const networkClientId =
          await findNetworkClientIdByChainId(targetChainId);
        const [rawBalance, tokenDecimals] = await Promise.all([
          getERC20BalanceOf(address, userAddress, networkClientId),
          decimals ??
            getERC20TokenDecimals(address, networkClientId).then(Number),
        ]);

        if (cancelled) {
          return;
        }

        setResult({
          key,
          value: stringifyBalance(
            hexBalanceToDecimalString(rawBalance),
            tokenDecimals,
          ),
        });
      } catch {
        if (!cancelled) {
          setResult({ key, error: true });
        }
      }
    };

    fetchBalance();

    return () => {
      cancelled = true;
    };
  }, [address, decimals, key, targetChainId, userAddress]);

  const current = result?.key === key ? result : undefined;
  return { balance: current?.value, error: current?.error ?? false };
}
