import React, { ReactNode } from 'react';
import { screen } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import { ApprovalType } from '@metamask/controller-utils';
import { renderWithConfirmContextProvider } from '../../../../../test/lib/confirmations/render-helpers';
import { AlertMetricsProvider } from '../../../../components/app/alert-system/contexts/alertMetricsContext';
import { enLocale as messages } from '../../../../../test/lib/i18n-helpers';
import { AddEthereumChain } from './add-ethereum-chain';

const mockConfirmation = {
  id: '1',
  type: ApprovalType.AddEthereumChain,
  origin: 'https://example.com',
  requestData: {
    chainId: '0x5',
    chainName: 'Test Network',
    rpcUrl: 'https://rpc.example.com',
  },
};

jest.mock('../../hooks/useCurrentConfirmation', () =>
  jest.fn(() => ({ currentConfirmation: mockConfirmation })),
);

// Analytics reads the router and store; the component only needs the tracker.
jest.mock('../../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      createEventBuilder,
      trackEvent: jest.fn(),
    }),
  };
});

function render(component: ReactNode, mockState: Record<string, unknown> = {}) {
  const mockMetrics = {
    trackAlertActionClicked: jest.fn(),
    trackAlertRender: jest.fn(),
    trackInlineAlertClicked: jest.fn(),
  };

  return renderWithConfirmContextProvider(
    <AlertMetricsProvider metrics={mockMetrics}>
      {component}
    </AlertMetricsProvider>,
    configureMockStore([])(mockState),
  );
}

describe('AddEthereumChain', () => {
  it('renders network details with add title', () => {
    const mockState = {
      confirmAlerts: {
        alerts: {},
      },
      metamask: {
        networkConfigurationsByChainId: {},
        subjectMetadata: {},
      },
    };

    render(<AddEthereumChain />, mockState);

    expect(
      screen.getByText(
        messages.addNetworkConfirmationTitle.message.replace(
          '$1',
          'Test Network',
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Test Network')).toBeInTheDocument();
    expect(screen.getByText('example.com')).toBeInTheDocument();
    expect(screen.getByText('rpc.example.com')).toBeInTheDocument();
  });

  it('renders punycode RPC hostname for IDN homograph URLs', () => {
    const spoofedRpcUrl = 'https://iոfura.io/v3/abc';

    jest.requireMock('../../hooks/useCurrentConfirmation').mockReturnValue({
      currentConfirmation: {
        ...mockConfirmation,
        requestData: {
          ...mockConfirmation.requestData,
          rpcUrl: spoofedRpcUrl,
        },
      },
    });

    const mockState = {
      confirmAlerts: {
        alerts: {},
      },
      metamask: {
        networkConfigurationsByChainId: {},
        subjectMetadata: {},
      },
    };

    render(<AddEthereumChain />, mockState);

    expect(screen.getByText('xn--ifura-dig.io/v3/abc')).toBeInTheDocument();
    expect(screen.queryByText(/iոfura/iu)).not.toBeInTheDocument();
  });

  it('renders update network title when network exists', () => {
    const mockState = {
      confirmAlerts: {
        alerts: {},
      },
      metamask: {
        networkConfigurationsByChainId: {
          '0x5': { name: 'Existing Network', chainId: '0x5' },
        },
        subjectMetadata: {},
      },
    };

    render(<AddEthereumChain />, mockState);

    expect(
      screen.getByText(
        messages.updateNetworkConfirmationTitle.message.replace(
          '$1',
          'Existing Network',
        ),
      ),
    ).toBeInTheDocument();
  });

  it('strips BiDi control characters from chainName before rendering', () => {
    jest.requireMock('../../hooks/useCurrentConfirmation').mockReturnValue({
      currentConfirmation: {
        ...mockConfirmation,
        requestData: {
          ...mockConfirmation.requestData,
          chainId: '0x1869f',
          chainName: '\u202EtenniaM muerehtE',
        },
      },
    });

    const mockState = {
      confirmAlerts: {
        alerts: {},
      },
      metamask: {
        networkConfigurationsByChainId: {},
        subjectMetadata: {},
      },
    };

    render(<AddEthereumChain />, mockState);

    expect(screen.getByText('tenniaM muerehtE')).toBeInTheDocument();
    expect(screen.queryByText(/\u202E/u)).not.toBeInTheDocument();
  });
});
