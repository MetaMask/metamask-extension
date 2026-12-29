import { cleanup } from '@testing-library/react';
import fc from 'fast-check';
import { createElement } from 'react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { getSelectedNetworkClientId } from '../../shared/lib/selectors/networks';
import { getSelectedInternalAccount } from '../../shared/lib/selectors/accounts';
import { AdvancedDetails } from '../../ui/pages/confirmations/components/confirm/info/shared/advanced-details/advanced-details';
import { submitRequestToBackground } from '../../ui/store/background-connection';
import { genUnapprovedContractInteractionConfirmation } from '../data/confirmations/contract-interaction';
import {
  getMockConfirmStateForTransaction,
  MOCK_CONFIRMATIONS_ACCOUNT_ID,
} from '../data/confirmations/helper';
import mockState from '../data/mock-state.json';
import { renderWithConfirmContextProvider } from '../lib/confirmations/render-helpers';

jest.mock('../../ui/store/background-connection', () => ({
  ...jest.requireActual('../../ui/store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

/** Each run renders a confirmation, so there are fewer than for a function. */
const NUM_RUNS = 100;

type Network = { chainId: `0x${string}`; networkClientId: string };

const NETWORKS: Network[] = Object.values(
  mockState.metamask.networkConfigurationsByChainId,
).flatMap(({ chainId, rpcEndpoints }) =>
  rpcEndpoints.map(({ networkClientId }) => ({
    chainId: chainId as Network['chainId'],
    networkClientId,
  })),
);

const address = fc
  .stringMatching(/^[\da-f]{40}$/u)
  .map((hex): `0x${string}` => `0x${hex}`);

/**
 * A transaction's sender and network, with a selected account and a selected
 * network that are both different from them.
 */
const confirmationArbitrary = fc.record({
  accounts: fc.uniqueArray(address, { minLength: 2, maxLength: 2 }),
  networks: fc.uniqueArray(fc.constantFrom(...NETWORKS), {
    minLength: 2,
    maxLength: 2,
    selector: ({ networkClientId }) => networkClientId,
  }),
});

const buildState = (
  transaction: ReturnType<typeof genUnapprovedContractInteractionConfirmation>,
  selectedAddress: string,
  selectedNetworkClientId: string,
) => {
  const { internalAccounts } = mockState.metamask;

  return getMockConfirmStateForTransaction(transaction, {
    appState: {},
    metamask: {
      selectedNetworkClientId,
      internalAccounts: {
        ...internalAccounts,
        accounts: {
          ...internalAccounts.accounts,
          [MOCK_CONFIRMATIONS_ACCOUNT_ID]: {
            ...internalAccounts.accounts[MOCK_CONFIRMATIONS_ACCOUNT_ID],
            address: selectedAddress,
          },
        },
      },
    },
  });
};

describe('the nonce request of a confirmation', () => {
  it("carries the transaction's own sender and network client, not the selected ones", () => {
    const submitRequest = jest.mocked(submitRequestToBackground);

    fc.assert(
      fc.property(confirmationArbitrary, ({ accounts, networks }) => {
        const [from, selectedAddress] = accounts;
        const [network, selectedNetwork] = networks;
        const transaction = {
          ...genUnapprovedContractInteractionConfirmation({
            address: from,
            chainId: network.chainId,
          }),
          networkClientId: network.networkClientId,
        };
        const state = buildState(
          transaction,
          selectedAddress,
          selectedNetwork.networkClientId,
        );
        const rootState = state as unknown as Parameters<
          typeof getSelectedInternalAccount
        >[0] &
          Parameters<typeof getSelectedNetworkClientId>[0];
        expect(getSelectedInternalAccount(rootState)?.address).toBe(
          selectedAddress,
        );
        expect(getSelectedNetworkClientId(rootState)).toBe(
          selectedNetwork.networkClientId,
        );
        submitRequest.mockReset();
        submitRequest.mockResolvedValue('5');

        renderWithConfirmContextProvider(
          createElement(AdvancedDetails, { overrideVisibility: true }),
          configureMockStore([thunk])(state),
          undefined,
          transaction.id,
        );
        cleanup();

        const requests = submitRequest.mock.calls
          .filter(
            ([method]) => method === 'LegacyBackgroundApiService:getNextNonce',
          )
          .map(([, args]) => args);
        expect(requests).toStrictEqual([[from, network.networkClientId]]);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
