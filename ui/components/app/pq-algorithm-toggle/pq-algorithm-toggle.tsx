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
  ML_DSA_44_KEYRING_TYPE,
  SLH_DSA_KEYRING_TYPE,
} from '@metamask/keyring-controller';
import { useI18nContext } from '../../../hooks/useI18nContext';

const PQ_ALGORITHM_OPTIONS = [
  {
    keyringType: ML_DSA_44_KEYRING_TYPE,
    label: 'ML-DSA-44',
    testId: 'ml-dsa-44',
  },
  {
    keyringType: LEAN_SPHINCS_KEYRING_TYPE,
    label: 'leanSPHINCS',
    testId: 'lean-sphincs',
  },
  {
    keyringType: SLH_DSA_KEYRING_TYPE,
    label: 'SLH-DSA',
    testId: 'slh-dsa',
  },
];

const PQ_ALGORITHM_DESCRIPTIONS: Record<string, string> = {
  [LEAN_SPHINCS_KEYRING_TYPE]: 'postQuantumAlgorithmLeanSPHINCSDescription',
  [ML_DSA_44_KEYRING_TYPE]: 'postQuantumAlgorithmMLDSA44Description',
  [SLH_DSA_KEYRING_TYPE]: 'postQuantumAlgorithmSLHDSADescription',
};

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

  const isSupported = (optionKeyringType: string) =>
    !supportedKeyringTypes || supportedKeyringTypes.includes(optionKeyringType);

  const unsupportedLabels = PQ_ALGORITHM_OPTIONS.filter(
    (option) => !isSupported(option.keyringType),
  ).map((option) => option.label);

  return (
    <Box flexDirection={BoxFlexDirection.Column} gap={2}>
      <Box flexDirection={BoxFlexDirection.Row} gap={2} className="flex-wrap">
        {PQ_ALGORITHM_OPTIONS.map((option) => (
          <ButtonFilter
            key={option.keyringType}
            className="whitespace-nowrap px-3"
            size={ButtonBaseSize.Sm}
            data-testid={`pq-algorithm-${option.testId}`}
            isActive={selectedKeyringType === option.keyringType}
            isDisabled={
              Boolean(pendingKeyringType) || !isSupported(option.keyringType)
            }
            isLoading={pendingKeyringType === option.keyringType}
            title={
              isSupported(option.keyringType)
                ? undefined
                : t('postQuantumAlgorithmNotSupported')
            }
            onClick={(event: React.MouseEvent) => {
              event.stopPropagation();

              if (option.keyringType !== selectedKeyringType) {
                onSelect(option.keyringType);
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
          PQ_ALGORITHM_DESCRIPTIONS[selectedKeyringType] ??
            'postQuantumAlgorithmMLDSA44Description',
        )}
      </Text>
    </Box>
  );
}
