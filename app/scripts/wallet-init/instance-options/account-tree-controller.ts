import type { AccountId } from '@metamask/keyring-utils';
import type { WalletOptions } from '@metamask/wallet';
import {
  TraceName,
  trace,
  type TraceCallback,
  type TraceContext,
  type TraceRequest,
} from '../../../../shared/lib/trace';
import type { AccountTreeControllerInitMessenger } from '../messengers/account-tree-controller-messenger';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { createEventBuilder, trackEvent } from '../../controllers/analytics';

const ACCOUNT_SYNC_ROOT_TRACE_NAMES = new Set<string>([
  TraceName.AccountSyncFull,
]);

function traceWithAccountSyncRootBoundary<ResultType>(
  request: TraceRequest,
  fn: TraceCallback<ResultType>,
): ResultType;
function traceWithAccountSyncRootBoundary(request: TraceRequest): TraceContext;
function traceWithAccountSyncRootBoundary<ResultType>(
  request: TraceRequest,
  fn?: TraceCallback<ResultType>,
): ResultType | TraceContext {
  const boundedRequest = ACCOUNT_SYNC_ROOT_TRACE_NAMES.has(request.name)
    ? { ...request, root: true }
    : request;
  return fn ? trace(boundedRequest, fn) : trace(boundedRequest);
}

/**
 * Supply Extension callbacks to the Wallet-owned account tree controller.
 *
 * @param initMessenger - Messenger for account ordering callbacks.
 * @returns The account tree controller options.
 */
export function getAccountTreeControllerInstanceOptions(
  initMessenger: AccountTreeControllerInitMessenger,
): NonNullable<WalletOptions['instanceOptions']['accountTreeController']> {
  return {
    // @ts-expect-error Controller uses string for names rather than enum
    trace: traceWithAccountSyncRootBoundary,
    backupAndSync: {
      onBackupAndSyncEvent: (event) => {
        trackEvent(
          createEventBuilder(MetaMetricsEventName.ProfileActivityUpdated)
            .addCategory(MetaMetricsEventCategory.BackupAndSync)
            .addProperties({
              ...event,
            })
            .build(),
        );
      },
    },
    accountOrderCallbacks: {
      isHiddenAccount: (accountId: AccountId) => {
        const internalAccount = initMessenger.call(
          'AccountsController:getAccount',
          accountId,
        );
        if (!internalAccount) {
          return false;
        }

        const accountOrderState = initMessenger.call(
          'AccountOrderController:getState',
        );
        return accountOrderState.hiddenAccountList.includes(
          internalAccount.address,
        );
      },
      isPinnedAccount: (accountId: AccountId) => {
        const internalAccount = initMessenger.call(
          'AccountsController:getAccount',
          accountId,
        );
        if (!internalAccount) {
          return false;
        }
        const accountOrderState = initMessenger.call(
          'AccountOrderController:getState',
        );

        return accountOrderState.pinnedAccountList.includes(
          internalAccount.address,
        );
      },
    },
  };
}
