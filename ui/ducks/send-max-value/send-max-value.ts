import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { MetaMaskReduxState } from '../../store/store';

export type SendMaxValueState = {
  maxValueMode: Record<string, boolean>;
  /**
   * Max token sends whose gas-fee-token adjustment has finished, so the
   * confirmation can show the final amount.
   */
  maxTokenFeeSettled?: Record<string, boolean>;
  /**
   * Recorded when the max token amount was reduced. Holds the reduced calldata
   * and the gas fee tokens key from before the reduction, used to detect when
   * the resimulation of the reduced amount has finished.
   */
  maxTokenFeeAdjusted?: Record<string, MaxTokenFeeAdjustment>;
};

export type MaxTokenFeeAdjustment = {
  data: string;
  gasFeeTokensKey: string;
};

export const initialState: SendMaxValueState = {
  maxValueMode: {},
  maxTokenFeeSettled: {},
  maxTokenFeeAdjusted: {},
};

const sendMaxValueSlice = createSlice({
  name: 'sendMaxValue',
  initialState,
  reducers: {
    setMaxValueMode: (
      state,
      action: PayloadAction<{ transactionId: string; enabled: boolean }>,
    ) => {
      state.maxValueMode[action.payload.transactionId] = action.payload.enabled;
    },
    setMaxTokenFeeAdjusted: (
      state,
      action: PayloadAction<{
        transactionId: string;
        adjustment: MaxTokenFeeAdjustment;
      }>,
    ) => {
      state.maxTokenFeeAdjusted ??= {};
      state.maxTokenFeeAdjusted[action.payload.transactionId] =
        action.payload.adjustment;
    },
    setMaxTokenFeeSettled: (
      state,
      action: PayloadAction<{ transactionId: string }>,
    ) => {
      state.maxTokenFeeSettled ??= {};
      state.maxTokenFeeSettled[action.payload.transactionId] = true;
    },
  },
});

export const {
  setMaxValueMode,
  setMaxTokenFeeAdjusted,
  setMaxTokenFeeSettled,
} = sendMaxValueSlice.actions;

export function selectMaxValueModeForTransaction(
  state: MetaMaskReduxState,
  transactionId?: string,
): boolean {
  if (!transactionId) {
    return false;
  }

  // Test and mock stores may omit this slice entirely.
  return Boolean(state.sendMaxValue?.maxValueMode[transactionId]);
}

export function selectMaxTokenFeeSettled(
  state: MetaMaskReduxState,
  transactionId?: string,
): boolean {
  if (!transactionId) {
    return false;
  }

  return Boolean(state.sendMaxValue?.maxTokenFeeSettled?.[transactionId]);
}

export function selectMaxTokenFeeAdjustment(
  state: MetaMaskReduxState,
  transactionId?: string,
): MaxTokenFeeAdjustment | undefined {
  if (!transactionId) {
    return undefined;
  }

  return state.sendMaxValue?.maxTokenFeeAdjusted?.[transactionId];
}

export default sendMaxValueSlice.reducer;
