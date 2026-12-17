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
import { useTransactionPayAvailableTokens } from '../../../../hooks/pay/useTransactionPayAvailableTokens';
import type { Asset } from '../../../../types/send';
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

jest.mock('../../../../hooks/pay/useTransactionPayAvailableTokens', () => ({
  useTransactionPayAvailableTokens: jest.fn(),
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
const useTransactionPayAvailableTokensMock = jest.mocked(
  useTransactionPayAvailableTokens,
);

const FUNDED_MAINNET_ETH = {
  address: '0x0000000000000000000000000000000000000000',
  chainId: CHAIN_IDS.MAINNET,
  disabled: false,
} as unknown as Asset;

const FUNDED_USDC2 = {
  address: ARBITRUM_SEPOLIA_USDC2.address.toLowerCase(),
  chainId: CHAIN_IDS.ARBITRUM_SEPOLIA,
  disabled: false,
} as unknown as Asset;

function getLastCustomAmountInfoProps() {
  return customAmountInfoMock.mock.calls.at(-1)?.[0];
}

function render(
  chainId: Hex = CHAIN_IDS.ARBITRUM,
  { isUsdc2Tracked = false }: { isUsdc2Tracked?: boolean } = {},
) {
  const transaction = {
    ...genUnapprovedContractInteractionConfirmation({ chainId }),
    type: TransactionType.perpsDeposit,
  } as TransactionMeta;
  const state = getMockConfirmStateForTransaction(transaction);

  if (isUsdc2Tracked) {
    // `getAllTokens` derives tracked tokens from AssetsController state.
    const usdc2AssetId = `eip155:421614/erc20:${ARBITRUM_SEPOLIA_USDC2.address}`;
    const metamask = state.metamask as Record<string, unknown> & {
      internalAccounts: { selectedAccount: string };
    };
    metamask.customAssets = {
      [metamask.internalAccounts.selectedAccount]: [usdc2AssetId],
    };
    metamask.assetsInfo = {
      ...(metamask.assetsInfo as Record<string, unknown>),
      [usdc2AssetId]: { type: 'erc20', symbol: 'USDC2', decimals: 6 },
    };
  }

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
    useTransactionPayAvailableTokensMock.mockReturnValue([]);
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

    it('keeps the Money Account defaults', () => {
      render(CHAIN_IDS.ARBITRUM);

      expect(useDefaultPaySelectedSectionMock).toHaveBeenCalledWith({
        disable: false,
      });
      expect(getLastCustomAmountInfoProps()?.disableMoneyAccountDefault).toBe(
        false,
      );
    });

    it('keeps automatic pay token selection enabled without USDC2', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        FUNDED_MAINNET_ETH,
      ]);

      render(CHAIN_IDS.ARBITRUM);

      expect(getLastCustomAmountInfoProps()?.disableAutomaticToken).toBe(false);
    });
  });

  describe('when the deposit is on Hyperliquid testnet (Arbitrum Sepolia)', () => {
    it('does not add USDC2 again once it is tracked for the account', () => {
      render(CHAIN_IDS.ARBITRUM_SEPOLIA, { isUsdc2Tracked: true });

      expect(useAddTokenMock).toHaveBeenCalledWith({});
      expect(useAddTokenMock).not.toHaveBeenCalledWith(
        expect.objectContaining({
          tokenAddress: ARBITRUM_SEPOLIA_USDC2.address,
        }),
      );
    });

    it('bypasses both Money Account defaults, which cannot fund a testnet deposit', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([FUNDED_USDC2]);

      render(CHAIN_IDS.ARBITRUM_SEPOLIA);

      expect(useDefaultPaySelectedSectionMock).toHaveBeenCalledWith({
        disable: true,
      });
      expect(getLastCustomAmountInfoProps()).toStrictEqual(
        expect.objectContaining({
          disableAutomaticToken: false,
          disableMoneyAccountDefault: true,
        }),
      );
    });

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

    it('holds automatic pay token selection while only another funded token is listed', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        FUNDED_MAINNET_ETH,
      ]);

      render(CHAIN_IDS.ARBITRUM_SEPOLIA);

      expect(getLastCustomAmountInfoProps()?.disableAutomaticToken).toBe(true);
    });

    it('holds automatic pay token selection while USDC2 is listed but blocked by Pay', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        FUNDED_MAINNET_ETH,
        { ...FUNDED_USDC2, disabled: true } as Asset,
      ]);

      render(CHAIN_IDS.ARBITRUM_SEPOLIA);

      expect(getLastCustomAmountInfoProps()?.disableAutomaticToken).toBe(true);
    });

    it('enables automatic pay token selection once funded USDC2 is listed', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        FUNDED_MAINNET_ETH,
        FUNDED_USDC2,
      ]);

      render(CHAIN_IDS.ARBITRUM_SEPOLIA);

      expect(getLastCustomAmountInfoProps()?.disableAutomaticToken).toBe(false);
    });
  });
});
