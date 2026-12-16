import { waitFor } from '@testing-library/react';
import React from 'react';
import { TransactionType } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import configureMockStore from 'redux-mock-store';
import {
  getMockApproveConfirmState,
  getMockConfirmStateForTransaction,
  getMockContractInteractionConfirmState,
  getMockPersonalSignConfirmState,
  getMockPersonalSignConfirmStateForRequest,
  getMockSetApprovalForAllConfirmState,
  getMockTypedSignConfirmState,
  getMockTypedSignConfirmStateForRequest,
} from '../../../../../../test/data/confirmations/helper';
import { unapprovedPersonalSignMsg } from '../../../../../../test/data/confirmations/personal_sign';
import {
  permitNFTSignatureMsg,
  permitSignatureMsg,
  permitSignatureMsgWithUnsignedFields,
  permitWitnessTransferFromWithTokenIdSignatureMsg,
} from '../../../../../../test/data/confirmations/typed_sign';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../test/data/confirmations/contract-interaction';
import { renderWithConfirmContextProvider } from '../../../../../../test/lib/confirmations/render-helpers';
import { tEn } from '../../../../../../test/lib/i18n-helpers';
import { upgradeAccountConfirmationOnly } from '../../../../../../test/data/confirmations/batch-transaction';
import {
  Alert,
  ConfirmAlertsState,
} from '../../../../../ducks/confirm-alerts/confirm-alerts';
import { Severity } from '../../../../../helpers/constants/design-system';
import { Confirmation } from '../../../types/confirm';
import { useApproveTokenSimulation } from '../info/approve/hooks/use-approve-token-simulation';
import { useIsNFT } from '../info/approve/hooks/use-is-nft';
import ConfirmTitle from './title';

jest.mock('../info/approve/hooks/use-approve-token-simulation', () => ({
  useApproveTokenSimulation: jest.fn(() => ({
    isUnlimitedSpendingCap: false,
    spendingCap: '1000',
    formattedSpendingCap: '1000',
    value: '1000',
    pending: false,
  })),
}));

jest.mock('../../../hooks/useAssetDetails', () => ({
  useAssetDetails: jest.fn(() => ({
    decimals: 18,
    userBalance: '1000000',
    tokenSymbol: 'TST',
  })),
}));

jest.mock('../info/approve/hooks/use-is-nft', () => ({
  useIsNFT: jest.fn(() => ({ isNFT: true })),
}));

jest.mock('../../../../../store/actions', () => ({
  getContractMethodData: jest.fn().mockReturnValue({ type: 'dummy' }),
}));

describe('ConfirmTitle', () => {
  it('should render a skeleton loader when there is no current confirmation', () => {
    const mockStateWithNoConfirmation = {
      ...getMockPersonalSignConfirmState(),
      metamask: {
        ...getMockPersonalSignConfirmState().metamask,
        pendingApprovals: {},
        unapprovedPersonalMsgs: {},
      },
    };
    const mockStore = configureMockStore([])(mockStateWithNoConfirmation);
    const { container } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(
      container.querySelector('[data-testid="confirm-title-skeleton"]'),
    ).toBeInTheDocument();
  });

  it('should not render title skeleton when loader is send', () => {
    const mockStateWithNoConfirmation = {
      ...getMockPersonalSignConfirmState(),
      metamask: {
        ...getMockPersonalSignConfirmState().metamask,
        pendingApprovals: {},
        unapprovedPersonalMsgs: {},
      },
    };
    const mockStore = configureMockStore([])(mockStateWithNoConfirmation);
    const { container } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
      '/confirm-transaction?loader=send',
    );

    expect(
      container.querySelector('[data-testid="confirm-title-skeleton"]'),
    ).not.toBeInTheDocument();
  });

  it('should render the title and description for a personal signature', () => {
    const mockStore = configureMockStore([])(getMockPersonalSignConfirmState());
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitleSignature'))).toBeInTheDocument();
    expect(getByText(tEn('confirmTitleDescSign'))).toBeInTheDocument();
  });

  it('should render the title and description for a permit signature', () => {
    const mockStore = configureMockStore([])(
      getMockTypedSignConfirmStateForRequest(permitSignatureMsg),
    );
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitlePermitTokens'))).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescPermitSignature')),
    ).toBeInTheDocument();
  });

  it('ignores unsigned permit fields when rendering the title', () => {
    const mockStore = configureMockStore([])(
      getMockTypedSignConfirmStateForRequest(
        permitSignatureMsgWithUnsignedFields,
      ),
    );
    const { getByText, queryByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitlePermitTokens'))).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescPermitSignature')),
    ).toBeInTheDocument();
    expect(
      queryByText(tEn('confirmTitleRevokeApproveTransaction')),
    ).not.toBeInTheDocument();
    expect(
      queryByText(tEn('confirmTitleApproveTransactionNFT')),
    ).not.toBeInTheDocument();
  });

  it('should render the title and description for a NFT permit signature', () => {
    const mockStore = configureMockStore([])(
      getMockTypedSignConfirmStateForRequest(permitNFTSignatureMsg),
    );
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(
      getByText(tEn('confirmTitleApproveTransactionNFT')),
    ).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescApproveTransaction')),
    ).toBeInTheDocument();
  });

  it('does not title a Permit2 transfer with a tokenId field as an NFT withdrawal', () => {
    const mockStore = configureMockStore([])(
      getMockTypedSignConfirmStateForRequest(
        permitWitnessTransferFromWithTokenIdSignatureMsg,
      ),
    );
    const { getByText, queryByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitlePermitTokens'))).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescPermitSignature')),
    ).toBeInTheDocument();
    expect(
      queryByText(tEn('confirmTitleApproveTransactionNFT')),
    ).not.toBeInTheDocument();
    expect(
      queryByText(tEn('confirmTitleDescApproveTransaction')),
    ).not.toBeInTheDocument();
  });

  it('should render the title and description for smart account upgrade correctly', () => {
    const mockStore = configureMockStore([])(
      getMockConfirmStateForTransaction(
        upgradeAccountConfirmationOnly as Confirmation,
      ),
    );
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitleAccountTypeSwitch'))).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescDelegationUpgrade')),
    ).toBeInTheDocument();
  });

  it('should render the title and description for typed signature', () => {
    const mockStore = configureMockStore([])(getMockTypedSignConfirmState());
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitleSignature'))).toBeInTheDocument();
    expect(getByText(tEn('confirmTitleDescSign'))).toBeInTheDocument();
  });

  it('should render the title and description for a contract interaction transaction', () => {
    const mockStore = configureMockStore([])(
      getMockContractInteractionConfirmState(),
    );
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitleTransaction'))).toBeInTheDocument();
  });

  it('does not render the generic batch title or nested transaction count for a money account deposit', () => {
    const transaction = {
      ...genUnapprovedContractInteractionConfirmation(),
      type: TransactionType.batch,
      nestedTransactions: [
        { type: TransactionType.tokenMethodApprove },
        { type: TransactionType.moneyAccountDeposit },
      ],
    } as Confirmation;
    const mockStore = configureMockStore([])(
      getMockConfirmStateForTransaction(transaction),
    );

    const { queryByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(queryByText(tEn('confirmTitleTransaction'))).not.toBeInTheDocument();
    expect(
      queryByText(tEn('includesXTransactions', ['2'])),
    ).not.toBeInTheDocument();
  });

  it('keeps the contract interaction title while spending-cap data is pending', () => {
    jest.mocked(useApproveTokenSimulation).mockReturnValueOnce({
      isUnlimitedSpendingCap: false,
      spendingCap: '0',
      formattedSpendingCap: '0',
      value: new BigNumber(0),
      pending: true,
    });
    const mockStore = configureMockStore([])(
      getMockContractInteractionConfirmState(),
    );

    const { getByText, queryByTestId } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitleTransaction'))).toBeInTheDocument();
    expect(queryByTestId('confirm-title-skeleton')).not.toBeInTheDocument();
  });

  it('should render the title and description for a approval transaction for NFTs', () => {
    const mockStore = configureMockStore([])(getMockApproveConfirmState());
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(
      getByText(tEn('confirmTitleApproveTransactionNFT')),
    ).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescApproveTransaction')),
    ).toBeInTheDocument();
  });

  it('should render the title and description for a approval transaction for erc20 tokens', () => {
    const mockedUseIsNFT = jest.mocked(useIsNFT);

    mockedUseIsNFT.mockImplementation(() => ({
      isNFT: false,
      pending: false,
    }));

    const mockStore = configureMockStore([])(getMockApproveConfirmState());
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    expect(getByText(tEn('confirmTitlePermitTokens'))).toBeInTheDocument();
    expect(
      getByText(tEn('confirmTitleDescERC20ApproveTransaction')),
    ).toBeInTheDocument();
  });

  it('should render the title and description for a setApprovalForAll transaction', async () => {
    const mockStore = configureMockStore([])(
      getMockSetApprovalForAllConfirmState(),
    );
    const { getByText } = renderWithConfirmContextProvider(
      <ConfirmTitle />,
      mockStore,
    );

    await waitFor(() => {
      expect(
        getByText(tEn('setApprovalForAllRedesignedTitle')),
      ).toBeInTheDocument();

      expect(
        getByText(tEn('confirmTitleDescApproveTransaction')),
      ).toBeInTheDocument();
    });
  });

  describe('Alert banner', () => {
    const alertMock = {
      severity: Severity.Danger,
      message: 'mock message',
      reason: 'mock reason',
      key: 'mock key',
    };

    const alertMock2 = {
      ...alertMock,
      key: 'mock key 2',
      reason: 'mock reason 2',
    };
    const mockAlertState = (state: Partial<ConfirmAlertsState> = {}) =>
      getMockPersonalSignConfirmStateForRequest(unapprovedPersonalSignMsg, {
        metamask: {},
        confirmAlerts: {
          alerts: {
            [unapprovedPersonalSignMsg.id]: [alertMock, alertMock2],
          },
          confirmed: {
            [unapprovedPersonalSignMsg.id]: {
              [alertMock.key]: false,
              [alertMock2.key]: false,
            },
          },
          ...state,
        },
      });
    it('renders an alert banner if there is a danger alert', () => {
      const mockStore = configureMockStore([])(
        mockAlertState({
          alerts: {
            [unapprovedPersonalSignMsg.id]: [alertMock as Alert],
          },
        }),
      );
      const { queryByText } = renderWithConfirmContextProvider(
        <ConfirmTitle />,
        mockStore,
      );

      expect(queryByText(alertMock.reason)).toBeInTheDocument();
      expect(queryByText(alertMock.message)).toBeInTheDocument();
    });

    it('renders multiple alert banner when there are multiple alerts', () => {
      const mockStore = configureMockStore([])(mockAlertState());

      const { getByText } = renderWithConfirmContextProvider(
        <ConfirmTitle />,
        mockStore,
      );

      expect(getByText(alertMock.reason)).toBeInTheDocument();
      expect(getByText(alertMock2.reason)).toBeInTheDocument();
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      TransactionType.musdClaim,
      TransactionType.musdConversion,
      TransactionType.perpsDeposit,
      TransactionType.perpsWithdraw,
      TransactionType.predictDeposit,
      TransactionType.predictWithdraw,
    ])('hides alert banner for %s transaction type', (type: string) => {
      const txId = `${type}-tx-id`;
      const transaction = {
        id: txId,
        type: type as TransactionType,
        chainId: '0x5',
        txParams: { from: '0x123' },
        status: 'unapproved',
        time: Date.now(),
      } as Confirmation;

      const stateWithAlert = getMockConfirmStateForTransaction(transaction, {
        metamask: {},
        confirmAlerts: {
          alerts: {
            [txId]: [alertMock as Alert],
          },
          confirmed: {
            [txId]: {
              [alertMock.key]: false,
            },
          },
        },
      });

      const mockStore = configureMockStore([])(stateWithAlert);
      const { queryByText } = renderWithConfirmContextProvider(
        <ConfirmTitle />,
        mockStore,
      );

      expect(queryByText(alertMock.reason)).not.toBeInTheDocument();
    });
  });
});
