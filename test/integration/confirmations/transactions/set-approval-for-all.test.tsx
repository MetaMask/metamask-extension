import { ApprovalType, ERC721 } from '@metamask/controller-utils';
import { act, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import nock from 'nock';
import * as backgroundConnection from '../../../../ui/store/background-connection';
import { tEn } from '../../../lib/i18n-helpers';
import { integrationTestRender } from '../../../lib/render-helpers';
import mockMetaMaskState from '../../data/integration-init-state.json';
import { createMockImplementation, mock4byte } from '../../helpers';
import { getUnapprovedSetApprovalForAllTransaction } from './transactionDataHelpers';

jest.mock('../../../../ui/store/background-connection', () => ({
  ...jest.requireActual('../../../../ui/store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

const mockedBackgroundConnection = jest.mocked(backgroundConnection);

const backgroundConnectionMocked = {
  onNotification: jest.fn(),
};
export const pendingTransactionId = '48a75190-45ca-11ef-9001-f3886ec2397c';
export const pendingTransactionTime = new Date().getTime();

const getMetaMaskStateWithUnapprovedSetApprovalForAllTransaction = (opts?: {
  showAdvanceDetails: boolean;
}) => {
  const account =
    mockMetaMaskState.internalAccounts.accounts[
      mockMetaMaskState.internalAccounts
        .selectedAccount as keyof typeof mockMetaMaskState.internalAccounts.accounts
    ];

  return {
    ...mockMetaMaskState,
    preferences: {
      ...mockMetaMaskState.preferences,
      showConfirmationAdvancedDetails: opts?.showAdvanceDetails ?? false,
    },
    pendingApprovals: {
      [pendingTransactionId]: {
        id: pendingTransactionId,
        origin: 'origin',
        time: pendingTransactionTime,
        type: ApprovalType.Transaction,
        requestData: {
          txId: pendingTransactionId,
        },
        requestState: null,
        expectsResult: false,
      },
    },
    pendingApprovalCount: 1,
    knownMethodData: {
      '0xa22cb465': {
        name: 'setApprovalForAll',
        params: [
          {
            type: 'address',
          },
          {
            type: 'bool',
          },
        ],
      },
    },
    transactions: [
      getUnapprovedSetApprovalForAllTransaction(
        account.address,
        pendingTransactionId,
        pendingTransactionTime,
      ),
    ],
  };
};

const advancedDetailsMockedRequests = {
  'GasFeeController:getTimeEstimate': {
    lowerTimeBound: new Date().getTime(),
    upperTimeBound: new Date().getTime(),
  },
  'LegacyBackgroundApiService:getNextNonce': '9',
  'LegacyBackgroundApiService:decodeTransactionData': {
    data: [
      {
        name: 'setApprovalForAll',
        params: [
          {
            type: 'address',
            value: '0x2e0D7E8c45221FcA00d74a3609A0f7097035d09B',
          },
          {
            type: 'bool',
            value: true,
          },
        ],
      },
    ],
    source: 'FourByte',
  },
  'PreferencesController:addKnownMethodData': {},
};

const setupSubmitRequestToBackgroundMocks = (
  mockRequests?: Record<string, unknown>,
) => {
  mockedBackgroundConnection.submitRequestToBackground.mockImplementation(
    createMockImplementation({
      ...advancedDetailsMockedRequests,
      ...mockRequests,
    }),
  );
};

describe('ERC721 setApprovalForAll Confirmation', () => {
  beforeAll(() => {
    global.ethereumProvider = {
      request: jest.fn(),

      // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31973
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;
  });

  beforeEach(() => {
    jest.resetAllMocks();
    setupSubmitRequestToBackgroundMocks({
      'LegacyBackgroundApiService:getTokenStandardAndDetailsByChain': {
        standard: ERC721,
      },
    });
    const INCREASE_SET_APPROVAL_FOR_ALL_HEX_SIG = '0xa22cb465';
    const INCREASE_SET_APPROVAL_FOR_ALL_TEXT_SIG =
      'setApprovalForAll(address,bool)';
    mock4byte(
      INCREASE_SET_APPROVAL_FOR_ALL_HEX_SIG,
      INCREASE_SET_APPROVAL_FOR_ALL_TEXT_SIG,
    );
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31973
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (global as any).ethereumProvider;
  });

  it('displays set approval for all request title', async () => {
    const mockedMetaMaskState =
      getMetaMaskStateWithUnapprovedSetApprovalForAllTransaction();

    await act(async () => {
      await integrationTestRender({
        preloadedState: mockedMetaMaskState,
        backgroundConnection: backgroundConnectionMocked,
      });
    });

    expect(
      await screen.findByText(tEn('setApprovalForAllRedesignedTitle')),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(tEn('confirmTitleDescApproveTransaction')),
    ).toBeInTheDocument();
  });

  it('displays set approval for all simulation section', async () => {
    const mockedMetaMaskState =
      getMetaMaskStateWithUnapprovedSetApprovalForAllTransaction();

    await act(async () => {
      await integrationTestRender({
        preloadedState: mockedMetaMaskState,
        backgroundConnection: backgroundConnectionMocked,
      });
    });

    const simulationSection = await screen.findByTestId(
      'confirmation__simulation_section',
    );
    expect(simulationSection).toBeInTheDocument();

    expect(simulationSection).toHaveTextContent(
      tEn('simulationDetailsSetApprovalForAllDesc'),
    );
    expect(simulationSection).toHaveTextContent(tEn('withdrawing'));
    const spendingCapValue = await screen.findByTestId(
      'simulation-token-value',
    );
    expect(simulationSection).toContainElement(spendingCapValue);
    expect(spendingCapValue).toHaveTextContent(tEn('all'));
    expect(simulationSection).toHaveTextContent('0x07614...3ad68');
  });

  it('displays approve details with correct data', async () => {
    const testUser = userEvent.setup();

    const mockedMetaMaskState =
      getMetaMaskStateWithUnapprovedSetApprovalForAllTransaction();

    await act(async () => {
      await integrationTestRender({
        preloadedState: mockedMetaMaskState,
        backgroundConnection: backgroundConnectionMocked,
      });
    });

    const approveDetails = await screen.findByTestId(
      'confirmation__approve-details',
    );
    expect(approveDetails).toBeInTheDocument();
    const approveDetailsSpender = await screen.findByTestId(
      'confirmation__approve-spender',
    );

    expect(approveDetails).toContainElement(approveDetailsSpender);
    expect(approveDetailsSpender).toHaveTextContent(tEn('permissionFor'));
    expect(approveDetailsSpender).toHaveTextContent(
      '0x9bc5baF874d2DA8D216aE9f137804184EE5AfEF4',
    );
    const spenderTooltip = await screen.findByTestId(
      'confirmation__approve-spender-tooltip',
    );
    expect(approveDetailsSpender).toContainElement(spenderTooltip);
    await testUser.hover(spenderTooltip);

    const spenderTooltipContent = await screen.findByText(
      tEn('spenderTooltipDesc'),
    );
    expect(spenderTooltipContent).toBeInTheDocument();

    const approveDetailsRequestFrom = await screen.findByTestId(
      'transaction-details-origin-row',
    );
    expect(approveDetails).toContainElement(approveDetailsRequestFrom);
    expect(approveDetailsRequestFrom).toHaveTextContent(tEn('requestFrom'));
    expect(approveDetailsRequestFrom).toHaveTextContent(
      'http://localhost:8086/',
    );

    const approveDetailsRequestFromTooltip = await screen.findByTestId(
      'transaction-details-origin-row-tooltip',
    );
    expect(approveDetailsRequestFrom).toContainElement(
      approveDetailsRequestFromTooltip,
    );
    await testUser.hover(approveDetailsRequestFromTooltip);
    const requestFromTooltipContent = await screen.findByText(
      tEn('requestFromTransactionDescription'),
    );
    expect(requestFromTooltipContent).toBeInTheDocument();
  });

  it('displays the advanced transaction details section', async () => {
    const testUser = userEvent.setup();

    const mockedMetaMaskState =
      getMetaMaskStateWithUnapprovedSetApprovalForAllTransaction({
        showAdvanceDetails: true,
      });

    await act(async () => {
      await integrationTestRender({
        preloadedState: mockedMetaMaskState,
        backgroundConnection: backgroundConnectionMocked,
      });
    });

    const approveDetails = await screen.findByTestId(
      'confirmation__approve-details',
    );
    expect(approveDetails).toBeInTheDocument();

    const approveDetailsRecipient = await screen.findByTestId(
      'transaction-details-recipient-row',
    );
    expect(approveDetails).toContainElement(approveDetailsRecipient);
    expect(approveDetailsRecipient).toHaveTextContent(tEn('interactingWith'));
    expect(approveDetailsRecipient).toHaveTextContent(
      '0x076146c765189d51bE3160A2140cF80BFC73ad68',
    );

    const approveDetailsRecipientTooltip = await screen.findByTestId(
      'transaction-details-recipient-row-tooltip',
    );
    expect(approveDetailsRecipient).toContainElement(
      approveDetailsRecipientTooltip,
    );
    await testUser.hover(approveDetailsRecipientTooltip);
    const recipientTooltipContent = await screen.findByText(
      tEn('interactingWithTransactionDescription'),
    );
    expect(recipientTooltipContent).toBeInTheDocument();

    const approveMethodData = await screen.findByTestId(
      'transaction-details-method-data-row',
    );
    expect(approveDetails).toContainElement(approveMethodData);
    expect(approveMethodData).toHaveTextContent(tEn('methodData'));
    expect(approveMethodData).toHaveTextContent('setApprovalForAll');
    const approveMethodDataTooltip = await screen.findByTestId(
      'transaction-details-method-data-row-tooltip',
    );
    expect(approveMethodData).toContainElement(approveMethodDataTooltip);
    await testUser.hover(approveMethodDataTooltip);
    const approveMethodDataTooltipContent = await screen.findByText(
      tEn('methodDataTransactionDesc'),
    );
    expect(approveMethodDataTooltipContent).toBeInTheDocument();

    const approveDetailsNonce = await screen.findByTestId(
      'advanced-details-nonce-section',
    );
    expect(approveDetailsNonce).toBeInTheDocument();

    const dataSection = await screen.findByTestId(
      'advanced-details-data-section',
    );
    expect(dataSection).toBeInTheDocument();

    const dataSectionFunction = await screen.findByTestId(
      'advanced-details-data-function',
    );
    expect(dataSection).toContainElement(dataSectionFunction);
    expect(dataSectionFunction).toHaveTextContent(
      tEn('transactionDataFunction'),
    );
    expect(dataSectionFunction).toHaveTextContent('setApprovalForAll');

    const approveDataParams1 = await screen.findByTestId(
      'advanced-details-data-param-0',
    );
    expect(dataSection).toContainElement(approveDataParams1);
    expect(approveDataParams1).toHaveTextContent('Param #1');
    expect(approveDataParams1).toHaveTextContent('0x2e0D7...5d09B');

    const approveDataParams2 = await screen.findByTestId(
      'advanced-details-data-param-1',
    );
    expect(dataSection).toContainElement(approveDataParams2);
    expect(approveDataParams2).toHaveTextContent('Param #2');
    expect(approveDataParams2).toHaveTextContent('true');
  });
});
