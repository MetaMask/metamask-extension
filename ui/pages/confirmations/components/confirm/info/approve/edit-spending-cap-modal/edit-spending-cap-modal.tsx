import { TransactionMeta } from '@metamask/transaction-controller';
import React, { useCallback, useMemo, useState } from 'react';
import { Hex } from '@metamask/byte-utils';
import { calcTokenAmount } from '../../../../../../../../shared/lib/transactions-controller-utils';
import { hexToDecimal } from '../../../../../../../../shared/lib/conversion.utils';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  TextField,
  TextFieldType,
} from '../../../../../../../components/component-library';
import {
  AlignItems,
  Display,
  FlexDirection,
  JustifyContent,
  TextColor,
  TextVariant,
} from '../../../../../../../helpers/constants/design-system';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import {
  estimateGas,
  updateEditableParams,
} from '../../../../../../../store/actions';
import { useConfirmContext } from '../../../../../context/confirm';
import { useAssetDetails } from '../../../../../hooks/useAssetDetails';
import { useApproveTokenSimulation } from '../hooks/use-approve-token-simulation';
import { ConfirmLoader } from '../../shared/confirm-loader/confirm-loader';
import { resolveApprovalTokenContractAddress } from '../../../../../../../../shared/lib/transaction.utils';
import { updateApprovalAmount } from '../../../../../../../../shared/lib/transactions/approvals';
import { useDispatch } from '../../../../../../../store/hooks';

export function countDecimalDigits(numberString: string) {
  return numberString.split('.')[1]?.length || 0;
}

export const EditSpendingCapModal = ({
  data,
  isOpenEditSpendingCapModal,
  onSubmit,
  setIsOpenEditSpendingCapModal,
  to,
}: {
  data?: Hex;
  isOpenEditSpendingCapModal: boolean;
  onSubmit?: (data: Hex) => void;
  setIsOpenEditSpendingCapModal: (newValue: boolean) => void;
  to?: Hex;
}) => {
  const t = useI18nContext();

  const dispatch = useDispatch();

  const { currentConfirmation: transactionMeta } =
    useConfirmContext<TransactionMeta>();

  const currentTo = transactionMeta.txParams.to;
  const currentFrom = transactionMeta.txParams.from;
  const currentData = transactionMeta.txParams.data as Hex;

  const transactionTo = to ?? currentTo;
  const transactionData = data ?? currentData;

  const tokenAddress = resolveApprovalTokenContractAddress({
    txParams: { from: currentFrom, to: transactionTo, data: transactionData },
  });

  const { userBalance, tokenSymbol, decimals } = useAssetDetails(
    tokenAddress,
    currentFrom,
    transactionData,
    transactionMeta.chainId,
  );

  const accountBalance = calcTokenAmount(
    userBalance ?? '0',
    Number(decimals ?? '0'),
  ).toFixed();

  const finalTransactionMeta = useMemo(
    () => ({
      ...transactionMeta,
      txParams: {
        ...transactionMeta.txParams,
        to: transactionTo,
        from: currentFrom,
        data: transactionData,
      },
    }),
    [currentFrom, transactionData, transactionMeta, transactionTo],
  );

  const { formattedSpendingCap, pending, spendingCap } =
    useApproveTokenSimulation(finalTransactionMeta, decimals);

  const [customSpendingCapInputValue, setCustomSpendingCapInputValue] =
    useState(spendingCap);
  const [prevSpendingCap, setPrevSpendingCap] = useState(spendingCap);

  if (spendingCap !== prevSpendingCap) {
    setPrevSpendingCap(spendingCap);
    if (spendingCap) {
      setCustomSpendingCapInputValue(spendingCap);
    }
  }

  const handleCancel = useCallback(() => {
    setIsOpenEditSpendingCapModal(false);
    setCustomSpendingCapInputValue(spendingCap);
  }, [
    setIsOpenEditSpendingCapModal,
    setCustomSpendingCapInputValue,
    spendingCap,
  ]);

  const [isModalSaving, setIsModalSaving] = useState(false);

  const handleSubmit = useCallback(async () => {
    setIsModalSaving(true);

    const customTxParamsData = updateApprovalAmount(
      transactionData,
      (customSpendingCapInputValue || '0').replace('#', ''),
      Number(decimals || 0),
    );

    if (onSubmit) {
      onSubmit(customTxParamsData);
    } else {
      const estimatedGasLimit = await estimateGas({
        from: finalTransactionMeta.txParams.from,
        to: finalTransactionMeta.txParams.to,
        value: finalTransactionMeta.txParams.value,
        data: customTxParamsData,
      });

      dispatch(
        updateEditableParams(transactionMeta.id, {
          data: customTxParamsData,
          gas: hexToDecimal(estimatedGasLimit as string),
        }),
      );
    }

    setIsModalSaving(false);
    setIsOpenEditSpendingCapModal(false);
    setCustomSpendingCapInputValue(spendingCap);
  }, [
    customSpendingCapInputValue,
    decimals,
    dispatch,
    finalTransactionMeta,
    onSubmit,
    setIsOpenEditSpendingCapModal,
    spendingCap,
    transactionData,
    transactionMeta.id,
  ]);

  const showDecimalError =
    decimals &&
    parseInt(decimals, 10) < countDecimalDigits(customSpendingCapInputValue);

  const showSpecialCharacterError = /[-+e]/u.test(customSpendingCapInputValue);

  return (
    <Modal
      isOpen={isOpenEditSpendingCapModal}
      onClose={handleCancel}
      isClosedOnEscapeKey
      isClosedOnOutsideClick
      className="edit-spending-cap-modal"
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader
          justifyContent={JustifyContent.center}
          childrenWrapperProps={{
            alignItems: AlignItems.center,
            display: Display.Flex,
            flexDirection: FlexDirection.Column,
          }}
        >
          <Text variant={TextVariant.headingMd}>{t('editSpendingCap')}</Text>
        </ModalHeader>
        <ModalBody>
          <Text
            variant={TextVariant.bodyMd}
            color={TextColor.textAlternative}
            paddingBottom={4}
          >
            {t('editSpendingCapDesc')}
          </Text>
          {pending ? (
            <ConfirmLoader />
          ) : (
            <>
              <TextField
                type={TextFieldType.Number}
                value={customSpendingCapInputValue}
                onChange={(event) =>
                  setCustomSpendingCapInputValue(event.target.value)
                }
                placeholder={`${formattedSpendingCap} ${tokenSymbol}`}
                style={{ width: '100%' }}
                inputProps={{ 'data-testid': 'custom-spending-cap-input' }}
              />
              {showDecimalError && (
                <Text
                  variant={TextVariant.bodySm}
                  color={TextColor.errorDefault}
                  paddingTop={1}
                >
                  {t('editSpendingCapError', [decimals])}
                </Text>
              )}
              {showSpecialCharacterError && (
                <Text
                  variant={TextVariant.bodySm}
                  color={TextColor.errorDefault}
                  paddingTop={1}
                >
                  {t('editSpendingCapSpecialCharError')}
                </Text>
              )}
              <Text
                variant={TextVariant.bodySm}
                color={TextColor.textAlternative}
                paddingTop={1}
              >
                {t('editSpendingCapAccountBalance', [
                  accountBalance,
                  tokenSymbol || '',
                ])}
              </Text>
            </>
          )}
        </ModalBody>
        <ModalFooter
          onSubmit={handleSubmit}
          onCancel={handleCancel}
          submitButtonProps={{
            children: t('save'),
            loading: pending || isModalSaving,
            disabled:
              showDecimalError ||
              showSpecialCharacterError ||
              customSpendingCapInputValue === '',
          }}
        />
      </ModalContent>
    </Modal>
  );
};
