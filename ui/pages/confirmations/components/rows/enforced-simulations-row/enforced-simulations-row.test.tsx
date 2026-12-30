/* eslint-disable @typescript-eslint/naming-convention */
import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import { TransactionContainerType } from '@metamask/transaction-controller';
import { getMockConfirmStateForTransaction } from '../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../test/data/confirmations/contract-interaction';
import { renderWithConfirmContextProvider } from '../../../../../../test/lib/confirmations/render-helpers';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { applyTransactionContainersExisting } from '../../../../../store/actions';
import { useEnforcedSimulationsEligibility } from '../../../hooks/useEnforcedSimulationsEligibility';
import { useTransactionEventFragment } from '../../../hooks/useTransactionEventFragment';
import { useApprovalResets } from '../../../hooks/useApprovalResets';
import { selectIsRevokeApprovalsEnabled } from '../../../selectors/feature-flags';
import { enLocale as messages } from '../../../../../../test/lib/i18n-helpers';
import { EnforcedSimulationsRow } from './enforced-simulations-row';

jest.mock('../../../../../hooks/useI18nContext');
jest.mock('../../../hooks/useApprovalResets');
jest.mock('../../../selectors/feature-flags', () => ({
  ...jest.requireActual('../../../selectors/feature-flags'),
  selectIsRevokeApprovalsEnabled: jest.fn(),
}));
jest.mock('../../../../../store/actions', () => ({
  ...jest.requireActual('../../../../../store/actions'),
  applyTransactionContainersExisting: jest.fn().mockResolvedValue({}),
}));
jest.mock('../../../hooks/useEnforcedSimulationsEligibility');
jest.mock('../../../hooks/useTransactionEventFragment');
jest.mock('../../../../../components/ui/tooltip', () => {
  const react = jest.requireActual('react');

  return {
    __esModule: true,
    default: ({
      children,
      onShown,
      title,
    }: {
      children: React.ReactNode;
      onShown?: () => void;
      title?: string;
    }) =>
      react.createElement(
        'span',
        {
          'data-testid': 'enforced-simulations-tooltip',
          'data-title': title,
          onMouseEnter: onShown,
        },
        children,
      ),
  };
});

const mockStore = configureMockStore([]);

const useEnforcedSimulationsEligibilityMock = jest.mocked(
  useEnforcedSimulationsEligibility,
);
const useI18nContextMock = jest.mocked(useI18nContext);
const useTransactionEventFragmentMock = jest.mocked(
  useTransactionEventFragment,
);
const useApprovalResetsMock = jest.mocked(useApprovalResets);
const updateTransactionEventFragmentMock = jest.fn();

function render({
  isEligible = true,
  isDefaultEnabled = true,
  hasPendingTrustSignals = false,
  containerTypes,
  origin,
  delegationAddress,
  component = <EnforcedSimulationsRow />,
  isRevokeApprovalsEnabled = false,
  isRevokeApplied = false,
}: {
  isEligible?: boolean;
  isDefaultEnabled?: boolean;
  hasPendingTrustSignals?: boolean;
  containerTypes?: TransactionContainerType[];
  origin?: string;
  delegationAddress?: string;
  component?: React.ReactElement;
  isRevokeApprovalsEnabled?: boolean;
  isRevokeApplied?: boolean;
} = {}) {
  useApprovalResetsMock.mockReturnValue({
    isApplied: isRevokeApplied,
    resets: [],
    pending: false,
  });
  jest
    .mocked(selectIsRevokeApprovalsEnabled)
    .mockReturnValue(isRevokeApprovalsEnabled);
  useEnforcedSimulationsEligibilityMock.mockReturnValue({
    isEligible,
    isDefaultEnabled,
    hasPendingTrustSignals,
  });

  useI18nContextMock.mockReturnValue(((key: string) => {
    const translations: Record<string, string> = {
      addedProtectionOptionalBadge:
        messages.addedProtectionOptionalBadge.message,
      addedProtectionTitle: messages.addedProtectionTitle.message,
      addedProtectionDescription: messages.addedProtectionDescription.message,
      addedProtectionDescriptionRevoke:
        messages.addedProtectionDescriptionRevoke.message,
      addedProtectionTooltip:
        "If the final transaction doesn't match this preview, it won't go through. You only pay the network fee.",
      addedProtectionTooltipRevoke:
        messages.addedProtectionTooltipRevoke.message,
      learnMore: 'Learn more',
    };
    return translations[key] ?? key;
  }) as ReturnType<typeof useI18nContext>);

  const transaction = genUnapprovedContractInteractionConfirmation({
    containerTypes,
    origin: origin ?? 'https://some-dapp.com',
    delegationAddress: delegationAddress as `0x${string}`,
  });

  const state = getMockConfirmStateForTransaction(transaction, {
    metamask: {},
  });

  return renderWithConfirmContextProvider(component, mockStore(state));
}

describe('EnforcedSimulationsRow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useTransactionEventFragmentMock.mockReturnValue({
      updateTransactionEventFragment: updateTransactionEventFragmentMock,
    });
  });

  it('renders nothing when enforced simulations is not eligible', async () => {
    const { container } = render({
      isEligible: false,
      containerTypes: undefined,
    });

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('renders nothing when the transaction is no longer eligible after opting out', async () => {
    const { container } = render({
      isEligible: false,
      containerTypes: [],
    });

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    expect(applyTransactionContainersExisting).not.toHaveBeenCalled();
  });

  it('keeps the row while protection is applied so the user can opt out after losing eligibility', async () => {
    const { getByTestId } = render({
      isEligible: false,
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    await waitFor(() => {
      expect(getByTestId('enforced-simulations-toggle-input')).toBeChecked();
    });
  });

  it('renders the component when enforced simulations is supported', async () => {
    const { getByTestId } = render({ containerTypes: [] });

    await waitFor(() => {
      expect(getByTestId('enforced-simulations-row')).toBeInTheDocument();
    });
  });

  it('hides the component when the simulation estimate fails', async () => {
    jest
      .mocked(applyTransactionContainersExisting)
      .mockRejectedValueOnce(new Error('No simulated gas returned'));

    const { container } = render({ containerTypes: undefined });

    expect(container).toBeEmptyDOMElement();

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('ignores stale auto-enable failures', async () => {
    let rejectFirstRequest: (error: Error) => void;
    const firstRequest = new Promise<never>((_, reject) => {
      rejectFirstRequest = reject;
    });
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    function RerenderableRow() {
      const [renderCount, setRenderCount] = React.useState(0);

      React.useEffect(() => {
        if (renderCount < 2) {
          setRenderCount((count) => count + 1);
        }
      }, [renderCount]);

      return <EnforcedSimulationsRow />;
    }

    useEnforcedSimulationsEligibilityMock
      .mockReturnValueOnce({
        isEligible: true,
        isDefaultEnabled: true,
        hasPendingTrustSignals: false,
      })
      .mockReturnValueOnce({
        isEligible: false,
        isDefaultEnabled: false,
        hasPendingTrustSignals: false,
      })
      .mockReturnValue({
        isEligible: true,
        isDefaultEnabled: true,
        hasPendingTrustSignals: false,
      });
    jest
      .mocked(applyTransactionContainersExisting)
      .mockImplementationOnce(() => firstRequest)
      .mockResolvedValueOnce({});

    render({
      containerTypes: undefined,
      component: <RerenderableRow />,
    });

    await waitFor(() => {
      expect(applyTransactionContainersExisting).toHaveBeenCalledTimes(2);
    });

    consoleError.mockClear();
    await act(async () => {
      rejectFirstRequest(new Error('Stale request failed'));
    });

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('waits for pending trust signals before initializing the default', async () => {
    function RerenderableRow() {
      const [, setRenderCount] = React.useState(0);

      return (
        <>
          <button
            data-testid="settle-trust-signals"
            onClick={() => setRenderCount((count) => count + 1)}
          />
          <EnforcedSimulationsRow />
        </>
      );
    }

    const { getByTestId } = render({
      isDefaultEnabled: false,
      hasPendingTrustSignals: true,
      containerTypes: undefined,
      component: <RerenderableRow />,
    });

    expect(applyTransactionContainersExisting).not.toHaveBeenCalled();

    useEnforcedSimulationsEligibilityMock.mockReturnValue({
      isEligible: true,
      isDefaultEnabled: true,
      hasPendingTrustSignals: false,
    });
    fireEvent.click(getByTestId('settle-trust-signals'));

    await waitFor(() => {
      expect(applyTransactionContainersExisting).toHaveBeenCalledTimes(1);
      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [TransactionContainerType.EnforcedSimulations],
      );
    });
  });

  it('enables enforced simulations by default for warning or malicious transactions', async () => {
    jest.mocked(applyTransactionContainersExisting).mockResolvedValueOnce({
      enforcedSimulationsSlippage: 2.5,
    });

    render({ isDefaultEnabled: true, containerTypes: undefined });

    await waitFor(() => {
      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [TransactionContainerType.EnforcedSimulations],
      );
      expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
        {
          properties: {
            enforced_simulations_default_enabled: true,
            enforced_simulation_slippage_bps: 250,
            revoke_approval_count: null,
          },
        },
        expect.any(String),
      );
    });
  });

  it('initializes benign transactions with enforced simulations opted out', async () => {
    render({ isDefaultEnabled: false, containerTypes: undefined });

    await waitFor(() => {
      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [],
      );
      expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
        {
          properties: {
            enforced_simulations_default_enabled: false,
            enforced_simulation_slippage_bps: null,
            revoke_approval_count: null,
          },
        },
        expect.any(String),
      );
    });
  });

  it('renders the optional badge', async () => {
    const { getByTestId, getByText } = render({ containerTypes: [] });

    await waitFor(() => {
      expect(
        getByTestId('enforced-simulations-optional-badge'),
      ).toBeInTheDocument();
    });

    expect(
      getByText(messages.addedProtectionOptionalBadge.message),
    ).toBeInTheDocument();
  });

  it('renders the title and description', async () => {
    const { getByText } = render({ containerTypes: [] });

    await waitFor(() => {
      expect(
        getByText(messages.addedProtectionTitle.message),
      ).toBeInTheDocument();
    });

    expect(
      getByText(messages.addedProtectionDescription.message),
    ).toBeInTheDocument();
  });

  it('records learn more link clicks', async () => {
    const { findByTestId } = render({ containerTypes: [] });

    const link = await findByTestId('enforced-simulations-learn-more');
    fireEvent.click(link);

    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      {
        properties: {
          link_clicked: 'enforced_simulations_learn_more',
        },
      },
      expect.any(String),
    );
  });

  it('records tooltip opens', async () => {
    const { findByTestId } = render({ containerTypes: [] });

    const tooltip = await findByTestId('enforced-simulations-tooltip');
    fireEvent.mouseEnter(tooltip);

    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      {
        properties: {
          tooltip_opened: 'enforced_simulations',
        },
      },
      expect.any(String),
    );
  });

  it('renders the checkbox as checked when enabled', async () => {
    const { getByTestId } = render({
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    await waitFor(() => {
      const input = getByTestId(
        'enforced-simulations-toggle-input',
      ) as HTMLInputElement;
      expect(input).toBeChecked();
    });
  });

  it('renders the checkbox as unchecked when disabled', async () => {
    const { getByTestId } = render({ containerTypes: [] });

    await waitFor(() => {
      const input = getByTestId(
        'enforced-simulations-toggle-input',
      ) as HTMLInputElement;
      expect(input).not.toBeChecked();
    });
  });

  it('calls toggle actions when checkbox is clicked', async () => {
    const { getByTestId } = render({
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    await waitFor(() => {
      expect(
        getByTestId('enforced-simulations-toggle-input'),
      ).toBeInTheDocument();
    });

    const input = getByTestId(
      'enforced-simulations-toggle-input',
    ) as HTMLInputElement;

    await act(async () => {
      input.click();
    });

    expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
      expect.any(String),
      [],
      true,
    );
    expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
      {
        properties: {
          enforced_simulation_slippage_bps: null,
          revoke_approval_count: null,
        },
      },
      expect.any(String),
    );
  });

  it('keeps the row available when a toggle update fails', async () => {
    jest
      .mocked(applyTransactionContainersExisting)
      .mockRejectedValueOnce(new Error('Toggle update failed'));

    const { getByTestId } = render({
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    const input = await waitFor(() =>
      getByTestId('enforced-simulations-toggle-input'),
    );

    await act(async () => {
      input.click();
    });

    await waitFor(() => {
      expect(getByTestId('enforced-simulations-row')).toBeInTheDocument();
      expect(
        getByTestId('enforced-simulations-toggle-input'),
      ).toBeInTheDocument();
    });
  });

  it('shows a loading spinner while the container types are updating', async () => {
    const { getByTestId, queryByTestId } = render({
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    await waitFor(() => {
      expect(
        getByTestId('enforced-simulations-toggle-input'),
      ).toBeInTheDocument();
    });

    const input = getByTestId(
      'enforced-simulations-toggle-input',
    ) as HTMLInputElement;

    await act(async () => {
      input?.click();
    });

    expect(getByTestId('enforced-simulations-loading')).toBeInTheDocument();
    expect(
      queryByTestId('enforced-simulations-toggle'),
    ).not.toBeInTheDocument();
  });

  it('shows description text', async () => {
    const { getByText } = render({
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    await waitFor(() => {
      expect(
        getByText(
          "Because you're interacting with an unknown address, protection can prevent some malicious transactions.",
        ),
      ).toBeInTheDocument();
    });
  });

  describe('with RevokeApproval', () => {
    it('adds RevokeApproval on init when the flag is on', async () => {
      render({
        isDefaultEnabled: true,
        isRevokeApprovalsEnabled: true,
        containerTypes: undefined,
      });

      await waitFor(() => {
        expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
          expect.any(String),
          [
            TransactionContainerType.EnforcedSimulations,
            TransactionContainerType.RevokeApproval,
          ],
        );
      });
    });

    it('checks the flag for the transaction origin', async () => {
      render({
        isDefaultEnabled: true,
        isRevokeApprovalsEnabled: true,
        containerTypes: undefined,
        origin: 'https://opensea.io',
      });

      await waitFor(() => {
        expect(selectIsRevokeApprovalsEnabled).toHaveBeenCalledWith(
          expect.anything(),
          'https://opensea.io',
        );
      });
    });

    it('does not add RevokeApproval on init when the flag is off', async () => {
      render({
        isDefaultEnabled: true,
        isRevokeApprovalsEnabled: false,
        containerTypes: undefined,
      });

      await waitFor(() => {
        expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
          expect.any(String),
          [TransactionContainerType.EnforcedSimulations],
        );
      });
    });

    it('does not add RevokeApproval on init when enforced simulations is opted out', async () => {
      render({
        isDefaultEnabled: false,
        isRevokeApprovalsEnabled: true,
        containerTypes: undefined,
      });

      await waitFor(() => {
        expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
          expect.any(String),
          [],
        );
      });
    });

    it('writes the revoke approval count on init', async () => {
      jest.mocked(applyTransactionContainersExisting).mockResolvedValueOnce({
        enforcedSimulationsSlippage: 2.5,
        revokeApprovalCount: 2,
      });

      render({
        isDefaultEnabled: true,
        isRevokeApprovalsEnabled: true,
        containerTypes: undefined,
      });

      await waitFor(() => {
        expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
          {
            properties: {
              enforced_simulations_default_enabled: true,
              enforced_simulation_slippage_bps: 250,
              revoke_approval_count: 2,
            },
          },
          expect.any(String),
        );
      });
    });

    it('adds EnforcedSimulations and RevokeApproval when turned on with the flag on', async () => {
      const { getByTestId } = render({
        containerTypes: [],
        isRevokeApprovalsEnabled: true,
      });

      const input = await waitFor(() =>
        getByTestId('enforced-simulations-toggle-input'),
      );

      await act(async () => {
        input.click();
      });

      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [
          TransactionContainerType.EnforcedSimulations,
          TransactionContainerType.RevokeApproval,
        ],
        true,
      );
    });

    it('adds only EnforcedSimulations when turned on with the flag off', async () => {
      const { getByTestId } = render({
        containerTypes: [],
        isRevokeApprovalsEnabled: false,
      });

      const input = await waitFor(() =>
        getByTestId('enforced-simulations-toggle-input'),
      );

      await act(async () => {
        input.click();
      });

      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [TransactionContainerType.EnforcedSimulations],
        true,
      );
    });

    it('removes both EnforcedSimulations and RevokeApproval when turned off', async () => {
      const { getByTestId } = render({
        containerTypes: [
          TransactionContainerType.EnforcedSimulations,
          TransactionContainerType.RevokeApproval,
        ],
        isRevokeApprovalsEnabled: true,
      });

      const input = await waitFor(() =>
        getByTestId('enforced-simulations-toggle-input'),
      );

      await act(async () => {
        input.click();
      });

      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [],
        true,
      );
    });

    it('removes RevokeApproval when turned off with the flag off', async () => {
      const { getByTestId } = render({
        containerTypes: [
          TransactionContainerType.EnforcedSimulations,
          TransactionContainerType.RevokeApproval,
        ],
        isRevokeApprovalsEnabled: false,
      });

      const input = await waitFor(() =>
        getByTestId('enforced-simulations-toggle-input'),
      );

      await act(async () => {
        input.click();
      });

      expect(applyTransactionContainersExisting).toHaveBeenCalledWith(
        expect.any(String),
        [],
        true,
      );
    });

    it('writes the revoke approval count after a toggle', async () => {
      jest.mocked(applyTransactionContainersExisting).mockResolvedValueOnce({
        enforcedSimulationsSlippage: 1,
        revokeApprovalCount: 1,
      });

      const { getByTestId } = render({
        containerTypes: [],
        isRevokeApprovalsEnabled: true,
      });

      const input = await waitFor(() =>
        getByTestId('enforced-simulations-toggle-input'),
      );

      await act(async () => {
        input.click();
      });

      await waitFor(() => {
        expect(updateTransactionEventFragmentMock).toHaveBeenCalledWith(
          {
            properties: {
              enforced_simulation_slippage_bps: 100,
              revoke_approval_count: 1,
            },
          },
          expect.any(String),
        );
      });
    });

    it('shows the revoke description and tooltip while RevokeApproval is applied', async () => {
      const { getByText, getByTestId } = render({
        containerTypes: [
          TransactionContainerType.EnforcedSimulations,
          TransactionContainerType.RevokeApproval,
        ],
        isRevokeApplied: true,
      });

      await waitFor(() => {
        expect(
          getByText(messages.addedProtectionDescriptionRevoke.message),
        ).toBeInTheDocument();
      });
      expect(getByTestId('enforced-simulations-tooltip')).toHaveAttribute(
        'data-title',
        messages.addedProtectionTooltipRevoke.message,
      );
    });

    it("keeps today's copy when RevokeApproval is not applied", async () => {
      const { getByText, queryByText } = render({
        containerTypes: [TransactionContainerType.EnforcedSimulations],
        isRevokeApplied: false,
      });

      await waitFor(() => {
        expect(
          getByText(messages.addedProtectionDescription.message),
        ).toBeInTheDocument();
      });
      expect(
        queryByText(messages.addedProtectionDescriptionRevoke.message),
      ).not.toBeInTheDocument();
    });
  });
});
