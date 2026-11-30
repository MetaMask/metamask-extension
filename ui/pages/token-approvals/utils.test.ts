import { buildRecord } from './test-utils';
import {
  getApprovalDashboardErrorInfo,
  getChainName,
  groupApprovalsByRisk,
} from './utils';

const withVerdict = (verdict: string, id = verdict) =>
  buildRecord({
    id,
    risk: {
      verdict: verdict as never,
      features: [],
      source: null,
      assessedAt: null,
    },
  });

describe('groupApprovalsByRisk', () => {
  it('groups malicious and warning apart, and benign with unknown and error', () => {
    const groups = groupApprovalsByRisk([
      withVerdict('benign'),
      withVerdict('malicious'),
      withVerdict('unknown'),
      withVerdict('warning'),
      withVerdict('error'),
    ]);

    expect(groups.malicious.map(({ id }) => id)).toStrictEqual(['malicious']);
    expect(groups.warning.map(({ id }) => id)).toStrictEqual(['warning']);
    expect(groups.open.map(({ id }) => id)).toStrictEqual([
      'benign',
      'unknown',
      'error',
    ]);
  });
});

describe('getApprovalDashboardErrorInfo', () => {
  it('reads a direct ApprovalDashboardError', () => {
    expect(
      getApprovalDashboardErrorInfo({ code: 'timeout', retryable: true }),
    ).toStrictEqual({ code: 'timeout', retryable: true });
  });

  it('reads an error wrapped by the background RPC layer', () => {
    const wrapped = {
      code: -32603,
      message: 'Internal error',
      data: { cause: { code: 'incompatible_schema', retryable: false } },
    };

    expect(getApprovalDashboardErrorInfo(wrapped)).toStrictEqual({
      code: 'incompatible_schema',
      retryable: false,
    });
  });

  for (const [label, error] of [
    ['a plain Error', new Error('boom')],
    ['undefined', undefined],
    ['an unrecognised code', { code: 'nope' }],
  ] as [string, unknown][]) {
    it(`treats ${label} as an unknown, retryable failure`, () => {
      expect(getApprovalDashboardErrorInfo(error)).toStrictEqual({
        code: 'unknown',
        retryable: true,
      });
    });
  }
});

describe('getChainName', () => {
  it('names a known chain', () => {
    expect(getChainName(10)).toBe('OP');
  });

  it('falls back to the hex chain ID', () => {
    expect(getChainName(123456)).toBe('0x1e240');
  });
});
