import { TransactionMeta } from '@metamask/transaction-controller';

export type GasOptionTooltipProps = {
  priorityLevel: string;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
  gasLimit?: number;
  transaction?: Record<string, unknown>;
};

export type GasOption = {
  estimatedTime?: string;
  isSelected: boolean;
  key: string;
  name: string;
  onSelect: () => void;
  value: string;
  valueInFiat?: string;
  tooltipProps?: GasOptionTooltipProps;
};

/**
 * Extends TransactionMeta with `isDappGasLimitTooLow` until
 * `@metamask/transaction-controller` includes MetaMask/core#12149.
 */
export type TransactionMetaWithDappGasFlag = TransactionMeta & {
  isDappGasLimitTooLow?: boolean;
};
