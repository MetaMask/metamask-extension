import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import type { ApprovalDashboardResponse } from '@metamask/phishing-controller';
import { useMessenger } from '../../../hooks/useMessenger';
import { selectEvmAddress } from '../../../selectors/activity';
import { TOKEN_APPROVALS_CHAIN_IDS } from '../constants';
import type { TokenApprovalsMessenger } from '../messenger';
import {
  getApprovalDashboardErrorInfo,
  type ApprovalDashboardErrorInfo,
} from '../utils';

export type ApprovalDashboardState = {
  /** The EVM account the state belongs to, or `undefined` if none. */
  address?: string;
  /** The latest successful response for `address`. */
  response?: ApprovalDashboardResponse;
  /**
   * The latest failure. With a `response`, the refresh failed and the
   * response is from an earlier request (stale).
   */
  error?: ApprovalDashboardErrorInfo;
  /** Whether a request is in flight. */
  isLoading: boolean;
};

export type UseApprovalDashboardResult = ApprovalDashboardState & {
  /** Fetch again. `forceFresh` asks the server to bypass its allowance cache. */
  refresh: (options?: { forceFresh?: boolean }) => void;
};

/**
 * Fetch the Token Approvals inventory for the selected account group's EVM
 * address on the V1 chains, via the background
 * `SecurityAlertsApiService:getApprovalDashboard` action (core
 * `@metamask/phishing-controller`).
 *
 * Responses that arrive after the account changed or a newer request started
 * are ignored. `SecurityAlertsApiService` cannot cancel an in-flight request
 * (identical concurrent calls share one), so this hook drops stale results
 * instead. A failed refresh keeps the previous result and reports the error
 * alongside it.
 *
 * Must be used under a route messenger with
 * `TOKEN_APPROVALS_ROUTE_ALLOWED_CAPABILITIES`.
 *
 * @returns The dashboard state and a `refresh` function.
 */
export function useApprovalDashboard(): UseApprovalDashboardResult {
  const messenger = useMessenger<TokenApprovalsMessenger>();
  // The EVM address of the selected account group, not the last-used EVM
  // account (which may belong to another group).
  const address = useSelector(selectEvmAddress);

  const [state, setState] = useState<ApprovalDashboardState>({
    isLoading: false,
  });
  const latestRequestId = useRef(0);

  const fetchDashboard = useCallback(
    async ({ forceFresh = false }: { forceFresh?: boolean } = {}) => {
      // Bumping the ID also discards any in-flight request for the previous
      // account.
      const requestId = latestRequestId.current + 1;
      latestRequestId.current = requestId;

      if (!address) {
        return;
      }

      // Drop another account's result before loading this one.
      setState((previous) =>
        previous.address === address
          ? { ...previous, isLoading: true }
          : { address, isLoading: true },
      );

      try {
        const response = await messenger.call(
          'SecurityAlertsApiService:getApprovalDashboard',
          { address, chainIds: TOKEN_APPROVALS_CHAIN_IDS, forceFresh },
        );
        if (requestId === latestRequestId.current) {
          setState({ address, response, isLoading: false });
        }
      } catch (error) {
        if (requestId === latestRequestId.current) {
          setState((previous) => ({
            ...previous,
            error: getApprovalDashboardErrorInfo(error),
            isLoading: false,
          }));
        }
      }
    },
    [address, messenger],
  );

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Invalidate any in-flight request when unmounting.
  useEffect(
    () => () => {
      latestRequestId.current += 1;
    },
    [],
  );

  // The single source of truth for "wrong account": state for any other
  // address (including the initial state) is never exposed.
  const current =
    state.address === address
      ? state
      : { address, isLoading: Boolean(address) };

  return { ...current, refresh: fetchDashboard };
}
