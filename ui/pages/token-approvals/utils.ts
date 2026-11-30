import {
  getApprovalRiskLevel,
  isApprovalDashboardErrorCode,
  type ApprovalDashboardErrorCode,
  type ApprovalDashboardRecord,
} from '@metamask/phishing-controller';
import { toHex } from '@metamask/controller-utils';
import { NETWORK_TO_NAME_MAP } from '../../../shared/constants/network';

/** Risk groups, in display order. */
export const RISK_GROUPS = ['malicious', 'warning', 'open'] as const;

export type RiskGroup = (typeof RISK_GROUPS)[number];

type GroupedApprovals = Record<RiskGroup, ApprovalDashboardRecord[]>;

export type ApprovalDashboardErrorInfo = {
  code: ApprovalDashboardErrorCode | 'unknown';
  retryable: boolean;
};

/**
 * Group records by risk. Records keep server order within a group. Benign and
 * unknown share the "open" group; the row's risk tag tells them apart.
 *
 * @param records - The approval records.
 * @returns Records grouped into malicious, warning and open.
 */
export function groupApprovalsByRisk(
  records: ApprovalDashboardRecord[],
): GroupedApprovals {
  const groups: GroupedApprovals = { malicious: [], warning: [], open: [] };
  for (const record of records) {
    const level = getApprovalRiskLevel(record);
    if (level === 'malicious' || level === 'warning') {
      groups[level].push(record);
    } else {
      groups.open.push(record);
    }
  }
  return groups;
}

/**
 * Read the `ApprovalDashboardError` code and retryability from a rejection.
 * Errors from the background arrive wrapped by the RPC layer, with the
 * original error's fields under `data.cause`.
 *
 * @param error - The rejection value.
 * @returns The error code and whether a retry may succeed.
 */
export function getApprovalDashboardErrorInfo(
  error: unknown,
): ApprovalDashboardErrorInfo {
  const candidates = [
    error,
    (error as { data?: { cause?: unknown } })?.data?.cause,
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object') {
      const { code, retryable } = candidate as {
        code?: unknown;
        retryable?: unknown;
      };
      if (isApprovalDashboardErrorCode(code)) {
        return { code, retryable: retryable === true };
      }
    }
  }
  // Unclassified failures (e.g. a dropped background connection) are worth
  // retrying.
  return { code: 'unknown', retryable: true };
}

/**
 * Get the display name for a decimal chain ID from the response.
 *
 * @param chainId - The decimal chain ID.
 * @returns The network name, or the hex chain ID when unknown.
 */
export function getChainName(chainId: number): string {
  const hex = toHex(chainId);
  return NETWORK_TO_NAME_MAP[hex as keyof typeof NETWORK_TO_NAME_MAP] ?? hex;
}
