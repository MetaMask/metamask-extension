/* eslint-disable @typescript-eslint/naming-convention */
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import {
  TransactionContainerType,
  TransactionMeta,
} from '@metamask/transaction-controller';
import {
  Box,
  BoxAlignItems,
  BoxBackgroundColor,
  BoxFlexDirection,
  BoxJustifyContent,
  Checkbox,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import Tooltip from '../../../../../components/ui/tooltip';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { useConfirmContext } from '../../../context/confirm';
import { applyTransactionContainersExisting } from '../../../../../store/actions';
import { useEnforcedSimulationsEligibility } from '../../../hooks/useEnforcedSimulationsEligibility';
import { useTransactionEventFragment } from '../../../hooks/useTransactionEventFragment';
import { useApprovalResets } from '../../../hooks/useApprovalResets';
import { getEnforcedSimulationsSlippageBasisPoints } from '../../../../../../shared/lib/transaction/enforced-simulations';
import { selectIsRevokeApprovalsEnabled } from '../../../selectors/feature-flags';

const ADDED_PROTECTION_LEARN_MORE_URL =
  'https://support.metamask.com/manage-crypto/transactions/simulations/';

export function EnforcedSimulationsRow() {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();

  const {
    containerTypes,
    id: transactionId,
    origin,
  } = currentConfirmation ?? {};

  const { isEligible, isDefaultEnabled, hasPendingTrustSignals } =
    useEnforcedSimulationsEligibility();
  const { updateTransactionEventFragment } = useTransactionEventFragment();
  // Until design defines the user-facing revoke checkbox (CONF-820), the
  // revoke is applied whenever the remote flag is on for this origin.
  const isRevokeApprovalsEnabled = useSelector((state) =>
    selectIsRevokeApprovalsEnabled(state, origin),
  );
  const [isUnavailable, setIsUnavailable] = useState(false);
  const initializationRequestId = useRef(0);
  const currentTransactionIdRef = useRef(transactionId);

  const hasInitialized = containerTypes !== undefined;

  const hasEnforcedSimulations = containerTypes?.includes(
    TransactionContainerType.EnforcedSimulations,
  );

  useLayoutEffect(() => {
    currentTransactionIdRef.current = transactionId;
  }, [transactionId]);

  const [prevTransactionId, setPrevTransactionId] = useState(transactionId);
  if (transactionId !== prevTransactionId) {
    setPrevTransactionId(transactionId);
    setIsUnavailable(false);
  }

  useEffect(() => {
    if (
      isUnavailable ||
      !isEligible ||
      hasPendingTrustSignals ||
      hasInitialized ||
      !transactionId
    ) {
      return;
    }

    const requestId = initializationRequestId.current + 1;
    initializationRequestId.current = requestId;

    const initialContainerTypes: TransactionContainerType[] = [
      ...(containerTypes ?? []),
    ];
    if (isDefaultEnabled) {
      initialContainerTypes.push(TransactionContainerType.EnforcedSimulations);

      if (isRevokeApprovalsEnabled) {
        initialContainerTypes.push(TransactionContainerType.RevokeApproval);
      }
    }

    applyTransactionContainersExisting(transactionId, initialContainerTypes)
      .then(({ enforcedSimulationsSlippage, revokeApprovalCount }) => {
        if (
          requestId !== initializationRequestId.current ||
          transactionId !== currentTransactionIdRef.current
        ) {
          return;
        }

        updateTransactionEventFragment(
          {
            properties: {
              enforced_simulations_default_enabled: isDefaultEnabled,
              enforced_simulation_slippage_bps:
                getEnforcedSimulationsSlippageMetric(
                  enforcedSimulationsSlippage,
                ),
              revoke_approval_count: revokeApprovalCount ?? null,
            },
          },
          transactionId,
        );
      })
      .catch((error) => {
        if (
          requestId !== initializationRequestId.current ||
          transactionId !== currentTransactionIdRef.current
        ) {
          return;
        }

        setIsUnavailable(true);
        if (!process.env.IN_TEST) {
          console.error(error);
        }
      });
  }, [
    currentConfirmation,
    isEligible,
    hasPendingTrustSignals,
    hasInitialized,
    isDefaultEnabled,
    isRevokeApprovalsEnabled,
    transactionId,
    containerTypes,
    isUnavailable,
    updateTransactionEventFragment,
  ]);

  const handleLearnMoreClicked = useCallback(() => {
    updateTransactionEventFragment(
      {
        properties: {
          link_clicked: 'enforced_simulations_learn_more',
        },
      },
      transactionId,
    );
  }, [transactionId, updateTransactionEventFragment]);

  const handleTooltipOpened = useCallback(() => {
    updateTransactionEventFragment(
      {
        properties: {
          tooltip_opened: 'enforced_simulations',
        },
      },
      transactionId,
    );
  }, [transactionId, updateTransactionEventFragment]);

  const handleAppliedContainers = useCallback(
    ({
      enforcedSimulationsSlippage,
      revokeApprovalCount,
    }: {
      enforcedSimulationsSlippage?: number;
      revokeApprovalCount?: number;
    }) => {
      updateTransactionEventFragment(
        {
          properties: {
            enforced_simulation_slippage_bps:
              getEnforcedSimulationsSlippageMetric(enforcedSimulationsSlippage),
            revoke_approval_count: revokeApprovalCount ?? null,
          },
        },
        transactionId,
      );
    },
    [transactionId, updateTransactionEventFragment],
  );

  // Eligibility can be lost after initialization, for example when a
  // re-simulation fails after opting out, so stop offering protection that
  // cannot be enforced. Keep the row while protection is applied so the user
  // can still opt out.
  if (
    isUnavailable ||
    !hasInitialized ||
    (!isEligible && !hasEnforcedSimulations)
  ) {
    return null;
  }

  return (
    <Box
      data-testid="enforced-simulations-row"
      flexDirection={BoxFlexDirection.Column}
      padding={4}
      gap={2}
      marginBottom={4}
      className="relative overflow-visible rounded-lg border-2 border-muted bg-[linear-gradient(180deg,var(--color-background-default)_0%,var(--color-background-alternative)_100%)] shadow-[0_2px_8px_0_rgba(0,0,0,0.04)]"
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        justifyContent={BoxJustifyContent.Between}
        alignItems={BoxAlignItems.Start}
      >
        <TitleRow onTooltipOpened={handleTooltipOpened} />

        <EnforcedSimulationsCheckbox
          isEnabled={Boolean(hasEnforcedSimulations)}
          containerTypes={containerTypes}
          isRevokeApprovalsEnabled={isRevokeApprovalsEnabled}
          transactionId={transactionId as string}
          onAppliedContainers={handleAppliedContainers}
        />
      </Box>

      <Description onLearnMoreClicked={handleLearnMoreClicked} />
    </Box>
  );
}

function EnforcedSimulationsCheckbox({
  isEnabled,
  containerTypes,
  isRevokeApprovalsEnabled,
  transactionId,
  onAppliedContainers,
}: Readonly<{
  isEnabled: boolean;
  containerTypes?: TransactionContainerType[];
  isRevokeApprovalsEnabled: boolean;
  transactionId: string;
  onAppliedContainers: (containers: {
    enforcedSimulationsSlippage?: number;
    revokeApprovalCount?: number;
  }) => void;
}>) {
  const [pendingEnabled, setPendingEnabled] = useState<boolean | null>(null);

  const isToggling = pendingEnabled !== null;

  if (pendingEnabled !== null && isEnabled === pendingEnabled) {
    setPendingEnabled(null);
  }

  const handleToggle = useCallback(async () => {
    const targetEnabled = !isEnabled;
    setPendingEnabled(targetEnabled);

    let newContainerTypes = [...(containerTypes ?? [])];

    if (isEnabled) {
      newContainerTypes = newContainerTypes.filter(
        (type) =>
          type !== TransactionContainerType.EnforcedSimulations &&
          type !== TransactionContainerType.RevokeApproval,
      );
    } else {
      newContainerTypes.push(TransactionContainerType.EnforcedSimulations);

      if (isRevokeApprovalsEnabled) {
        newContainerTypes.push(TransactionContainerType.RevokeApproval);
      }
    }

    try {
      const containers = await applyTransactionContainersExisting(
        transactionId,
        newContainerTypes,
        true,
      );
      onAppliedContainers(containers);
    } catch {
      setPendingEnabled(null);
    }
  }, [
    containerTypes,
    isEnabled,
    isRevokeApprovalsEnabled,
    onAppliedContainers,
    transactionId,
  ]);

  if (isToggling) {
    return (
      <Icon
        name={IconName.Loading}
        size={IconSize.Md}
        color={IconColor.IconAlternative}
        className="animate-spin"
        data-testid="enforced-simulations-loading"
      />
    );
  }

  return (
    <Checkbox
      id="enforced-simulations-toggle"
      data-testid="enforced-simulations-toggle"
      isSelected={isEnabled}
      onChange={() => handleToggle()}
      inputProps={{ 'data-testid': 'enforced-simulations-toggle-input' }}
    />
  );
}

function getEnforcedSimulationsSlippageMetric(
  slippage: number | undefined,
): number | null {
  return slippage === undefined
    ? null
    : getEnforcedSimulationsSlippageBasisPoints(slippage);
}

function TitleRow({
  onTooltipOpened,
}: Readonly<{ onTooltipOpened: () => void }>) {
  const t = useI18nContext();
  const { isApplied } = useApprovalResets();

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={1}
    >
      <Icon
        name={IconName.SecurityKey}
        size={IconSize.Sm}
        color={IconColor.IconDefault}
      />

      <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
        {t('addedProtectionTitle')}
      </Text>

      <Tooltip
        title={
          isApplied
            ? t('addedProtectionTooltipRevoke')
            : t('addedProtectionTooltip')
        }
        position="top"
        distance={8}
        tag="span"
        wrapperStyle={{ display: 'flex', alignItems: 'center' }}
        style={{ display: 'flex', alignItems: 'center' }}
        onShown={onTooltipOpened}
      >
        <Icon
          name={IconName.Question}
          size={IconSize.Sm}
          color={IconColor.IconMuted}
        />
      </Tooltip>

      <Box
        data-testid="enforced-simulations-optional-badge"
        backgroundColor={BoxBackgroundColor.InfoMuted}
        alignItems={BoxAlignItems.Center}
        paddingLeft={2}
        paddingRight={2}
        className="rounded py-px"
      >
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.InfoDefault}
          fontWeight={FontWeight.Medium}
        >
          {t('addedProtectionOptionalBadge')}
        </Text>
      </Box>
    </Box>
  );
}

function Description({
  onLearnMoreClicked,
}: Readonly<{
  onLearnMoreClicked: () => void;
}>) {
  const t = useI18nContext();
  const { isApplied } = useApprovalResets();

  return (
    <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
      {isApplied
        ? t('addedProtectionDescriptionRevoke')
        : t('addedProtectionDescription')}{' '}
      <a
        href={ADDED_PROTECTION_LEARN_MORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="enforced-simulations-learn-more"
        className="text-primary-default hover:underline"
        onClick={onLearnMoreClicked}
      >
        {t('learnMore').charAt(0).toUpperCase() + t('learnMore').slice(1)}
      </a>
    </Text>
  );
}
