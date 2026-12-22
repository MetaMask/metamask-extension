import React from 'react';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  Modal,
  ModalBody,
  ModalContent,
  ModalContentSize,
  ModalHeader,
  ModalOverlay,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';

export type MarketingConsentSheetProps = {
  isOpen: boolean;
  isSubmitting: boolean;
  title: string;
  paragraphs: React.ReactNode[];
  confirmLabel: string;
  testId: string;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
};

function getParagraphKey(
  paragraph: React.ReactNode,
  testId: string,
  index: number,
): string {
  if (typeof paragraph === 'string' || typeof paragraph === 'number') {
    return String(paragraph);
  }
  if (React.isValidElement(paragraph) && paragraph.key !== null) {
    return String(paragraph.key);
  }
  return `${testId}-paragraph-${index}`;
}

export function MarketingConsentSheet({
  isOpen,
  isSubmitting,
  title,
  paragraphs,
  confirmLabel,
  testId,
  error,
  onClose,
  onConfirm,
}: Readonly<MarketingConsentSheetProps>) {
  const t = useI18nContext();

  const handleClose = () => {
    if (isSubmitting) {
      return;
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      isClosedOnEscapeKey
      isClosedOnOutsideClick
      data-testid={testId}
    >
      <ModalOverlay />
      <ModalContent
        size={ModalContentSize.Sm}
        className="flex items-end justify-center p-0"
        modalDialogProps={{
          padding: 0,
          style: {
            width: '100%',
            maxWidth: '100%',
            borderTopLeftRadius: '20px',
            borderTopRightRadius: '20px',
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
          },
        }}
      >
        <ModalHeader
          onClose={handleClose}
          closeButtonProps={{
            ariaLabel: t('close'),
            'data-testid': `${testId}-close`,
          }}
        >
          <Text variant={TextVariant.HeadingSm}>{title}</Text>
        </ModalHeader>
        <ModalBody className="px-4 pb-4">
          <Box flexDirection={BoxFlexDirection.Column} gap={4}>
            {paragraphs.map((paragraph, index) => (
              <Text
                key={getParagraphKey(paragraph, testId, index)}
                color={TextColor.TextAlternative}
              >
                {paragraph}
              </Text>
            ))}
            {error ? (
              <Box role="alert">
                <Text color={TextColor.ErrorDefault}>{error}</Text>
              </Box>
            ) : null}
            <Box flexDirection={BoxFlexDirection.Column} gap={2}>
              <Button
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Lg}
                isFullWidth
                onClick={handleClose}
                isDisabled={isSubmitting}
                data-testid={`${testId}-cancel`}
              >
                {t('cancel')}
              </Button>
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                isFullWidth
                onClick={() => onConfirm().catch(() => undefined)}
                isDisabled={isSubmitting}
                data-testid={`${testId}-confirm`}
              >
                {confirmLabel}
              </Button>
            </Box>
          </Box>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
