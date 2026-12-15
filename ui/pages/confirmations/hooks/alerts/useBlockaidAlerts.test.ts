import {
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';

// Mocha type definitions are conflicting with Jest
import { it as jestIt } from '@jest/globals';
import { AppReviewBlocker } from '@metamask-previews/app-review-controller';
import {
  getMockConfirmStateForTransaction,
  getMockPersonalSignConfirmStateForRequest,
} from '../../../../../test/data/confirmations/helper';
import {
  BlockaidResultType,
  SecurityProvider,
} from '../../../../../shared/constants/security-provider';
import { renderHookWithConfirmContextProvider } from '../../../../../test/lib/confirmations/render-helpers';
import { Severity } from '../../../../helpers/constants/design-system';
import mockState from '../../../../../test/data/mock-state.json';
import { SecurityAlertResponse } from '../../types/confirm';
import useBlockaidAlert from './useBlockaidAlerts';

jest.mock('./useSendingAssetsFiatTotal', () => ({
  useSendingAssetsFiatTotal: jest.fn(() => null),
}));

const mockRecordBlocker = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../../hooks/useAppReview', () => ({
  useAppReview: () => ({
    recordBlocker: mockRecordBlocker,
  }),
}));

const mockSecurityAlertResponse: SecurityAlertResponse = {
  securityAlertId: 'test-id-mock',
  reason: 'test-reason',
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  result_type: BlockaidResultType.Malicious,
  features: ['Feature 1', 'Feature 2'],
};

const currentConfirmationMock = {
  id: '1',
  status: 'unapproved',
  time: new Date().getTime(),
  type: TransactionType.personalSign,
  securityAlertResponse: mockSecurityAlertResponse,
};

const EXPECTED_ALERT = {
  key: mockSecurityAlertResponse.securityAlertId,
  severity: Severity.Danger,
  message:
    'Security partners found risk signals in this request. Review before continuing.',
  alertDetails: mockSecurityAlertResponse.features,
  provider: SecurityProvider.Blockaid,
  reason: 'Risk signals detected',
};

const IGNORED_TYPES = [
  BlockaidResultType.Benign,
  BlockaidResultType.Loading,
  BlockaidResultType.NotApplicable,
  'NewUnexpectedTypeFromAPI',
];

describe('useBlockaidAlerts', () => {
  it('returns an empty array when there is no confirmation', () => {
    const { result } = renderHookWithConfirmContextProvider(
      () => useBlockaidAlert(),
      mockState,
    );
    expect(result.current).toEqual([]);
  });

  it('returns alerts when there is a valid PersonalSign confirmation with a security alert response', () => {
    const mockCurrentState = getMockPersonalSignConfirmStateForRequest(
      currentConfirmationMock,
      {
        metamask: {
          signatureSecurityAlertResponses: {
            'test-id-mock': mockSecurityAlertResponse,
          },
        },
      },
    );
    const { result } = renderHookWithConfirmContextProvider(
      () => useBlockaidAlert(),
      mockCurrentState,
    );

    expect(result.current).toHaveLength(1);
    expect(result.current[0].reportUrl).toBeDefined();
    delete result.current[0].reportUrl;
    expect(result.current[0]).toStrictEqual(EXPECTED_ALERT);
    expect(mockRecordBlocker).toHaveBeenCalledWith(
      AppReviewBlocker.SecurityAlert,
    );
  });

  it('returns alerts if confirmation is contract interaction with security alert response', () => {
    const mockCurrentState = getMockConfirmStateForTransaction({
      id: '1',
      type: TransactionType.contractInteraction,
      chainId: '0x5',
      securityAlertResponse: mockSecurityAlertResponse,
      status: TransactionStatus.unapproved,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useBlockaidAlert(),
      mockCurrentState,
    );

    expect(result.current).toHaveLength(1);
    expect(result.current[0].reportUrl).toBeDefined();
    delete result.current[0].reportUrl;
    expect(result.current[0]).toStrictEqual(EXPECTED_ALERT);
  });

  jestIt.each(IGNORED_TYPES)(
    'does NOT show alert for ignored result type: %s',
    (ignoredType: string) => {
      const mockCurrentState = getMockConfirmStateForTransaction({
        id: '1',
        type: TransactionType.contractInteraction,
        chainId: '0x5',
        status: TransactionStatus.unapproved,
        securityAlertResponse: {
          ...mockSecurityAlertResponse,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          result_type: ignoredType,
        },
      });

      const { result } = renderHookWithConfirmContextProvider(
        () => useBlockaidAlert(),
        mockCurrentState,
      );

      expect(result.current).toHaveLength(0);
    },
  );
});
