import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';

import { Numeric } from '../../../../../shared/lib/Numeric';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { getSpendableForAccount } from '../../../../selectors/stellar-assets';
import {
  fromTokenMinUnitsNumeric,
  isValidPositiveNumericString,
  normalizeAmount,
} from '../../utils/send';
import { useSendContext } from '../../context/send';
import { Asset, AssetStandard } from '../../types/send';
import { useSendType } from './useSendType';
import { useSnapAmountOnInput } from './useSnapAmountOnInput';
import { useBalance } from './useBalance';

type SnapOnAmountInputResult = {
  valid: boolean;
  errors: { code: string }[];
};

const AMOUNT_VALIDATION_DEBOUNCE_MS = 300;

export const useAmountValidation = () => {
  const t = useI18nContext();
  const { isNonEvmSendType } = useSendType();
  const { asset, fromAccount, toResolved, value } = useSendContext();
  const { validateAmountWithSnap } = useSnapAmountOnInput();
  const { rawBalanceNumeric } = useBalance();
  // Spendable balance (total minus the network reserve) is only provided for
  // assets that support it, e.g. native XLM on Stellar.
  const spendableInfo = useSelector((state) =>
    asset?.assetId
      ? getSpendableForAccount(state, {
          accountId: fromAccount?.id,
          assetId: asset.assetId,
        })
      : undefined,
  );
  const [asyncAmountErrorState, setAsyncAmountErrorState] = useState<{
    key: string;
    error: string | undefined;
  }>({ key: '', error: undefined });

  const syncAmountError = useMemo(() => {
    if (!value) {
      return undefined;
    }

    const normalizedValue = normalizeAmount(value);

    return (
      validatePositiveNumericString(normalizedValue, t) ||
      validateERC1155Balance(asset as Asset, normalizedValue, t) ||
      validateTokenBalance(
        normalizedValue,
        rawBalanceNumeric,
        asset?.decimals,
        t,
      )
    );
  }, [asset, rawBalanceNumeric, t, value]);

  const validationKey = `${value ?? ''}|${isNonEvmSendType}|${syncAmountError ?? ''}|${rawBalanceNumeric.toString()}|${toResolved ?? ''}`;

  const asyncAmountError =
    asyncAmountErrorState.key === validationKey
      ? asyncAmountErrorState.error
      : undefined;

  const validateNonEvmAmount = useCallback(
    async (amount: string): Promise<string | undefined> => {
      if (!isNonEvmSendType) {
        return undefined;
      }

      if (rawBalanceNumeric.isZero()) {
        return t('insufficientFundsSend');
      }

      try {
        const result = (await validateAmountWithSnap(
          amount || '0',
        )) as SnapOnAmountInputResult;

        if (result.errors?.length > 0) {
          const errorCode = result.errors[0].code;
          // The amount is within the total balance (checked synchronously) but
          // above the spendable balance, so the network reserve is the cause.
          if (errorCode === 'InsufficientBalance' && spendableInfo) {
            return t('exceedsSpendableBalance');
          }
          return mapSnapErrorCodeIntoTranslation(errorCode, t);
        }
        return undefined;
      } catch (error) {
        return t('invalidValue');
      }
    },
    [
      t,
      validateAmountWithSnap,
      isNonEvmSendType,
      rawBalanceNumeric,
      spendableInfo,
    ],
  );

  const validationRequestIdRef = useRef(0);

  const commitAsyncAmountErrorIfCurrent = useCallback(
    (requestId: number, requestKey: string, error: string | undefined) => {
      if (validationRequestIdRef.current !== requestId) {
        return;
      }
      setAsyncAmountErrorState({ key: requestKey, error });
    },
    [],
  );

  // This callback is needed for non-EVM validation when nothing is typed into amount
  const validateNonEvmAmountAsync = useCallback(async () => {
    const requestKey = validationKey;
    validationRequestIdRef.current += 1;
    const requestId = validationRequestIdRef.current;
    const error = await validateNonEvmAmount(normalizeAmount(value));
    commitAsyncAmountErrorIfCurrent(requestId, requestKey, error);
    return error;
  }, [
    value,
    validationKey,
    validateNonEvmAmount,
    commitAsyncAmountErrorIfCurrent,
  ]);

  useEffect(() => {
    if (!isNonEvmSendType) {
      return;
    }

    const timeoutId = setTimeout(() => {
      const requestKey = validationKey;
      validationRequestIdRef.current += 1;
      const requestId = validationRequestIdRef.current;

      if (syncAmountError || !value) {
        commitAsyncAmountErrorIfCurrent(requestId, requestKey, undefined);
        return;
      }

      validateNonEvmAmount(normalizeAmount(value))
        .then((error) => {
          commitAsyncAmountErrorIfCurrent(requestId, requestKey, error);
        })
        .catch(() => undefined);
    }, AMOUNT_VALIDATION_DEBOUNCE_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    isNonEvmSendType,
    validationKey,
    syncAmountError,
    value,
    validateNonEvmAmount,
    commitAsyncAmountErrorIfCurrent,
  ]);

  const amountError = syncAmountError ?? asyncAmountError;

  return { amountError, validateNonEvmAmountAsync };
};

export function validateERC1155Balance(
  asset: Asset,
  value: string | undefined,
  t: ReturnType<typeof useI18nContext>,
): string | undefined {
  if (asset?.standard !== AssetStandard.ERC1155) {
    return undefined;
  }

  if (asset?.balance && value) {
    const valueInt = parseInt(value, 10);
    const balanceInt = parseInt(asset.balance.toString(), 10);
    if (valueInt > balanceInt) {
      return t('insufficientFundsSend');
    }
  }

  return undefined;
}

export function validateTokenBalance(
  amount: string,
  rawBalanceNumeric: Numeric,
  decimals: number | undefined,
  t: ReturnType<typeof useI18nContext>,
): string | undefined {
  const amountInputNumeric = fromTokenMinUnitsNumeric(amount, 10, decimals);
  if (rawBalanceNumeric.lessThan(amountInputNumeric)) {
    return t('insufficientFundsSend');
  }
  return undefined;
}

export function validatePositiveNumericString(
  value: string,
  t: ReturnType<typeof useI18nContext>,
): string | undefined {
  if (!isValidPositiveNumericString(value)) {
    return t('invalidValue');
  }
  return undefined;
}

export function mapSnapErrorCodeIntoTranslation(
  errorCode: string,
  t: ReturnType<typeof useI18nContext>,
): string {
  switch (errorCode) {
    case 'InsufficientBalance':
      return t('insufficientFundsSend');
    case 'InsufficientBalanceToCoverFee':
      return t('insufficientBalanceToCoverFees');
    case 'Invalid':
    default:
      return t('invalidValue');
  }
}
