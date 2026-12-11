import { waitFor } from '@testing-library/react';
import { renderHookWithProvider } from '../../../../test/lib/render-helpers-navigate';
import mockState from '../../../../test/data/mock-state.json';
import { getAssetDetails } from '../../../helpers/utils/token-util';
import { useAssetDetails } from './useAssetDetails';

jest.mock('../../../helpers/utils/token-util', () => ({
  ...jest.requireActual('../../../helpers/utils/token-util'),
  getAssetDetails: jest.fn(),
}));

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
  showLoadingIndication: jest.fn().mockReturnValue({ type: 'noop' }),
  hideLoadingIndication: jest.fn().mockReturnValue({ type: 'noop' }),
}));

const TOKEN_ADDRESS = '0x581c3C1A2A4EBDE2A0Df29B5cf4c116E42945947';
const USER_ADDRESS = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';
const ACCOUNT_ID = 'cf8dace4-9439-4bd4-b3a8-88c821c8fcb3';
const CHAIN_ID = '0x539';
const ASSET_ID = `eip155:1337/erc20:${TOKEN_ADDRESS}`;
const TRANSACTION_DATA = '0xa9059cbb';

function buildState(tokenInState: boolean) {
  return {
    ...mockState,
    metamask: {
      ...mockState.metamask,
      assetsInfo: tokenInState
        ? { [ASSET_ID]: { type: 'erc20', symbol: 'TST', decimals: 4 } }
        : {},
      assetsBalance: tokenInState
        ? { [ACCOUNT_ID]: { [ASSET_ID]: { amount: '10' } } }
        : {},
    },
  };
}

function renderUseAssetDetails(tokenInState: boolean) {
  return renderHookWithProvider(
    () =>
      useAssetDetails(TOKEN_ADDRESS, USER_ADDRESS, TRANSACTION_DATA, CHAIN_ID),
    buildState(tokenInState),
  );
}

describe('useAssetDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAssetDetails).mockResolvedValue({ decimals: '4' } as never);
  });

  it('passes the known token details when the token is in state', async () => {
    renderUseAssetDetails(true);

    await waitFor(() => expect(getAssetDetails).toHaveBeenCalledTimes(1));
    expect(getAssetDetails).toHaveBeenCalledWith(
      TOKEN_ADDRESS,
      USER_ADDRESS,
      TRANSACTION_DATA,
      expect.anything(),
      CHAIN_ID,
      { decimals: '4', symbol: 'TST', balance: '100000' },
    );
  });

  it('passes no known token details when the token is not in state', async () => {
    renderUseAssetDetails(false);

    await waitFor(() => expect(getAssetDetails).toHaveBeenCalledTimes(1));
    expect(getAssetDetails).toHaveBeenCalledWith(
      TOKEN_ADDRESS,
      USER_ADDRESS,
      TRANSACTION_DATA,
      expect.anything(),
      CHAIN_ID,
      undefined,
    );
  });
});
