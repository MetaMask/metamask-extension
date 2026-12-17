import {
  MultichainNetworkController,
  MultichainNetworkControllerMessenger,
} from '@metamask/multichain-network-controller';
import { buildControllerInitRequestMock } from '../test/utils';
import { MessengerClientInitRequest } from '../types';
import { getMultichainNetworkControllerMessenger } from '../messengers/multichain';
import { getRootMessenger } from '../../lib/messenger';
import { MultichainNetworkControllerInit } from './multichain-network-controller-init';

jest.mock('@metamask/multichain-network-controller');

type InitRequestMock = jest.Mocked<
  MessengerClientInitRequest<MultichainNetworkControllerMessenger>
> & {
  fetchFunction: typeof window.fetch;
};

const buildInitRequestMock = (): InitRequestMock => {
  const baseControllerMessenger = getRootMessenger();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getMultichainNetworkControllerMessenger(
      baseControllerMessenger,
    ),
    initMessenger: undefined,
    fetchFunction: window.fetch.bind(window),
  };
};

describe('MultichainNetworkControllerInit', () => {
  const multichainNetworkControllerClassMock = jest.mocked(
    MultichainNetworkController,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    window.fetch = jest.fn();
  });

  it('returns controller instance', () => {
    const requestMock = buildInitRequestMock();
    expect(
      MultichainNetworkControllerInit(requestMock).messengerClient,
    ).toBeInstanceOf(MultichainNetworkController);
  });

  it('initializes with correct messenger and state', () => {
    const requestMock = buildInitRequestMock();
    MultichainNetworkControllerInit(requestMock);

    expect(multichainNetworkControllerClassMock).toHaveBeenCalledWith({
      messenger: requestMock.controllerMessenger,
      state: requestMock.persistedState.MultichainNetworkController,
      networkService: expect.any(Object),
    });
  });

  it('adds the XRP Ledger network configuration to the controller state', () => {
    const requestMock = buildInitRequestMock();
    MultichainNetworkControllerInit(requestMock);

    const controllerInstance = multichainNetworkControllerClassMock.mock
      .instances[0] as unknown as { update: jest.Mock };
    const updateMock = controllerInstance.update;
    expect(updateMock).toHaveBeenCalledTimes(1);

    const state = { multichainNetworkConfigurationsByChainId: {} };
    updateMock.mock.calls[0][0](state);
    expect(
      state.multichainNetworkConfigurationsByChainId['xrpl:0' as never],
    ).toStrictEqual({
      chainId: 'xrpl:0',
      name: 'XRP Ledger',
      nativeCurrency: 'xrpl:0/slip44:144',
      isEvm: false,
    });
  });
});
