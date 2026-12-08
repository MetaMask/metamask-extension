import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getSelectedInternalAccount } from '../../shared/lib/selectors/accounts';
import { getCurrentChainId } from '../../shared/lib/selectors/networks';
import {
  findNetworkClientIdByChainId,
  getERC20BalanceOf,
  getERC20TokenDecimals,
  type SerializedBN,
} from '../store/actions';
import { stringifyBalance } from './useTokenBalances';

const BN_WORD_BASE = 2n ** 26n;

function serializedBNToDecimalString(value: SerializedBN): string {
  if (typeof value === 'string') {
    return BigInt(`0x${value.replace(/^0x/u, '')}`).toString(10);
  }

  let result = 0n;
  for (let i = value.length - 1; i >= 0; i--) {
    result = result * BN_WORD_BASE + BigInt(value.words[i]);
  }
  return (value.negative ? -result : result).toString(10);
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
      const networkClientId = await findNetworkClientIdByChainId(targetChainId);
      const [rawBalance, tokenDecimals] = await Promise.all([
        getERC20BalanceOf(address, userAddress, networkClientId),
        decimals ??
          getERC20TokenDecimals(address, networkClientId).then(Number),
      ]);

      if (!cancelled) {
        setResult({
          key,
          value: stringifyBalance(
            serializedBNToDecimalString(rawBalance),
            tokenDecimals,
          ),
        });
      }
    };

    fetchBalance().catch(() => {
      if (!cancelled) {
        setResult({ key, error: true });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [address, decimals, key, targetChainId, userAddress]);

  const current = result?.key === key ? result : undefined;
  return { balance: current?.value, error: current?.error ?? false };
}
