/* eslint-disable @typescript-eslint/naming-convention */
import { TransactionContainerType } from '@metamask/transaction-controller';
import { TransactionMetaMetricsEvent } from '../../../../../shared/constants/transaction';
import type { TransactionMetricsBuilder } from './types';

const SUBMITTED_STATE_EVENTS = new Set([
  TransactionMetaMetricsEvent.approved,
  TransactionMetaMetricsEvent.submitted,
  TransactionMetaMetricsEvent.finalized,
]);

export const getEnforcedSimulationsMetricsProperties: TransactionMetricsBuilder =
  ({ eventName, transactionMeta }) => {
    const isSubmittedState = SUBMITTED_STATE_EVENTS.has(eventName);
    const submittedEnabled =
      isSubmittedState &&
      Boolean(
        transactionMeta.containerTypes?.includes(
          TransactionContainerType.EnforcedSimulations,
        ),
      );
    const revokeApprovalSubmittedEnabled =
      isSubmittedState &&
      Boolean(
        transactionMeta.containerTypes?.includes(
          TransactionContainerType.RevokeApproval,
        ),
      );

    return {
      properties: {
        enforced_simulations_default_enabled: false,
        enforced_simulation_submitted_enabled: submittedEnabled,
        enforced_simulation_toggle_count: 0,
        revoke_approval_count: 0,
        revoke_approval_submitted_enabled: revokeApprovalSubmittedEnabled,
      },
      sensitiveProperties: {},
    };
  };
