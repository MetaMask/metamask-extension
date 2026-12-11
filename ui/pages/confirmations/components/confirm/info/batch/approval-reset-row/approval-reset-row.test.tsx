import React from 'react';
import { waitFor } from '@testing-library/react';
import { renderWithConfirmContextProvider } from '../../../../../../../../test/lib/confirmations/render-helpers';
import { enLocale as messages } from '../../../../../../../../test/lib/i18n-helpers';
import configureStore from '../../../../../../../store/store';
import { getMockConfirmStateForTransaction } from '../../../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../../../test/data/confirmations/contract-interaction';
import { getTokenStandardAndDetailsByChain } from '../../../../../../../store/actions';
import { ApprovalReset } from '../../../../../../../../shared/lib/transaction/revoke-approvals';
import { ApprovalResetRow } from './approval-reset-row';

jest.mock('../../../../../../../store/actions', () => ({
  getTokenStandardAndDetailsByChain: jest.fn(),
}));

const TOKEN_ADDRESS_MOCK = '0x1111111111111111111111111111111111111111';
const SPENDER_MOCK = '0x3333333333333333333333333333333333333333';
const CHAIN_ID_MOCK = '0x1';

const ERC20_RESET_MOCK: ApprovalReset = {
  data: '0x095ea7b3',
  kind: 'erc20',
  nestedTransactionIndex: 0,
  spender: SPENDER_MOCK,
  to: TOKEN_ADDRESS_MOCK,
  tokenAddress: TOKEN_ADDRESS_MOCK,
};

const PERMIT2_RESET_MOCK: ApprovalReset = {
  data: '0x12345678',
  kind: 'permit2',
  nestedTransactionIndex: 1,
  spender: SPENDER_MOCK,
  to: '0x2222222222222222222222222222222222222222',
  tokenAddress: TOKEN_ADDRESS_MOCK,
};

const APPROVAL_FOR_ALL_RESET_MOCK: ApprovalReset = {
  data: '0x87654321',
  kind: 'approvalForAll',
  nestedTransactionIndex: 2,
  spender: SPENDER_MOCK,
  to: TOKEN_ADDRESS_MOCK,
  tokenAddress: TOKEN_ADDRESS_MOCK,
};

const ERC721_RESET_MOCK: ApprovalReset = {
  data: '0x095ea7b3',
  kind: 'erc721',
  nestedTransactionIndex: 3,
  spender: SPENDER_MOCK,
  to: TOKEN_ADDRESS_MOCK,
  tokenAddress: TOKEN_ADDRESS_MOCK,
  tokenId: '0x1f',
};

function render(reset: ApprovalReset) {
  const store = configureStore(
    getMockConfirmStateForTransaction(
      genUnapprovedContractInteractionConfirmation({ chainId: CHAIN_ID_MOCK }),
    ),
  );

  return renderWithConfirmContextProvider(
    <ApprovalResetRow chainId={CHAIN_ID_MOCK} reset={reset} />,
    store,
  );
}

describe('ApprovalResetRow', () => {
  const getTokenStandardAndDetailsByChainMock = jest.mocked(
    getTokenStandardAndDetailsByChain,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    getTokenStandardAndDetailsByChainMock.mockResolvedValue({
      symbol: 'USDC',
    } as never);
  });

  it('renders the revoke label with the token symbol', async () => {
    const { getByTestId, findByText } = render(ERC20_RESET_MOCK);

    expect(getByTestId('approval-reset-row')).toBeInTheDocument();
    expect(
      await findByText(
        messages.approvalResetTitle.message.replace('$1', 'USDC'),
      ),
    ).toBeInTheDocument();
  });

  it('looks up the symbol on the transaction chain', async () => {
    render(ERC20_RESET_MOCK);

    await waitFor(() => {
      expect(getTokenStandardAndDetailsByChainMock).toHaveBeenCalledWith(
        TOKEN_ADDRESS_MOCK,
        undefined,
        undefined,
        CHAIN_ID_MOCK,
      );
    });
  });

  it('renders the spender of an ERC-20 reset', async () => {
    const { findByText } = render(ERC20_RESET_MOCK);

    expect(await findByText(messages.spender.message)).toBeInTheDocument();
    expect(getTokenStandardAndDetailsByChainMock).toHaveBeenCalled();
  });

  it('renders a zero amount with the token symbol for an ERC-20 reset', async () => {
    const { findByText } = render(ERC20_RESET_MOCK);

    expect(await findByText('0 USDC')).toBeInTheDocument();
  });

  it('renders a zero amount with the token symbol for a Permit2 reset', async () => {
    const { findByText } = render(PERMIT2_RESET_MOCK);

    expect(await findByText('0 USDC')).toBeInTheDocument();
  });

  it('renders "Revoke all" for an approvalForAll reset', async () => {
    const { findByText } = render(APPROVAL_FOR_ALL_RESET_MOCK);

    expect(
      await findByText(messages.approvalResetAll.message),
    ).toBeInTheDocument();
  });

  it('renders the token ID instead of an amount for an ERC-721 reset', async () => {
    const { findByText, queryByText } = render(ERC721_RESET_MOCK);

    expect(await findByText(messages.tokenId.message)).toBeInTheDocument();
    expect(await findByText('31')).toBeInTheDocument();
    expect(queryByText(messages.amount.message)).not.toBeInTheDocument();
  });

  it('renders a bare zero when the symbol is unavailable', async () => {
    getTokenStandardAndDetailsByChainMock.mockResolvedValue({
      symbol: undefined,
    } as never);

    const { findByText } = render(ERC20_RESET_MOCK);

    expect(await findByText('0')).toBeInTheDocument();
  });

  it('renders no edit or remove controls', async () => {
    const { findByText, queryByTestId } = render(ERC20_RESET_MOCK);

    await findByText('0 USDC');

    expect(queryByTestId('balance-change-edit')).toBeNull();
    expect(queryByTestId('approval-reset-remove')).toBeNull();
  });
});
