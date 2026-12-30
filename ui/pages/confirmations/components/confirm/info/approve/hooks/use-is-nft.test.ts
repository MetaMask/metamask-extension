import { TransactionMeta } from '@metamask/transaction-controller';
import { waitFor } from '@testing-library/react';
import { TokenStandard } from '../../../../../../../../shared/constants/transaction';
import {
  CONTRACT_INTERACTION_SENDER_ADDRESS,
  genUnapprovedContractInteractionConfirmation,
} from '../../../../../../../../test/data/confirmations/contract-interaction';
import {
  genUnapprovedPermit2ApproveConfirmation,
  PERMIT2_TOKEN_ADDRESS,
} from '../../../../../../../../test/data/confirmations/token-approve';
import mockState from '../../../../../../../../test/data/mock-state.json';
import { renderHookWithProvider } from '../../../../../../../../test/lib/render-helpers-navigate';
import {
  getTokenStandardAndDetailsByChain,
  TokenStandAndDetails,
} from '../../../../../../../store/actions';
import { useIsNFT } from './use-is-nft';

jest.mock('../../../../../../../store/actions', () => ({
  ...jest.requireActual('../../../../../../../store/actions'),
  getTokenStandardAndDetailsByChain: jest.fn(),
}));

describe('useIsNFT', () => {
  const mockGetTokenStandardAndDetailsByChain = jest.mocked(
    getTokenStandardAndDetailsByChain,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetTokenStandardAndDetailsByChain.mockImplementation(() =>
      Promise.resolve({
        standard: TokenStandard.ERC721,
      }),
    );
  });

  it('identifies NFT in token with 0 decimals', async () => {
    const transactionMeta = genUnapprovedContractInteractionConfirmation({
      address: CONTRACT_INTERACTION_SENDER_ADDRESS,
    }) as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    await waitFor(() => {
      expect(result.current.pending).toBe(false);
    });
    await waitFor(() => {
      expect(result.current.isNFT).toMatchInlineSnapshot(`true`);
      expect(mockGetTokenStandardAndDetailsByChain).toHaveBeenCalledWith(
        transactionMeta.txParams.to,
        transactionMeta.txParams.from,
        undefined,
        transactionMeta.chainId,
      );
    });
  });

  it('identifies fungible in token with greater than 0 decimals', async () => {
    mockGetTokenStandardAndDetailsByChain.mockImplementation(() =>
      Promise.resolve({
        standard: TokenStandard.ERC20,
      }),
    );

    const transactionMeta = genUnapprovedContractInteractionConfirmation({
      address: CONTRACT_INTERACTION_SENDER_ADDRESS,
    }) as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    await waitFor(() => {
      expect(result.current.isNFT).toBe(false);
    });
    expect(result.current.isNFT).toMatchInlineSnapshot(`false`);
  });

  it('looks up the token from the calldata for Permit2 approvals', async () => {
    mockGetTokenStandardAndDetailsByChain.mockImplementation(() =>
      Promise.resolve({
        standard: TokenStandard.ERC20,
      }),
    );

    const transactionMeta =
      genUnapprovedPermit2ApproveConfirmation() as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    await waitFor(() => {
      expect(result.current.isNFT).toBe(false);
    });
    expect(mockGetTokenStandardAndDetailsByChain).toHaveBeenCalledWith(
      PERMIT2_TOKEN_ADDRESS,
      transactionMeta.txParams.from,
      undefined,
      transactionMeta.chainId,
    );
  });

  it('does not identify NFT while the lookup is pending', () => {
    mockGetTokenStandardAndDetailsByChain.mockImplementation(
      () => new Promise(() => undefined),
    );

    const transactionMeta = genUnapprovedContractInteractionConfirmation({
      address: CONTRACT_INTERACTION_SENDER_ADDRESS,
    }) as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    expect(result.current.pending).toBe(true);
    expect(result.current.isNFT).toBe(false);
  });

  it('does not identify NFT when the lookup fails', async () => {
    mockGetTokenStandardAndDetailsByChain.mockImplementation(() =>
      Promise.reject(new Error('lookup failed')),
    );

    const transactionMeta = genUnapprovedContractInteractionConfirmation({
      address: CONTRACT_INTERACTION_SENDER_ADDRESS,
    }) as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    await waitFor(() => {
      expect(result.current.pending).toBe(false);
    });
    expect(result.current.isNFT).toBe(false);
  });

  it('does not identify NFT when the lookup has no token standard', async () => {
    mockGetTokenStandardAndDetailsByChain.mockImplementation(() =>
      Promise.resolve({ decimals: '18' } as TokenStandAndDetails),
    );

    const transactionMeta = genUnapprovedContractInteractionConfirmation({
      address: CONTRACT_INTERACTION_SENDER_ADDRESS,
    }) as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    await waitFor(() => {
      expect(result.current.pending).toBe(false);
    });
    expect(result.current.isNFT).toBe(false);
  });

  it('identifies ERC1155 as NFT', async () => {
    mockGetTokenStandardAndDetailsByChain.mockImplementation(() =>
      Promise.resolve({
        standard: TokenStandard.ERC1155,
      }),
    );

    const transactionMeta = genUnapprovedContractInteractionConfirmation({
      address: CONTRACT_INTERACTION_SENDER_ADDRESS,
    }) as TransactionMeta;

    const { result } = renderHookWithProvider(
      () => useIsNFT(transactionMeta),
      mockState,
    );

    await waitFor(() => {
      expect(result.current.isNFT).toBe(true);
    });
  });
});
