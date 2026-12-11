import { SEND_ETH_REQUEST_MOCK } from './mock-request-send-eth';
import {
  MockRequestResponse,
  RECIPIENT_ADDRESS_MOCK,
  SENDER_ADDRESS_NO_0X_MOCK,
} from './types';

type SimulationResult = {
  transactions: { callTrace: Record<string, unknown> }[];
};

// EIP-7708 (Amsterdam) logs every ETH transfer as an ERC-20 style Transfer
// event emitted by this system address.
const EIP_7708_LOG_ADDRESS = '0xfffffffffffffffffffffffffffffffffffffffe';

const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const sendEthResult = SEND_ETH_REQUEST_MOCK.response.result as SimulationResult;
const [sendEthSimulation] = sendEthResult.transactions;

export const SEND_ETH_WITH_EIP_7708_LOG_REQUEST_MOCK: MockRequestResponse = {
  request: SEND_ETH_REQUEST_MOCK.request,
  response: {
    ...SEND_ETH_REQUEST_MOCK.response,
    result: {
      ...sendEthResult,
      transactions: [
        {
          ...sendEthSimulation,
          callTrace: {
            ...sendEthSimulation.callTrace,
            logs: [
              {
                address: EIP_7708_LOG_ADDRESS,
                topics: [
                  TRANSFER_EVENT_TOPIC,
                  `0x000000000000000000000000${SENDER_ADDRESS_NO_0X_MOCK}`,
                  `0x000000000000000000000000${RECIPIENT_ADDRESS_MOCK.slice(2)}`,
                ],
                data: '0x00000000000000000000000000000000000000000000000000038d7ea4c68000',
              },
            ],
          },
        },
      ],
    },
  },
};
