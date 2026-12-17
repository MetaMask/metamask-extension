import React from 'react';
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';

export const MONEY_GEO_BLOCK_MODAL_TEST_ID = 'money-geo-block-modal';

type MoneyGeoBlockModalProps = {
  onClose: () => void;
};

/**
 * Modal shown when a geo-blocked user clicks on their Money balance row.
 *
 * @param props - The component props.
 * @param props.onClose - Callback to close the modal.
 * @returns The geo-block modal.
 */
export const MoneyGeoBlockModal = ({ onClose }: MoneyGeoBlockModalProps) => {
  const t = useI18nContext();

  return (
    <Modal isOpen onClose={onClose} data-testid={MONEY_GEO_BLOCK_MODAL_TEST_ID}>
      <ModalOverlay />
      <ModalContent>
        <ModalHeader
          onClose={onClose}
          closeButtonProps={{ ariaLabel: t('close') }}
        >
          {t('moneyGeoBlockTitle')}
        </ModalHeader>
        <ModalBody>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {t('moneyGeoBlockDescription')}
          </Text>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default MoneyGeoBlockModal;
