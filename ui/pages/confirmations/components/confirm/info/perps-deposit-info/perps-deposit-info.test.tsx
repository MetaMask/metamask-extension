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
import {
  ARBITRUM_SEPOLIA_USDC2,
  ARBITRUM_USDC,
  PERPS_CURRENCY,
} from '../../../../constants/perps';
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

function render(chainId: Hex = CHAIN_IDS.ARBITRUM) {
  const transaction = {
    ...genUnapprovedContractInteractionConfirmation({ chainId }),
    type: TransactionType.perpsDeposit,
  } as TransactionMeta;

  return renderWithConfirmContextProvider(
    <PerpsDepositInfo />,
    configureStore(getMockConfirmStateForTransaction(transaction)),
  );
}

describe('PerpsDepositInfo', () => {
  beforeEach(() => {
    useAddTokenMock.mockReset();
    customAmountInfoMock.mockClear();
    useDefaultPaySelectedSectionMock.mockClear();
  });

  it('applies the default pay selected section', () => {
    render();

    expect(useDefaultPaySelectedSectionMock).toHaveBeenCalled();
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

  it('renders CustomAmountInfo with the Perps currency, hidePayTokenAmount, and resultRows', () => {
    render();

    expect(customAmountInfoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: PERPS_CURRENCY,
        hidePayTokenAmount: true,
        resultRows: expect.objectContaining({ type: PerpsToRow }),
      }),
      expect.anything(),
    );
  });

  describe('when the deposit is on Arbitrum mainnet', () => {
    it('does not register Arbitrum Sepolia USDC2', () => {
      render(CHAIN_IDS.ARBITRUM);

      expect(useAddTokenMock).not.toHaveBeenCalledWith(
        expect.objectContaining({
          tokenAddress: ARBITRUM_SEPOLIA_USDC2.address,
        }),
      );
    });

    it('does not prefer a pay token', () => {
      render(CHAIN_IDS.ARBITRUM);

      expect(customAmountInfoMock).toHaveBeenCalledWith(
        expect.objectContaining({ preferredToken: undefined }),
        expect.anything(),
      );
    });
  });

  describe('when the deposit is on Hyperliquid testnet (Arbitrum Sepolia)', () => {
    it('registers Arbitrum Sepolia USDC2 via useAddToken', () => {
      render(CHAIN_IDS.ARBITRUM_SEPOLIA);

      expect(useAddTokenMock).toHaveBeenCalledWith({
        chainId: CHAIN_IDS.ARBITRUM_SEPOLIA,
        decimals: 6,
        symbol: 'USDC2',
        tokenAddress: ARBITRUM_SEPOLIA_USDC2.address,
      });
    });

    it('prefers USDC2 as the pay token', () => {
      render(CHAIN_IDS.ARBITRUM_SEPOLIA);

      expect(customAmountInfoMock).toHaveBeenCalledWith(
        expect.objectContaining({
          preferredToken: {
            address: ARBITRUM_SEPOLIA_USDC2.address,
            chainId: CHAIN_IDS.ARBITRUM_SEPOLIA,
          },
        }),
        expect.anything(),
      );
    });
  });
});
