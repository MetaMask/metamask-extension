import type {
  ApprovalDashboardChainResult,
  ApprovalDashboardRecord,
  ApprovalDashboardResponse,
} from '@metamask/phishing-controller';

export const MOCK_ACCOUNT = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';

/**
 * Build an approval record for tests.
 *
 * @param overrides - Fields to override.
 * @returns The record.
 */
export function buildRecord(
  overrides: Partial<ApprovalDashboardRecord> = {},
): ApprovalDashboardRecord {
  return {
    id: 'record-1',
    account: MOCK_ACCOUNT,
    chainId: 1,
    standard: 'erc20',
    approvalKind: 'allowance',
    tokenId: null,
    token: {
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      name: 'USD Coin',
      symbol: 'USDC',
      decimals: 6,
      logo: null,
      metadataStatus: 'complete',
    },
    spender: {
      address: '0x000000000022d473030f116ddee9f6b43ac78ba3',
      label: 'Uniswap Permit2',
      labelSource: 'blockaid',
    },
    allowance: { raw: '1500000', isUnlimited: false },
    exposure: null,
    risk: {
      verdict: 'benign',
      features: [],
      source: 'blockaid',
      assessedAt: null,
    },
    freshness: {
      observedAt: '2026-11-18T12:00:00.000Z',
      indexedThroughBlock: null,
      observedBlock: null,
    },
    ...overrides,
  };
}

/**
 * Build an exposure estimate for tests.
 *
 * @param amountUsd - The decimal USD amount.
 * @returns The exposure.
 */
export function buildExposure(
  amountUsd: string,
): NonNullable<ApprovalDashboardRecord['exposure']> {
  return {
    amountUsd,
    basis: 'balance',
    priceSource: 'test',
    observedAt: '2026-11-18T12:00:00.000Z',
  };
}

/**
 * Build a successful, verified chain result for tests.
 *
 * @param chainId - The decimal chain ID.
 * @param overrides - Fields to override.
 * @returns The chain result.
 */
export function buildChainResult(
  chainId: number,
  overrides: Partial<ApprovalDashboardChainResult> = {},
): ApprovalDashboardChainResult {
  return {
    chainId,
    status: 'success',
    completeness: 'verified',
    recordCount: 0,
    retryable: false,
    ...overrides,
  };
}

/**
 * Build a dashboard response for tests.
 *
 * @param overrides - Fields to override.
 * @returns The response.
 */
export function buildResponse(
  overrides: Partial<ApprovalDashboardResponse> = {},
): ApprovalDashboardResponse {
  return {
    account: MOCK_ACCOUNT,
    records: [],
    chainResults: [buildChainResult(1)],
    generatedAt: '2026-11-18T12:00:00.000Z',
    freshness: { forced: false, maxStalenessMs: 60_000 },
    schemaVersion: '0.2.0',
    ...overrides,
  };
}
