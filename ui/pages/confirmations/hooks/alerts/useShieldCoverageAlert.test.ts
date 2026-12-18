// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
/* eslint-disable @typescript-eslint/naming-convention */
import type { ReactElement } from 'react';
import { it } from '@jest/globals';
import { TransactionType } from '@metamask/transaction-controller';
import { renderHookWithConfirmContextProvider } from '../../../../../test/lib/confirmations/render-helpers';
import {
  getMockApproveConfirmState,
  getMockTypedSignConfirmStateForRequest,
} from '../../../../../test/data/confirmations/helper';
import { tEn } from '../../../../../test/lib/i18n-helpers';
import { RowAlertKey } from '../../../../components/app/confirm/info/row/constants';
import { Severity } from '../../../../helpers/constants/design-system';
import { useTransactionEventFragment } from '../useTransactionEventFragment';
import { useSignatureEventFragment } from '../useSignatureEventFragment';
import { useShieldCoverageAlert } from './useShieldCoverageAlert';

jest.mock('../transactions/useEnableShieldCoverageChecks', () => ({
  ...jest.requireActual('../transactions/useEnableShieldCoverageChecks'),
  useEnableShieldCoverageChecks: jest.fn(() => ({
    isEnabled: true,
    isPaused: false,
    coverage: 'shield',
  })),
}));

const mockUseNavigate = jest.fn();
jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
  };
});

const updateTransactionEventFragmentMock = jest.fn();
const updateSignatureEventFragmentMock = jest.fn();

jest.mock('../useTransactionEventFragment');

jest.mock('../useSignatureEventFragment');

const { useEnableShieldCoverageChecks } = jest.requireMock(
  '../transactions/useEnableShieldCoverageChecks',
) as { useEnableShieldCoverageChecks: jest.Mock };

describe('useShieldCoverageAlert', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useEnableShieldCoverageChecks.mockReturnValue({
      isEnabled: true,
      isPaused: false,
      coverage: 'shield',
    });

    (useTransactionEventFragment as jest.Mock).mockReturnValue({
      updateTransactionEventFragment: updateTransactionEventFragmentMock,
    });

    (useSignatureEventFragment as jest.Mock).mockReturnValue({
      updateSignatureEventFragment: updateSignatureEventFragmentMock,
    });
  });

  const getStateWithCoverage = (
    status?: string,
    reasonCode = 'E104',
    isTransaction: boolean = true,
    latency: number | string = 'N/A',
  ): Record<string, unknown> => {
    const mockId = '123';
    const baseState = isTransaction
      ? getMockApproveConfirmState()
      : getMockTypedSignConfirmStateForRequest({
          id: mockId,
          type: TransactionType.signTypedData,
          msgParams: {
            from: '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
            data: '0x5369676e20696e746f20e280ae204556494c',
            origin: 'https://metamask.github.io',
            siwe: { isSIWEMessage: false, parsedMessage: null },
          },
        });
    const { metamask } = baseState as unknown as {
      metamask: { transactions: { id: number }[] };
    };

    const txId = isTransaction ? metamask.transactions[0].id : mockId;

    return {
      ...baseState,
      metamask: {
        ...metamask,
        coverageResults: {
          [txId]: {
            results: [
              {
                status,
                reasonCode,
                metrics: {
                  latency,
                },
              },
            ],
          },
        },
      },
    } as Record<string, unknown>;
  };

  it('returns empty array when shield coverage checks are disabled', () => {
    useEnableShieldCoverageChecks.mockReturnValue({
      isEnabled: false,
      isPaused: false,
    });

    const baseState = getMockApproveConfirmState();
    const { metamask } = baseState as unknown as {
      metamask: { transactions: { id: number }[] };
    };
    const txId = metamask.transactions[0].id;
    const state = {
      ...baseState,
      metamask: {
        ...metamask,
        coverageResults: {
          [txId]: { results: [] },
        },
      },
    } as unknown as Record<string, unknown>;

    const { result } = renderHookWithConfirmContextProvider(
      () => useShieldCoverageAlert(),
      state,
    );

    expect(result.current).toEqual([]);
  });

  it('returns success alert when status is covered', () => {
    const state = getStateWithCoverage('covered', 'E104');

    const { result } = renderHookWithConfirmContextProvider(
      () => useShieldCoverageAlert(),
      state,
    );

    expect(result.current).toHaveLength(1);
    const alert = result.current[0];
    expect(alert.key).toBe('shieldCoverageAlert');
    expect(alert.field).toBe(RowAlertKey.ShieldFooterCoverageIndicator);
    expect(alert.severity).toBe(Severity.Success);
    expect(alert.inlineAlertText).toBe(tEn('shieldCovered'));
    expect(alert.isOpenModalOnClick).toBe(true);
    expect(alert.showArrow).toBe(false);
    expect(alert.reason).toBe(tEn('shieldCoverageAlertMessageTitleCovered'));
    expect(alert.content).toBeTruthy();
  });

  it('returns info alert when status is not covered', () => {
    const state = getStateWithCoverage('not_covered', 'E102');

    const { result } = renderHookWithConfirmContextProvider(
      () => useShieldCoverageAlert(),
      state,
    );

    expect(result.current).toHaveLength(1);
    const alert = result.current[0];
    expect(alert.severity).toBe(Severity.Disabled);
    expect(alert.inlineAlertText).toBe(tEn('shieldNotCovered'));
    expect(alert.isOpenModalOnClick).toBe(true);
  });

  it('updates transaction event fragment with covered status', () => {
    const state = getStateWithCoverage('covered', 'E104', true, 150);
    renderHookWithConfirmContextProvider(() => useShieldCoverageAlert(), state);
    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: {
          coverage: 'shield',
          shield_result: 'covered',
          shield_reason: 'shieldCoverageAlertCovered',
          shield_result_response_latency_ms: 150,
        },
      }),
      expect.anything(),
    );
  });

  it('updates transaction event fragment with not_covered_malicious status', () => {
    const state = getStateWithCoverage('malicious', 'E102');
    renderHookWithConfirmContextProvider(() => useShieldCoverageAlert(), state);
    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: {
          coverage: 'shield',
          shield_result: 'not_covered_malicious',
          shield_reason: 'shieldCoverageAlertMessagePotentialRisks',
          shield_result_response_latency_ms: 'N/A',
        },
      }),
      expect.anything(),
    );
  });

  it('updates transaction event fragment with not_covered status', () => {
    const state = getStateWithCoverage('unknown', 'E102');
    renderHookWithConfirmContextProvider(() => useShieldCoverageAlert(), state);
    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: {
          coverage: 'shield',
          shield_result: 'not_covered',
          shield_reason: 'shieldCoverageAlertMessagePotentialRisks',
          shield_result_response_latency_ms: 'N/A',
        },
      }),
      expect.anything(),
    );
  });

  it('updates transaction event fragment with loading/not_shown status', () => {
    const state = getStateWithCoverage(undefined, 'E102');
    renderHookWithConfirmContextProvider(() => useShieldCoverageAlert(), state);
    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: {
          coverage: 'shield',
          shield_result: 'loading',
          shield_reason: 'shieldCoverageAlertMessagePotentialRisks',
          shield_result_response_latency_ms: 'N/A',
        },
      }),
      expect.anything(),
    );
  });

  it('updates signature event fragment with correct metrics', () => {
    const state = getStateWithCoverage('covered', 'E104', false, 200);
    renderHookWithConfirmContextProvider(() => useShieldCoverageAlert(), state);

    expect(updateSignatureEventFragmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: {
          coverage: 'shield',
          shield_result: 'covered',
          shield_reason: 'shieldCoverageAlertCovered',
          shield_result_response_latency_ms: 200,
        },
      }),
    );
  });

  describe('modal body copy', () => {
    const getModalBodyStr = (content: unknown) =>
      (content as ReactElement<{ modalBodyStr: string }>).props.modalBodyStr;

    it.each([
      ['covered', 'E104', 'shieldCoverageAlertCovered'],
      ['unknown', 'E102', 'shieldCoverageAlertMessagePotentialRisks'],
      ['unknown', 'E008', 'shieldCoverageAlertMessageChainNotSupported'],
    ])(
      'shows Shield copy for Shield coverage when status is %s (%s)',
      (status, reasonCode, expectedModalBodyStr) => {
        const state = getStateWithCoverage(status, reasonCode);

        const { result } = renderHookWithConfirmContextProvider(
          () => useShieldCoverageAlert(),
          state,
        );

        expect(getModalBodyStr(result.current[0].content)).toBe(
          expectedModalBodyStr,
        );
      },
    );

    it.each([
      ['covered', 'E104', 'transactionProtectionAlertCovered'],
      ['unknown', 'E800', 'transactionProtectionAlertHighRiskTransaction'],
      ['unknown', 'E008', 'transactionProtectionAlertChainNotSupported'],
      ['malicious', 'E003', 'transactionProtectionAlertPotentialRisks'],
      ['unknown', 'E700', 'transactionProtectionAlertSignatureNotSupported'],
      ['unknown', 'E400', 'transactionProtectionAlertTxTypeNotSupported'],
      ['unknown', 'E007', 'transactionProtectionAlertUnknown'],
      ['unknown', 'E801', 'transactionProtectionAlertTokenTrustSignalWarning'],
    ])(
      'shows Plus copy for Plus coverage when status is %s (%s)',
      (status, reasonCode, expectedModalBodyStr) => {
        useEnableShieldCoverageChecks.mockReturnValue({
          isEnabled: true,
          isPaused: false,
          coverage: 'plus',
        });
        const state = getStateWithCoverage(status, reasonCode);

        const { result } = renderHookWithConfirmContextProvider(
          () => useShieldCoverageAlert(),
          state,
        );

        expect(getModalBodyStr(result.current[0].content)).toBe(
          expectedModalBodyStr,
        );
      },
    );

    it('has Plus copy that does not name Transaction Shield', () => {
      const plusKeys = [
        'transactionProtectionAlertCovered',
        'transactionProtectionAlertHighRiskTransaction',
        'transactionProtectionAlertChainNotSupported',
        'transactionProtectionAlertPotentialRisks',
        'transactionProtectionAlertSignatureNotSupported',
        'transactionProtectionAlertTokenTrustSignalWarning',
        'transactionProtectionAlertTxTypeNotSupported',
        'transactionProtectionAlertUnknown',
      ];

      plusKeys.forEach((key) => {
        expect(tEn(key, ['link', '$10,000'])).not.toMatch(/Shield/u);
      });
    });
  });

  it('updates transaction event fragment with plus coverage', () => {
    useEnableShieldCoverageChecks.mockReturnValue({
      isEnabled: true,
      isPaused: false,
      coverage: 'plus',
    });

    const state = getStateWithCoverage('covered', 'E104', true, 150);
    renderHookWithConfirmContextProvider(() => useShieldCoverageAlert(), state);

    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: {
          coverage: 'plus',
          shield_result: 'covered',
          shield_reason: 'shieldCoverageAlertCovered',
          shield_result_response_latency_ms: 150,
        },
      }),
      expect.anything(),
    );
  });
});
