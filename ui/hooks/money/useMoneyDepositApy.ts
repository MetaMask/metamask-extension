import { formatApyPercent } from '../../helpers/money/money-vault-state';
import { useMoneyVaultApy } from './useMoneyVaultApy';

/**
 * New deposits use the standard vault selected by `getMoneyPayContext`, even
 * when an existing balance is in the premium vault or is being migrated.
 *
 * @param options - Query controls.
 * @param options.enabled - Whether to fetch the deposit destination's rate.
 * @returns APY for projecting the new money only.
 */
export function useMoneyDepositApy(options: { enabled?: boolean } = {}) {
  const { baseApyDecimal, baseApyPercent, isBaseApyLoading } =
    useMoneyVaultApy(options);

  return {
    apyDecimal: baseApyDecimal,
    apyPercent: baseApyPercent,
    apyPercentFormatted: formatApyPercent(baseApyPercent),
    isApyLoading: isBaseApyLoading,
  };
}
