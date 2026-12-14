import React from 'react';
import {
  Box,
  BoxFlexDirection,
  ButtonBaseSize,
  ButtonFilter,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import {
  LEAN_SPHINCS_KEYRING_TYPE,
  ML_DSA_65_KEYRING_TYPE,
  ML_DSA_65_MONAD_KEYRING_TYPE,
  SLH_DSA_KEYRING_TYPE,
  SLH_DSA_MONAD_KEYRING_TYPE,
} from '@metamask/keyring-controller';
import { useI18nContext } from '../../../hooks/useI18nContext';

// Each algorithm is held by a keyring per account type, such as frame and
// Monad accounts.
const PQ_ALGORITHM_OPTIONS = [
  {
    descriptionKey: 'postQuantumAlgorithmMLDSA65Description',
    keyringTypes: [ML_DSA_65_KEYRING_TYPE, ML_DSA_65_MONAD_KEYRING_TYPE],
    label: 'ML-DSA-65',
    testId: 'ml-dsa-65',
  },
  {
    descriptionKey: 'postQuantumAlgorithmLeanSPHINCSDescription',
    keyringTypes: [LEAN_SPHINCS_KEYRING_TYPE],
    label: 'leanSPHINCS',
    testId: 'lean-sphincs',
  },
  {
    descriptionKey: 'postQuantumAlgorithmSLHDSADescription',
    keyringTypes: [SLH_DSA_KEYRING_TYPE, SLH_DSA_MONAD_KEYRING_TYPE],
    label: 'SLH-DSA',
    testId: 'slh-dsa',
  },
];

/**
 * EXPERIMENTAL. Pill toggle choosing the post-quantum signature algorithm, as
 * the type of the keyring holding the key, with a description of the selected
 * algorithm. Algorithms not supported on the network are disabled.
 *
 * @param props - Component props.
 * @param props.keyringType - Type of the selected keyring.
 * @param props.onSelect - Called with the type of the keyring selected.
 * @param props.pendingKeyringType - Type of a keyring being applied, shown as
 * selected and loading while the toggle is disabled.
 * @param props.supportedKeyringTypes - Types of the keyrings whose algorithms
 * are supported on the network, all if undefined.
 * @returns The toggle.
 */
export function PQAlgorithmToggle({
  keyringType,
  onSelect,
  pendingKeyringType,
  supportedKeyringTypes,
}: Readonly<{
  keyringType: string;
  onSelect: (keyringType: string) => void;
  pendingKeyringType?: string | null;
  supportedKeyringTypes?: string[];
}>) {
  const t = useI18nContext();
  const selectedKeyringType = pendingKeyringType ?? keyringType;

  // The option's keyring type supported on the network, if any.
  const getSupportedKeyringType = (
    option: (typeof PQ_ALGORITHM_OPTIONS)[number],
  ) =>
    supportedKeyringTypes
      ? option.keyringTypes.find((type) => supportedKeyringTypes.includes(type))
      : option.keyringTypes[0];

  const isSupported = (option: (typeof PQ_ALGORITHM_OPTIONS)[number]) =>
    Boolean(getSupportedKeyringType(option));

  const isSelected = (
    option: (typeof PQ_ALGORITHM_OPTIONS)[number],
    type?: string | null,
  ) => Boolean(type && option.keyringTypes.includes(type));

  const selectedOption = PQ_ALGORITHM_OPTIONS.find((option) =>
    isSelected(option, selectedKeyringType),
  );

  const unsupportedLabels = PQ_ALGORITHM_OPTIONS.filter(
    (option) => !isSupported(option),
  ).map((option) => option.label);

  return (
    <Box flexDirection={BoxFlexDirection.Column} gap={2}>
      <Box flexDirection={BoxFlexDirection.Row} gap={2} className="flex-wrap">
        {PQ_ALGORITHM_OPTIONS.map((option) => (
          <ButtonFilter
            key={option.testId}
            className="whitespace-nowrap px-3"
            size={ButtonBaseSize.Sm}
            data-testid={`pq-algorithm-${option.testId}`}
            isActive={isSelected(option, selectedKeyringType)}
            isDisabled={Boolean(pendingKeyringType) || !isSupported(option)}
            isLoading={isSelected(option, pendingKeyringType)}
            title={
              isSupported(option)
                ? undefined
                : t('postQuantumAlgorithmNotSupported')
            }
            onClick={(event: React.MouseEvent) => {
              event.stopPropagation();

              const optionKeyringType = getSupportedKeyringType(option);

              if (optionKeyringType && optionKeyringType !== selectedKeyringType) {
                onSelect(optionKeyringType);
              }
            }}
          >
            {option.label}
          </ButtonFilter>
        ))}
      </Box>
      {unsupportedLabels.length > 0 && (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          data-testid="pq-algorithm-not-supported"
        >
          {`${unsupportedLabels.join(', ')}: ${t('postQuantumAlgorithmNotSupported')}`}
        </Text>
      )}
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {t(
          selectedOption?.descriptionKey ??
            'postQuantumAlgorithmMLDSA65Description',
        )}
      </Text>
    </Box>
  );
}
