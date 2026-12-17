import React from 'react';
import {
  Box,
  BoxFlexDirection,
  ButtonBaseSize,
  ButtonFilter,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import type { Hex } from '@metamask/utils';
import { useI18nContext } from '../../../hooks/useI18nContext';

export type PQDeployFunder = {
  address: Hex;
  balance: string;
  name: string;
};

/**
 * EXPERIMENTAL. Pills choosing the account that deploys a new post-quantum
 * account on the current network, with a transaction to confirm. If none is
 * selected, tapping the selected one again, the account deploys itself in its
 * first transaction. Only lists accounts with a balance, and is replaced by a
 * note if there are none.
 *
 * @param props - Component props.
 * @param props.funders - Accounts with a balance on the current network.
 * @param props.onSelect - Called with the address of the account selected, or
 * undefined if deselected.
 * @param props.value - Address of the account selected, if any.
 * @returns The pills.
 */
export function PQDeployFunderSelect({
  funders,
  onSelect,
  value,
}: Readonly<{
  funders: PQDeployFunder[];
  onSelect: (value?: Hex) => void;
  value?: Hex;
}>) {
  const t = useI18nContext();

  if (!funders.length) {
    return (
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="mt-4"
        data-testid="pq-deploy-funder-note"
      >
        {t('postQuantumDeployOnFirstSend')}
      </Text>
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      gap={2}
      marginTop={4}
      data-testid="pq-deploy-funder"
    >
      <Box flexDirection={BoxFlexDirection.Column} gap={1}>
        <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
          {t('postQuantumDeployWith')}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {t('postQuantumDeployDescription')}
        </Text>
      </Box>
      <Box flexDirection={BoxFlexDirection.Row} gap={2} className="flex-wrap">
        {funders.map(({ address, balance, name }) => (
          <ButtonFilter
            key={address}
            className="whitespace-nowrap px-3"
            size={ButtonBaseSize.Sm}
            data-testid={`pq-deploy-funder-${address.toLowerCase()}`}
            isActive={address === value}
            onClick={(event: React.MouseEvent) => {
              event.stopPropagation();
              onSelect(address === value ? undefined : address);
            }}
          >
            {`${name} (${balance})`}
          </ButtonFilter>
        ))}
      </Box>
    </Box>
  );
}
