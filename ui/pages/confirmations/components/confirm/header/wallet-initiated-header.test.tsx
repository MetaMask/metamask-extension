import { it } from '@jest/globals';
import React from 'react';
import { fireEvent } from '@testing-library/react';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  getMockConfirmStateForTransaction,
  getMockTokenTransferConfirmState,
} from '../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../test/data/confirmations/contract-interaction';
import { renderWithConfirmContextProvider } from '../../../../../../test/lib/confirmations/render-helpers';
import configureStore from '../../../../../store/store';
import * as ConfirmActions from '../../../hooks/useConfirmActions';
import { tEn } from '../../../../../../test/lib/i18n-helpers';
import * as environment from '../../../../../../shared/lib/environment';
import {
  SHIELD_PLAN_ROUTE,
  TRANSACTION_SHIELD_ROUTE,
} from '../../../../../helpers/constants/routes';
import { WalletInitiatedHeader } from './wallet-initiated-header';

const mockNavigate = jest.fn();
const mockHandleShieldSubscriptionApprovalTransactionRejected = jest.fn();

jest.mock('../../../hooks/transactions/useShieldConfirm', () => ({
  useShieldConfirm: () => ({
    handleShieldSubscriptionApprovalTransactionRejected:
      mockHandleShieldSubscriptionApprovalTransactionRejected,
  }),
}));

jest.mock('../../../hooks/useHasInsufficientBalance', () => ({
  useHasInsufficientBalance: jest.fn(() => ({
    hasInsufficientBalance: false,
    isNativeBalanceKnown: true,
  })),
}));

/** Build a confirm state for a perpsDeposit transaction. */
const getPerpsDepositState = () => {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return getMockConfirmStateForTransaction({
    ...base,
    type: TransactionType.perpsDeposit,
    origin: 'metamask',
  } as TransactionMeta);
};

/** Build a confirm state for a moneyAccountDeposit transaction. */
const getMoneyAccountDepositState = () => {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return getMockConfirmStateForTransaction({
    ...base,
    type: TransactionType.moneyAccountDeposit,
    origin: 'metamask',
  } as TransactionMeta);
};

/** Build a confirm state for a moneyAccountWithdraw transaction. */
const getMoneyAccountWithdrawState = () => {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return getMockConfirmStateForTransaction({
    ...base,
    type: TransactionType.moneyAccountWithdraw,
    origin: 'metamask',
  } as TransactionMeta);
};

/** Build a confirm state for a perpsWithdraw transaction. */
const getPerpsWithdrawState = () => {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return getMockConfirmStateForTransaction({
    ...base,
    type: TransactionType.perpsWithdraw,
    origin: 'metamask',
  } as TransactionMeta);
};

/** Build a confirm state for a Shield subscription approval transaction. */
const getShieldSubscriptionApprovalState = () => {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return getMockConfirmStateForTransaction({
    ...base,
    type: TransactionType.shieldSubscriptionApprove,
    origin: 'metamask',
  } as TransactionMeta);
};

const render = (state = getMockTokenTransferConfirmState({})) => {
  const store = configureStore(state);
  return renderWithConfirmContextProvider(<WalletInitiatedHeader />, store);
};

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

describe('<WalletInitiatedHeader />', () => {
  it('should match snapshot', () => {
    const { container } = render();

    expect(container).toMatchSnapshot();
  });

  it('call onCancel from useConfirmActions when back button is pressed', () => {
    const mockOnCancel = jest.fn();
    jest.spyOn(ConfirmActions, 'useConfirmActions').mockImplementation(() => ({
      onCancel: mockOnCancel,
      resetTransactionState: jest.fn(),
    }));
    const { getByTestId } = render(
      getMockTokenTransferConfirmState({ isWalletInitiatedConfirmation: true }),
    );
    fireEvent.click(getByTestId('wallet-initiated-header-back-button'));
    expect(mockOnCancel).toHaveBeenCalled();
  });

  it.each([
    [true, SHIELD_PLAN_ROUTE],
    [false, TRANSACTION_SHIELD_ROUTE],
  ])(
    'tracks Shield rejection when Shield is %s and navigates to %s',
    (isShieldEnabled, expectedRoute) => {
      mockNavigate.mockClear();
      mockHandleShieldSubscriptionApprovalTransactionRejected.mockClear();
      const shieldSpy = jest
        .spyOn(environment, 'getIsMetaMaskShieldFeatureEnabled')
        .mockReturnValue(isShieldEnabled);
      const mockOnCancel = jest.fn();
      jest
        .spyOn(ConfirmActions, 'useConfirmActions')
        .mockImplementation(() => ({
          onCancel: mockOnCancel,
          resetTransactionState: jest.fn(),
        }));

      const { getByTestId } = render(getShieldSubscriptionApprovalState());
      fireEvent.click(getByTestId('wallet-initiated-header-back-button'));

      expect(
        mockHandleShieldSubscriptionApprovalTransactionRejected,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          type: TransactionType.shieldSubscriptionApprove,
        }),
        false,
      );
      expect(mockOnCancel).toHaveBeenCalledWith({
        location: 'confirmation',
      });
      expect(mockNavigate).toHaveBeenCalledWith(expectedRoute);
      shieldSpy.mockRestore();
    },
  );

  it('calls onCancel with navigateBackToPreviousPage for musdClaim', () => {
    const mockOnCancel = jest.fn();
    jest.spyOn(ConfirmActions, 'useConfirmActions').mockImplementation(() => ({
      onCancel: mockOnCancel,
      resetTransactionState: jest.fn(),
    }));

    const base = genUnapprovedContractInteractionConfirmation({
      chainId: '0x1',
    });
    const musdClaimState = getMockConfirmStateForTransaction({
      ...base,
      type: TransactionType.musdClaim,
      origin: 'metamask',
    } as TransactionMeta);

    const { getByTestId } = render(musdClaimState);
    fireEvent.click(getByTestId('wallet-initiated-header-back-button'));

    expect(mockOnCancel).toHaveBeenCalledWith({
      location: 'confirmation',
      navigateBackToPreviousPage: true,
    });
  });

  it('calls onCancel with navigateBackToPreviousPage for perpsDeposit', () => {
    const mockOnCancel = jest.fn();
    jest.spyOn(ConfirmActions, 'useConfirmActions').mockImplementation(() => ({
      onCancel: mockOnCancel,
      resetTransactionState: jest.fn(),
    }));

    const { getByTestId } = render(getPerpsDepositState());
    fireEvent.click(getByTestId('wallet-initiated-header-back-button'));

    expect(mockOnCancel).toHaveBeenCalledWith({
      location: 'confirmation',
      navigateBackToPreviousPage: true,
    });
  });

  it('shows perpsDepositFundsTitle as the header title for perpsDeposit', () => {
    const { getByText } = render(getPerpsDepositState());

    expect(getByText(tEn('perpsDepositFundsTitle'))).toBeInTheDocument();
  });

  it('shows sendToPerps as the header title for perpsDeposit from money account', () => {
    const state = getPerpsDepositState();
    const store = configureStore({
      ...state,
      metamask: {
        ...state.metamask,
        remoteFeatureFlags: {
          ...state.metamask.remoteFeatureFlags,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          confirmations_pay_extended: {
            enableMoneyAccountTransactions: { perpsDeposit: true },
          },
        },
      },
    });
    const { getByText } = renderWithConfirmContextProvider(
      <WalletInitiatedHeader />,
      store,
      '/?payWithOption=money_account',
    );

    expect(getByText(tEn('sendToPerps'))).toBeInTheDocument();
  });

  it('keeps perpsDepositFundsTitle when Money Account pay is not enabled for perps deposit', () => {
    const store = configureStore(getPerpsDepositState());
    const { getByText } = renderWithConfirmContextProvider(
      <WalletInitiatedHeader />,
      store,
      '/?payWithOption=money_account',
    );

    expect(getByText(tEn('perpsDepositFundsTitle'))).toBeInTheDocument();
  });

  it('hides AdvancedDetailsButton visually for perpsDeposit', () => {
    const { getByTestId } = render(getPerpsDepositState());

    const advancedButton = getByTestId('header-advanced-details-button');
    expect(advancedButton.closest('[style*="visibility"]')).toHaveStyle({
      visibility: 'hidden',
    });
  });

  it('shows AdvancedDetailsButton for non-perpsDeposit transactions', () => {
    const { getByTestId } = render();

    expect(getByTestId('header-advanced-details-button')).toBeInTheDocument();
  });

  it('calls onCancel with navigateBackToPreviousPage for perpsWithdraw', () => {
    const mockOnCancel = jest.fn();
    jest.spyOn(ConfirmActions, 'useConfirmActions').mockImplementation(() => ({
      onCancel: mockOnCancel,
      resetTransactionState: jest.fn(),
    }));

    const { getByTestId } = render(getPerpsWithdrawState());
    fireEvent.click(getByTestId('wallet-initiated-header-back-button'));

    expect(mockOnCancel).toHaveBeenCalledWith({
      location: 'confirmation',
      navigateBackToPreviousPage: true,
    });
  });

  it('shows perpsWithdrawFundsTitle as the header title for perpsWithdraw', () => {
    const { getByText } = render(getPerpsWithdrawState());

    expect(getByText(tEn('perpsWithdrawFundsTitle'))).toBeInTheDocument();
  });

  it('shows send as the header title for moneyAccountWithdraw', () => {
    const { getByText } = render(getMoneyAccountWithdrawState());

    expect(getByText(tEn('send'))).toBeInTheDocument();
  });

  it('shows moneyAccountDepositHeader as the header title for moneyAccountDeposit', () => {
    const { getByText } = render(getMoneyAccountDepositState());

    expect(getByText(tEn('moneyAccountDepositHeader'))).toBeInTheDocument();
  });

  it('hides AdvancedDetailsButton visually for perpsWithdraw', () => {
    const { getByTestId } = render(getPerpsWithdrawState());

    const advancedButton = getByTestId('header-advanced-details-button');
    expect(advancedButton.closest('[style*="visibility"]')).toHaveStyle({
      visibility: 'hidden',
    });
  });
});
