import React from 'react';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import configureStore from '../../../../../../store/store';
import { getMockConfirmStateForTransaction } from '../../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../../test/data/confirmations/contract-interaction';
import { renderWithConfirmContextProvider } from '../../../../../../../test/lib/confirmations/render-helpers';
import { CHAIN_IDS } from '../../../../../../../shared/constants/network';
import { useAddToken } from '../../../../hooks/tokens/useAddToken';
import { useDefaultPaySelectedSection } from '../../../../hooks/pay/useDefaultPaySelectedSection';
import { CustomAmountInfo } from '../../../info/custom-amount-info';
import { PerpsToRow } from '../../../rows/perps-to-row';
import { ARBITRUM_USDC, PERPS_CURRENCY } from '../../../../constants/perps';
import { PerpsDepositInfo } from './perps-deposit-info';

jest.mock('../../../../hooks/tokens/useAddToken', () => ({
  useAddToken: jest.fn(),
}));

jest.mock('../../../../hooks/pay/useDefaultPaySelectedSection', () => ({
  useDefaultPaySelectedSection: jest.fn(),
}));

jest.mock('../../../info/custom-amount-info', () => ({
  CustomAmountInfo: jest.fn(() => (
    <div data-testid="custom-amount-info-mock" />
  )),
}));

const useAddTokenMock = jest.mocked(useAddToken);
const customAmountInfoMock = jest.mocked(CustomAmountInfo);
const useDefaultPaySelectedSectionMock = jest.mocked(
  useDefaultPaySelectedSection,
);

function getLastCustomAmountInfoProps() {
  return customAmountInfoMock.mock.calls.at(-1)?.[0];
}

function render(chainId: Hex = CHAIN_IDS.ARBITRUM) {
  const transaction = {
    ...genUnapprovedContractInteractionConfirmation({ chainId }),
    type: TransactionType.perpsDeposit,
  } as TransactionMeta;
  const state = getMockConfirmStateForTransaction(transaction);

  return renderWithConfirmContextProvider(
    <PerpsDepositInfo />,
    configureStore(state),
  );
}

describe('PerpsDepositInfo', () => {
  beforeEach(() => {
    useAddTokenMock.mockReset();
    customAmountInfoMock.mockClear();
    useDefaultPaySelectedSectionMock.mockClear();
  });

  it('applies the default pay selected section on mainnet', () => {
    render(CHAIN_IDS.ARBITRUM);

    expect(useDefaultPaySelectedSectionMock).toHaveBeenCalledWith({
      disable: false,
    });
  });

  it('registers Arbitrum USDC via useAddToken', () => {
    render();

    expect(useAddTokenMock).toHaveBeenCalledWith({
      chainId: ARBITRUM_USDC.chainId,
      decimals: ARBITRUM_USDC.decimals,
      symbol: ARBITRUM_USDC.symbol,
      tokenAddress: ARBITRUM_USDC.address,
    });
  });

  it('renders CustomAmountInfo with Pay enabled on Arbitrum mainnet', () => {
    render(CHAIN_IDS.ARBITRUM);

    expect(getLastCustomAmountInfoProps()).toStrictEqual(
      expect.objectContaining({
        autoFocusAmount: true,
        currency: PERPS_CURRENCY,
        disablePay: false,
        hidePayTokenAmount: true,
        resultRows: expect.objectContaining({ type: PerpsToRow }),
      }),
    );
  });

  it('disables Pay and Money Account default on Hyperliquid testnet (Arbitrum Sepolia)', () => {
    render(CHAIN_IDS.ARBITRUM_SEPOLIA);

    expect(useDefaultPaySelectedSectionMock).toHaveBeenCalledWith({
      disable: true,
    });
    expect(getLastCustomAmountInfoProps()).toStrictEqual(
      expect.objectContaining({
        autoFocusAmount: true,
        currency: PERPS_CURRENCY,
        disablePay: true,
        hidePayTokenAmount: true,
        resultRows: expect.objectContaining({ type: PerpsToRow }),
      }),
    );
  });
});
