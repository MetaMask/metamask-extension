import type { Hex } from '@metamask/utils';
import {
  PQAccountService,
  PQAccountServiceMessenger,
} from './pq-account-service';

const ADDRESS_MOCK: Hex = '0x1234567890123456789012345678901234567890';
const CHAIN_ID_MOCK: Hex = '0x539';
const DEPLOY_FROM_MOCK: Hex = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
const KEYRING_TYPE_MOCK = 'ML-DSA-65 Keyring';
const NETWORK_CLIENT_ID_MOCK = 'network-client-id';
const PUBLIC_KEY_MOCK: Hex = '0x01';
const TRANSACTION_ID_MOCK = 'transaction-id';

type Handlers = Record<string, jest.Mock>;

function createService(overrides: Handlers = {}) {
  const handlers: Handlers = {
    'AccountsController:getAccountByAddress': jest
      .fn()
      .mockReturnValue({ id: 'account-id' }),
    'AccountsController:setSelectedAccount': jest.fn(),
    'KeyringController:addNewKeyring': jest.fn(),
    'KeyringController:getKeyringsByType': jest.fn().mockReturnValue([]),
    'KeyringController:getSigningPublicKey': jest
      .fn()
      .mockResolvedValue(PUBLIC_KEY_MOCK),
    'KeyringController:withKeyring': jest
      .fn()
      .mockResolvedValue([ADDRESS_MOCK]),
    'LegacyBackgroundApiService:addTransaction': jest
      .fn()
      .mockResolvedValue({ id: TRANSACTION_ID_MOCK }),
    'NetworkController:getNetworkClientById': jest
      .fn()
      .mockReturnValue({ configuration: { chainId: CHAIN_ID_MOCK } }),
    'NetworkController:getState': jest
      .fn()
      .mockReturnValue({ selectedNetworkClientId: NETWORK_CLIENT_ID_MOCK }),
    'TransactionController:getPQAccountDeployParams': jest
      .fn()
      .mockReturnValue({ data: '0x12', to: DEPLOY_FROM_MOCK }),
    'TransactionController:getPQKeyringTypes': jest
      .fn()
      .mockResolvedValue([KEYRING_TYPE_MOCK]),
    'TransactionController:getState': jest.fn().mockReturnValue({
      transactions: [{ chainId: CHAIN_ID_MOCK, id: TRANSACTION_ID_MOCK }],
    }),
    'TransactionController:setPQRegistration': jest.fn(),
    ...overrides,
  };

  const messenger = {
    call: jest.fn((action: string, ...args: unknown[]) =>
      handlers[action](...args),
    ),
    registerMethodActionHandlers: jest.fn(),
  } as unknown as PQAccountServiceMessenger;

  return { handlers, service: new PQAccountService({ messenger }) };
}

describe('PQAccountService', () => {
  describe('addPQAccount', () => {
    it('creates the keyring if missing and adds an account', async () => {
      const { handlers, service } = createService();

      const result = await service.addPQAccount();

      expect(result).toStrictEqual({
        address: ADDRESS_MOCK,
        deployTransactionId: undefined,
      });
      expect(handlers['KeyringController:addNewKeyring']).toHaveBeenCalledWith(
        KEYRING_TYPE_MOCK,
      );
      expect(
        handlers['AccountsController:setSelectedAccount'],
      ).toHaveBeenCalledWith('account-id');
    });

    it('reuses an existing keyring', async () => {
      const { handlers, service } = createService({
        'KeyringController:getKeyringsByType': jest.fn().mockReturnValue([{}]),
      });

      await service.addPQAccount();

      expect(
        handlers['KeyringController:addNewKeyring'],
      ).not.toHaveBeenCalled();
    });

    it('adds a deploy transaction from the funder', async () => {
      const { handlers, service } = createService();

      const result = await service.addPQAccount(
        KEYRING_TYPE_MOCK,
        DEPLOY_FROM_MOCK,
      );

      expect(result.deployTransactionId).toBe(TRANSACTION_ID_MOCK);
      expect(
        handlers['LegacyBackgroundApiService:addTransaction'],
      ).toHaveBeenCalledWith(
        {
          data: '0x12',
          from: DEPLOY_FROM_MOCK,
          to: DEPLOY_FROM_MOCK,
          value: '0x0',
        },
        { networkClientId: NETWORK_CLIENT_ID_MOCK },
      );
    });

    it('throws if the algorithm is not supported on the network', async () => {
      const { service } = createService();

      await expect(service.addPQAccount('Other Keyring')).rejects.toThrow(
        'PQ algorithm not supported on this network',
      );
    });
  });

  describe('setPQ7702KeyRegistration', () => {
    it('registers the key of the supported keyring type', async () => {
      const { handlers, service } = createService();

      await service.setPQ7702KeyRegistration(TRANSACTION_ID_MOCK, true, true);

      expect(
        handlers['TransactionController:setPQRegistration'],
      ).toHaveBeenCalledWith({
        disableECDSA: true,
        keyringType: KEYRING_TYPE_MOCK,
        transactionId: TRANSACTION_ID_MOCK,
      });
    });

    it('removes the registration if disabled', async () => {
      const { handlers, service } = createService();

      await service.setPQ7702KeyRegistration(TRANSACTION_ID_MOCK, false);

      expect(
        handlers['TransactionController:setPQRegistration'],
      ).toHaveBeenCalledWith({
        disableECDSA: false,
        keyringType: undefined,
        transactionId: TRANSACTION_ID_MOCK,
      });
      expect(
        handlers['KeyringController:addNewKeyring'],
      ).not.toHaveBeenCalled();
    });

    it('throws if the transaction is not found', async () => {
      const { service } = createService();

      await expect(
        service.setPQ7702KeyRegistration('missing', true),
      ).rejects.toThrow('Transaction with ID missing not found.');
    });
  });
});
