import React from 'react';
import { cleanup } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import type { Hex } from '@metamask/utils';

import { genUnapprovedContractInteractionConfirmation } from '../../../../../../../../test/data/confirmations/contract-interaction';
import { getMockConfirmStateForTransaction } from '../../../../../../../../test/data/confirmations/helper';
import { createSeededRandom } from '../../../../../../../../test/helpers/seeded-random';
import { renderWithConfirmContextProvider } from '../../../../../../../../test/lib/confirmations/render-helpers';
import { submitRequestToBackground } from '../../../../../../../store/background-connection';
import { AdvancedDetails } from './advanced-details';

jest.mock('../../../../../../../store/background-connection', () => ({
  ...jest.requireActual('../../../../../../../store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

const random = createSeededRandom(2388);

type NonceRequest = {
  from: Hex;
  networkClientId: string;
  requestedArguments: unknown[];
};

// Renders the advanced details for each generated transaction and records the
// arguments of its nonce request beside the transaction's own values.
async function requestNonces(): Promise<NonceRequest[]> {
  const submitRequest = jest.mocked(submitRequestToBackground);
  const requests: NonceRequest[] = [];

  for (let i = 0; i < 8; i++) {
    const from: Hex = `0x${random.hex(40)}`;
    // Different from the network client selected in the state.
    const networkClientId = `network-client-${random.hex(6)}`;
    const transaction = {
      ...genUnapprovedContractInteractionConfirmation({ address: from }),
      networkClientId,
    };
    submitRequest.mockReset();
    submitRequest.mockResolvedValue('5');

    const store = configureMockStore([thunk])(
      getMockConfirmStateForTransaction(transaction),
    );
    renderWithConfirmContextProvider(
      <AdvancedDetails overrideVisibility />,
      store,
      undefined,
      transaction.id,
    );

    const nonceRequest = submitRequest.mock.calls.find(
      ([method]) => method === 'LegacyBackgroundApiService:getNextNonce',
    );
    requests.push({
      from,
      networkClientId,
      requestedArguments: nonceRequest?.[1] ?? [],
    });
    cleanup();
  }

  return requests;
}

describe('AdvancedDetails nonce request', () => {
  it("requests the next nonce for the transaction's own sender", async () => {
    for (const { from, requestedArguments } of await requestNonces()) {
      expect(requestedArguments[0]).toBe(from);
    }
  });

  it("requests the next nonce on the transaction's own network client", async () => {
    for (const {
      networkClientId,
      requestedArguments,
    } of await requestNonces()) {
      expect(requestedArguments[1]).toBe(networkClientId);
    }
  });
});
