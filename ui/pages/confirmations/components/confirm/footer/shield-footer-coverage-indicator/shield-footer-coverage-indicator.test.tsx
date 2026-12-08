import React from 'react';
import configureMockStore from 'redux-mock-store';

import { renderWithConfirmContextProvider } from '../../../../../../../test/lib/confirmations/render-helpers';
import { tEn } from '../../../../../../../test/lib/i18n-helpers';
import { getMockConfirmStateForTransaction } from '../../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../../test/data/confirmations/contract-interaction';
import ShieldFooterCoverageIndicator from './shield-footer-coverage-indicator';

jest.mock(
  '../../../../hooks/transactions/useEnableShieldCoverageChecks',
  () => ({
    useEnableShieldCoverageChecks: jest.fn(() => ({
      isEnabled: true,
      isPaused: false,
      isShowCoverageIndicator: true,
      coverage: 'shield',
    })),
  }),
);

jest.mock(
  '../../../../../../components/app/alert-system/contexts/alertMetricsContext',
  () => ({
    useAlertMetrics: jest.fn(() => ({
      trackInlineAlertClicked: jest.fn(),
      trackAlertRender: jest.fn(),
      trackAlertActionClicked: jest.fn(),
    })),
  }),
);

jest.mock('./shield-icon-animation', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: () => <div data-testid="shield-icon-animation" />,
}));

describe('ShieldFooterCoverageIndicator', () => {
  it('renders transaction shield label when coverage indicator is enabled', () => {
    const transaction = genUnapprovedContractInteractionConfirmation();
    const state = getMockConfirmStateForTransaction(transaction);
    const store = configureMockStore([])(state);

    const { getByText } = renderWithConfirmContextProvider(
      <ShieldFooterCoverageIndicator />,
      store,
    );

    expect(getByText(tEn('transactionShield'))).toBeInTheDocument();
  });

  it('renders transaction protection label when Plus coverage is selected', () => {
    const { useEnableShieldCoverageChecks } = jest.requireMock(
      '../../../../hooks/transactions/useEnableShieldCoverageChecks',
    ) as { useEnableShieldCoverageChecks: jest.Mock };
    useEnableShieldCoverageChecks.mockReturnValue({
      isEnabled: true,
      isPaused: false,
      isShowCoverageIndicator: true,
      coverage: 'plus',
    });

    const transaction = genUnapprovedContractInteractionConfirmation();
    const state = getMockConfirmStateForTransaction(transaction);
    const store = configureMockStore([])(state);

    const { getByText } = renderWithConfirmContextProvider(
      <ShieldFooterCoverageIndicator />,
      store,
    );

    expect(getByText(tEn('transactionProtection'))).toBeInTheDocument();
  });

  it('renders the shield label when coverage is missing', () => {
    const { useEnableShieldCoverageChecks } = jest.requireMock(
      '../../../../hooks/transactions/useEnableShieldCoverageChecks',
    ) as { useEnableShieldCoverageChecks: jest.Mock };
    useEnableShieldCoverageChecks.mockReturnValue({
      isEnabled: true,
      isPaused: false,
      isShowCoverageIndicator: true,
    });

    const transaction = genUnapprovedContractInteractionConfirmation();
    const state = getMockConfirmStateForTransaction(transaction);
    const store = configureMockStore([])(state);

    const { getByText } = renderWithConfirmContextProvider(
      <ShieldFooterCoverageIndicator />,
      store,
    );

    expect(getByText(tEn('transactionShield'))).toBeInTheDocument();
  });
});
