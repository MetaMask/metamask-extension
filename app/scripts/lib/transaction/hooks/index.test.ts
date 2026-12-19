import {
  TransactionMeta,
  TransactionType,
  TransactionStatus,
  PublishHook,
  PublishBatchHookRequest,
  PublishBatchHookTransaction,
} from '@metamask/transaction-controller';
import {
  TransactionPayPublishHook,
  TransactionPayStrategy,
} from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/byte-utils';
import {
  createCacheKey,
  ResultType,
} from '../../../../../shared/lib/trust-signals';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import * as smartTransactionsModule from '../../smart-transaction/smart-transactions';
import * as sentinelApiModule from '../sentinel-api';
import { Delegation7702PublishHook } from './delegation-7702-publish';
import { EnforceSimulationHook } from './enforce-simulation-hook';
import { fetchBalanceForNonSelectedFrom } from './fetch-non-selected-from-balance';
import {
  getTransactionControllerHooks,
  type TransactionControllerHookRequest,
} from '.';

jest.mock('@metamask/transaction-controller');
jest.mock('@metamask/transaction-pay-controller', () => ({
  TransactionPayPublishHook: jest.fn(),
  TransactionPayStrategy: {
    None: 'none',
  },
}));
jest.mock('../../smart-transaction/smart-transactions');
jest.mock('../sentinel-api');
jest.mock('./delegation-7702-publish');
jest.mock('./enforce-simulation-hook');
jest.mock('./fetch-non-selected-from-balance');

const CHAIN_ID_MOCK = '0x1';
const RECIPIENT_MOCK = '0x1234567890abcdef1234567890abcdef12345678';

function buildMockMessenger(): TransactionControllerInitMessenger {
  return {
    call: jest.fn(),
  } as unknown as TransactionControllerInitMessenger;
}

function buildMockRequest(
  overrides: Partial<TransactionControllerHookRequest> = {},
): TransactionControllerHookRequest {
  return {
    getFlatState: jest.fn().mockReturnValue({}),
    getTransactionMetricsRequest: jest.fn().mockReturnValue({
      upsertTransactionUIMetricsFragment: jest.fn(),
    }),
    messenger: buildMockMessenger(),
    ...overrides,
  };
}

describe('Transaction Controller Hooks', () => {
  const payHookMock: jest.MockedFn<PublishHook> = jest.fn();

  const mockTransactionMeta: TransactionMeta = {
    id: '123',
    chainId: CHAIN_ID_MOCK,
    status: TransactionStatus.approved,
    time: Date.now(),
    txParams: {
      from: '0x0000000000000000000000000000000000000000',
    },
    networkClientId: 'test-network',
  };

  const enforceSimulationGetBeforeSignHookMock = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();

    jest.mocked(TransactionPayPublishHook).mockReturnValue({
      getHook: () => payHookMock,
    } as unknown as TransactionPayPublishHook);

    payHookMock.mockResolvedValue({
      transactionHash: undefined,
    });

    enforceSimulationGetBeforeSignHookMock.mockReturnValue(jest.fn());
    jest.mocked(EnforceSimulationHook).mockReturnValue({
      getBeforeSignHook: enforceSimulationGetBeforeSignHookMock,
    } as unknown as EnforceSimulationHook);

    jest
      .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
      .mockReturnValue({
        isSmartTransaction: false,
        featureFlags: {
          extensionReturnTxHashAsap: false,
          extensionReturnTxHashAsapBatch: false,
          mobileActive: false,
          extensionActive: false,
        },
        isHardwareWalletAccount: false,
      });

    jest
      .mocked(sentinelApiModule.isSendBundleSupported)
      .mockResolvedValue(false);

    const delegation7702HookMock: jest.MockedFn<PublishHook> = jest.fn();
    delegation7702HookMock.mockResolvedValue({ transactionHash: undefined });
    jest.mocked(Delegation7702PublishHook).mockImplementation(
      () =>
        ({
          getHook: () => delegation7702HookMock,
        }) as unknown as Delegation7702PublishHook,
    );
  });

  describe('getTransactionControllerHooks', () => {
    it('returns all hook functions', () => {
      const request = buildMockRequest();
      const hooks = getTransactionControllerHooks(request);

      expect(hooks).toStrictEqual(
        expect.objectContaining({
          afterAdd: expect.any(Function),
          beforePublish: expect.any(Function),
          beforeSign: expect.any(Function),
          publish: expect.any(Function),
          publishBatch: expect.any(Function),
        }),
      );
    });
  });

  describe('afterAdd', () => {
    it('calls ShieldSubscriptionService:submitSubscriptionSponsorshipIntent', async () => {
      const messenger = buildMockMessenger();
      const request = buildMockRequest({ messenger });
      const { afterAdd } = getTransactionControllerHooks(request);

      await afterAdd?.({ transactionMeta: mockTransactionMeta });

      expect(messenger.call).toHaveBeenCalledWith(
        'ShieldSubscriptionService:submitSubscriptionSponsorshipIntent',
        mockTransactionMeta,
      );
    });

    it('fetches balances for the transaction from account', async () => {
      const messenger = buildMockMessenger();
      const request = buildMockRequest({ messenger });
      const { afterAdd } = getTransactionControllerHooks(request);

      await afterAdd?.({ transactionMeta: mockTransactionMeta });

      expect(fetchBalanceForNonSelectedFrom).toHaveBeenCalledWith({
        messenger,
        transactionMeta: mockTransactionMeta,
      });
    });

    it('returns an empty object', async () => {
      const request = buildMockRequest();
      const { afterAdd } = getTransactionControllerHooks(request);

      const result = await afterAdd?.({
        transactionMeta: mockTransactionMeta,
      });

      expect(result).toStrictEqual({});
    });
  });

  describe('beforePublish', () => {
    it('calls InstitutionalSnapController:publishHook with transactionMeta', () => {
      const messenger = buildMockMessenger();
      const request = buildMockRequest({ messenger });
      const { beforePublish } = getTransactionControllerHooks(request);

      beforePublish?.(mockTransactionMeta);

      expect(messenger.call).toHaveBeenCalledWith(
        'InstitutionalSnapController:publishHook',
        mockTransactionMeta,
      );
    });
  });

  describe('beforeSign', () => {
    it('creates EnforceSimulationHook and returns its getBeforeSignHook result', () => {
      const expectedHook = jest.fn();
      enforceSimulationGetBeforeSignHookMock.mockReturnValue(expectedHook);

      const request = buildMockRequest();
      const { beforeSign } = getTransactionControllerHooks(request);

      expect(EnforceSimulationHook).toHaveBeenCalledWith(
        expect.objectContaining({
          messenger: request.messenger,
          isEligible: expect.any(Function),
        }),
      );
      expect(beforeSign).toBe(expectedHook);
    });

    describe('isEligible', () => {
      function getIsEligible() {
        const messenger = buildMockMessenger();

        jest.mocked(messenger.call).mockImplementation(((action: string) => {
          switch (action) {
            case 'AppStateController:getState':
              return {
                addressSecurityAlertResponses: {
                  [createCacheKey(CHAIN_ID_MOCK, RECIPIENT_MOCK)]: {
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    result_type: ResultType.Malicious,
                    label: '',
                    timestamp: Date.now(),
                  },
                },
              };
            case 'RemoteFeatureFlagController:getState':
              return {
                remoteFeatureFlags: {
                  // eslint-disable-next-line @typescript-eslint/naming-convention
                  confirmations_eip_7702: {
                    supportedChains: [CHAIN_ID_MOCK],
                  },
                },
              };
            case 'AccountsController:getState':
              return { internalAccounts: { accounts: {} } };
            default:
              return undefined;
          }
        }) as unknown as TransactionControllerInitMessenger['call']);

        getTransactionControllerHooks(buildMockRequest({ messenger }));

        return jest.mocked(EnforceSimulationHook).mock.calls[0][0].isEligible;
      }

      const eligibleTransactionMeta: TransactionMeta = {
        ...mockTransactionMeta,
        origin: 'https://some-dapp.com',
        simulationData: { tokenBalanceChanges: [] },
        txParams: {
          ...mockTransactionMeta.txParams,
          to: RECIPIENT_MOCK,
        },
      };

      it('returns true when the simulation succeeded', () => {
        expect(getIsEligible()(eligibleTransactionMeta)).toBe(true);
      });

      it('returns false when the simulation failed', () => {
        expect(
          getIsEligible()({
            ...eligibleTransactionMeta,
            simulationData: {
              error: { code: 'reverted', message: 'Transaction was reverted' },
              tokenBalanceChanges: [],
            },
          }),
        ).toBe(false);
      });
    });
  });

  describe('beforeCheckPendingTransaction', () => {
    // Not returned by getTransactionControllerHooks — omitted pending assessment
    // of its impact on EIP-7702 delegation transactions. The hook is intentionally
    // kept here until it can be safely re-enabled.
    it('is not included in the returned hooks', () => {
      const request = buildMockRequest();
      const hooks = getTransactionControllerHooks(request);

      expect(hooks).not.toHaveProperty('beforeCheckPendingTransaction');
    });
  });

  describe('publish', () => {
    it('calls TransactionPayPublishHook', async () => {
      const request = buildMockRequest();
      const { publish } = getTransactionControllerHooks(request);

      await publish?.(mockTransactionMeta);

      expect(payHookMock).toHaveBeenCalledTimes(1);
    });

    it('returns pay hook result when transactionHash is present', async () => {
      payHookMock.mockResolvedValue({
        transactionHash: '0xpayHash',
      });

      const request = buildMockRequest();
      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.(mockTransactionMeta);

      expect(result).toStrictEqual({ transactionHash: '0xpayHash' });
    });

    it('skips Delegation7702PublishHook for hardware wallet accounts', async () => {
      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'Ledger Hardware' };
        }
        return undefined;
      });

      const request = buildMockRequest({ messenger });
      const { publish } = getTransactionControllerHooks(request);

      await publish?.(mockTransactionMeta);

      expect(jest.mocked(Delegation7702PublishHook)).not.toHaveBeenCalled();
    });

    it('calls Delegation7702PublishHook for HD keyring accounts', async () => {
      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'HD Key Tree' };
        }
        return undefined;
      });

      const request = buildMockRequest({ messenger });
      const { publish } = getTransactionControllerHooks(request);

      await publish?.({
        ...mockTransactionMeta,
        isExternalSign: true,
      } as TransactionMeta);

      expect(jest.mocked(Delegation7702PublishHook)).toHaveBeenCalled();
    });

    it('records sentinel_relay submission via metrics fragment on delegation hook success', async () => {
      const delegation7702HookFn: jest.MockedFn<PublishHook> = jest.fn();
      delegation7702HookFn.mockResolvedValue({ transactionHash: '0xdelHash' });
      jest.mocked(Delegation7702PublishHook).mockImplementation(
        () =>
          ({
            getHook: () => delegation7702HookFn,
          }) as unknown as Delegation7702PublishHook,
      );

      const upsertFragmentMock = jest.fn();
      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'HD Key Tree' };
        }
        return undefined;
      });

      const request = buildMockRequest({
        messenger,
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: upsertFragmentMock,
          }) as never,
      });

      const { publish } = getTransactionControllerHooks(request);

      await publish?.({
        ...mockTransactionMeta,
        isExternalSign: true,
      } as TransactionMeta);

      expect(upsertFragmentMock).toHaveBeenCalledWith(mockTransactionMeta.id, {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        properties: { transaction_submission_method: 'sentinel_relay' },
      });
    });

    it('passes the hardware type lookup to the smart transaction hook', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      let lookup: ((address?: string) => string | undefined) | undefined;
      jest
        .mocked(smartTransactionsModule.submitSmartTransactionHook)
        .mockImplementation(async (submitRequest) => {
          lookup = submitRequest.getAccountHardwareType;
          return { transactionHash: '0xstxHash' };
        });

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockReturnValue({
        keyrings: [{ type: 'Ledger Hardware', accounts: ['0xabc'] }],
      });
      const request = buildMockRequest({ messenger });
      const { publish } = getTransactionControllerHooks(request);

      await publish?.(mockTransactionMeta);

      expect(lookup?.('0xabc')).toBe('Ledger');
      expect(messenger.call).toHaveBeenCalledWith('KeyringController:getState');
    });

    it('records sentinel_stx submission via metrics fragment on STX hook success', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitSmartTransactionHook)
        .mockResolvedValue({ transactionHash: '0xstxHash' });

      const upsertFragmentMock = jest.fn();
      const request = buildMockRequest({
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: upsertFragmentMock,
          }) as never,
      });

      const { publish } = getTransactionControllerHooks(request);

      await publish?.(mockTransactionMeta);

      expect(upsertFragmentMock).toHaveBeenCalledWith(mockTransactionMeta.id, {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        properties: { transaction_submission_method: 'sentinel_stx' },
      });
    });

    it('records stx_get_fees_error submission via metrics fragment on STX hook failure', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitSmartTransactionHook)
        .mockResolvedValue({
          transactionHash: undefined,
          getFeesError: 'BACKEND_CALL_FAILED',
        });

      const upsertFragmentMock = jest.fn();
      const request = buildMockRequest({
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: upsertFragmentMock,
          }) as never,
      });

      const { publish } = getTransactionControllerHooks(request);

      await publish?.(mockTransactionMeta);

      expect(upsertFragmentMock).toHaveBeenCalledWith(mockTransactionMeta.id, {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        properties: { stx_get_fees_error: 'BACKEND_CALL_FAILED' },
      });
    });

    it('returns transaction hash even if upsertTransactionUIMetricsFragment throws on sentinel_relay path', async () => {
      const delegation7702HookFn: jest.MockedFn<PublishHook> = jest.fn();
      delegation7702HookFn.mockResolvedValue({ transactionHash: '0xdelHash' });
      jest.mocked(Delegation7702PublishHook).mockImplementation(
        () =>
          ({
            getHook: () => delegation7702HookFn,
          }) as unknown as Delegation7702PublishHook,
      );

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'HD Key Tree' };
        }
        return undefined;
      });

      const request = buildMockRequest({
        messenger,
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: jest
              .fn()
              .mockImplementation(() => {
                throw new Error('metrics error');
              }),
          }) as never,
      });

      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.({
        ...mockTransactionMeta,
        isExternalSign: true,
      } as TransactionMeta);

      expect(result).toStrictEqual({ transactionHash: '0xdelHash' });
    });

    it('returns transaction hash even if upsertTransactionUIMetricsFragment throws on sentinel_stx path', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitSmartTransactionHook)
        .mockResolvedValue({ transactionHash: '0xstxHash' });

      const request = buildMockRequest({
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: jest
              .fn()
              .mockImplementation(() => {
                throw new Error('metrics error');
              }),
          }) as never,
      });

      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.(mockTransactionMeta);

      expect(result).toStrictEqual({ transactionHash: '0xstxHash' });
    });

    it('returns transaction hash even if upsertTransactionUIMetricsFragment throws on stx_get_fees_error path', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitSmartTransactionHook)
        .mockResolvedValue({
          transactionHash: '0xstxHash',
          getFeesError: 'BACKEND_CALL_FAILED',
        });

      const request = buildMockRequest({
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: jest
              .fn()
              .mockImplementationOnce(jest.fn())
              .mockImplementationOnce(() => {
                throw new Error('metrics error');
              }),
          }) as never,
      });

      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.(mockTransactionMeta);

      expect(result).toStrictEqual({
        transactionHash: '0xstxHash',
        getFeesError: 'BACKEND_CALL_FAILED',
      });
    });

    it('returns transactionHash undefined when no hooks match', async () => {
      const request = buildMockRequest();
      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.(mockTransactionMeta);

      expect(result).toStrictEqual({ transactionHash: undefined });
    });

    it('calls Delegation7702PublishHook when isGasFeeIncluded is true even on STX+sendBundle chain', async () => {
      jest
        .mocked(sentinelApiModule.isSendBundleSupported)
        .mockResolvedValue(true);

      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      const delegation7702HookFn: jest.MockedFn<PublishHook> = jest.fn();
      delegation7702HookFn.mockResolvedValue({
        transactionHash: '0xdelHash',
      });
      jest.mocked(Delegation7702PublishHook).mockImplementation(
        () =>
          ({
            getHook: () => delegation7702HookFn,
          }) as unknown as Delegation7702PublishHook,
      );

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'HD Key Tree' };
        }
        return undefined;
      });

      const request = buildMockRequest({ messenger });
      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.({
        ...mockTransactionMeta,
        isGasFeeIncluded: true,
      } as TransactionMeta);

      expect(delegation7702HookFn).toHaveBeenCalled();
      expect(result).toStrictEqual({ transactionHash: '0xdelHash' });
    });

    it('bypasses Delegation7702PublishHook for revokeDelegation on a sponsored chain', async () => {
      jest
        .mocked(sentinelApiModule.isSendBundleSupported)
        .mockResolvedValue(true);

      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      const delegation7702HookFn: jest.MockedFn<PublishHook> = jest.fn();
      jest.mocked(Delegation7702PublishHook).mockImplementation(
        () =>
          ({
            getHook: () => delegation7702HookFn,
          }) as unknown as Delegation7702PublishHook,
      );

      const request = buildMockRequest();
      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.({
        ...mockTransactionMeta,
        type: TransactionType.revokeDelegation,
      } as TransactionMeta);

      expect(delegation7702HookFn).not.toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('throws and skips Delegation7702PublishHook when a payment token is selected without a quote', async () => {
      const delegation7702HookFn: jest.MockedFn<PublishHook> = jest.fn();
      jest.mocked(Delegation7702PublishHook).mockImplementation(
        () =>
          ({
            getHook: () => delegation7702HookFn,
          }) as unknown as Delegation7702PublishHook,
      );

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'TransactionPayController:getState') {
          return {
            transactionData: {
              [mockTransactionMeta.id]: {
                paymentToken: { assetId: 'eip155:1/erc20:0x1' },
                quotes: [],
              },
            },
          };
        }
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'HD Key Tree' };
        }
        return undefined;
      });

      const request = buildMockRequest({ messenger });
      const { publish } = getTransactionControllerHooks(request);

      await expect(
        publish?.({
          ...mockTransactionMeta,
          isExternalSign: true,
        } as TransactionMeta),
      ).rejects.toThrow(
        'MetaMask Pay: Cannot publish transaction without an executable quote',
      );
      expect(delegation7702HookFn).not.toHaveBeenCalled();
    });

    it('allows Delegation7702PublishHook when a dummy no-op quote is present', async () => {
      const delegation7702HookFn: jest.MockedFn<PublishHook> = jest
        .fn()
        .mockResolvedValue({ transactionHash: '0xdirectHash' });
      jest.mocked(Delegation7702PublishHook).mockImplementation(
        () =>
          ({
            getHook: () => delegation7702HookFn,
          }) as unknown as Delegation7702PublishHook,
      );

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'TransactionPayController:getState') {
          return {
            transactionData: {
              [mockTransactionMeta.id]: {
                paymentToken: { assetId: 'eip155:1/erc20:0x1' },
                quotes: [{ strategy: TransactionPayStrategy.None }],
              },
            },
          };
        }
        if (action === 'KeyringController:getKeyringForAccount') {
          return { type: 'HD Key Tree' };
        }
        return undefined;
      });

      const request = buildMockRequest({ messenger });
      const { publish } = getTransactionControllerHooks(request);

      const result = await publish?.({
        ...mockTransactionMeta,
        isExternalSign: true,
      } as TransactionMeta);

      expect(delegation7702HookFn).toHaveBeenCalledTimes(1);
      expect(result).toStrictEqual({ transactionHash: '0xdirectHash' });
    });
  });

  describe('publishBatch', () => {
    const mockBatchTransactionMeta: TransactionMeta = {
      id: 'batch-tx-last',
      chainId: CHAIN_ID_MOCK,
      status: TransactionStatus.approved,
      time: Date.now(),
      txParams: {
        from: '0x0000000000000000000000000000000000000000',
      },
      networkClientId: 'test-network',
    };

    it('calls submitBatchSmartTransactionHook when isSmartTransaction is true', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitBatchSmartTransactionHook)
        .mockResolvedValue({ results: [] });

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockReturnValue({
        transactions: [mockBatchTransactionMeta],
      });

      const request = buildMockRequest({ messenger });
      const { publishBatch } = getTransactionControllerHooks(request);

      await publishBatch?.({
        transactions: [
          { id: 'batch-tx-last' } as unknown as PublishBatchHookTransaction,
        ],
      } as unknown as PublishBatchHookRequest);

      expect(
        smartTransactionsModule.submitBatchSmartTransactionHook,
      ).toHaveBeenCalled();
    });

    it('passes the hardware type lookup to the batch smart transaction hook', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      let lookup: ((address?: string) => string | undefined) | undefined;
      jest
        .mocked(smartTransactionsModule.submitBatchSmartTransactionHook)
        .mockImplementation(async (submitRequest) => {
          lookup = submitRequest.getAccountHardwareType;
          return { results: [] };
        });

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockImplementation((action: string) => {
        if (action === 'TransactionController:getState') {
          return { transactions: [mockBatchTransactionMeta] };
        }
        if (action === 'KeyringController:getState') {
          return {
            keyrings: [{ type: 'Ledger Hardware', accounts: ['0xabc'] }],
          };
        }
        return undefined;
      });

      const request = buildMockRequest({ messenger });
      const { publishBatch } = getTransactionControllerHooks(request);

      await publishBatch?.({
        transactions: [
          { id: 'batch-tx-last' } as unknown as PublishBatchHookTransaction,
        ],
      } as unknown as PublishBatchHookRequest);

      expect(lookup?.('0xabc')).toBe('Ledger');
      expect(messenger.call).toHaveBeenCalledWith('KeyringController:getState');
    });

    it('throws when transaction is not found', async () => {
      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockReturnValue({
        transactions: [],
      });

      const request = buildMockRequest({ messenger });
      const { publishBatch } = getTransactionControllerHooks(request);

      await expect(
        publishBatch?.({
          transactions: [
            {
              id: 'nonexistent',
            } as unknown as PublishBatchHookTransaction,
          ],
        } as unknown as PublishBatchHookRequest),
      ).rejects.toThrow(
        'publishBatchSmartTransactionHook: Could not find transaction with id nonexistent',
      );
    });

    it('records sentinel_stx metrics for each batch transaction on successful STX submission', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitBatchSmartTransactionHook)
        .mockResolvedValue({ results: [] });

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockReturnValue({
        transactions: [mockBatchTransactionMeta],
      });

      const upsertFragmentMock = jest.fn();
      const request = buildMockRequest({
        messenger,
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: upsertFragmentMock,
          }) as never,
      });

      const { publishBatch } = getTransactionControllerHooks(request);

      await publishBatch?.({
        transactions: [
          { id: 'batch-tx-1' } as unknown as PublishBatchHookTransaction,
          { id: 'batch-tx-last' } as unknown as PublishBatchHookTransaction,
        ],
      } as unknown as PublishBatchHookRequest);

      expect(upsertFragmentMock).toHaveBeenCalledTimes(2);
      expect(upsertFragmentMock).toHaveBeenCalledWith('batch-tx-1', {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        properties: { transaction_submission_method: 'sentinel_stx' },
      });
      expect(upsertFragmentMock).toHaveBeenCalledWith('batch-tx-last', {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        properties: { transaction_submission_method: 'sentinel_stx' },
      });
    });

    it('does not record metrics when STX batch submission returns a falsy result', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: true,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      jest
        .mocked(smartTransactionsModule.submitBatchSmartTransactionHook)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .mockResolvedValue(undefined as any);

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockReturnValue({
        transactions: [mockBatchTransactionMeta],
      });

      const upsertFragmentMock = jest.fn();
      const request = buildMockRequest({
        messenger,
        getTransactionMetricsRequest: () =>
          ({
            upsertTransactionUIMetricsFragment: upsertFragmentMock,
          }) as never,
      });

      const { publishBatch } = getTransactionControllerHooks(request);

      await publishBatch?.({
        transactions: [
          { id: 'batch-tx-last' } as unknown as PublishBatchHookTransaction,
        ],
      } as unknown as PublishBatchHookRequest);

      expect(upsertFragmentMock).not.toHaveBeenCalled();
    });

    it('returns undefined when isSmartTransaction is false', async () => {
      jest
        .mocked(smartTransactionsModule.getSmartTransactionCommonParams)
        .mockReturnValue({
          isSmartTransaction: false,
          featureFlags: {
            extensionReturnTxHashAsap: false,
            extensionReturnTxHashAsapBatch: false,
            mobileActive: false,
            extensionActive: false,
          },
          isHardwareWalletAccount: false,
        });

      const messenger = buildMockMessenger();
      (messenger.call as jest.Mock).mockReturnValue({
        transactions: [mockBatchTransactionMeta],
      });

      const request = buildMockRequest({ messenger });
      const { publishBatch } = getTransactionControllerHooks(request);

      const result = await publishBatch?.({
        transactions: [
          { id: 'batch-tx-last' } as unknown as PublishBatchHookTransaction,
        ],
      } as unknown as PublishBatchHookRequest);

      expect(result).toBeUndefined();
    });
  });
});
