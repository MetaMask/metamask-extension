import type { Hex, Json } from '@metamask/utils';
import type { Mockttp } from 'mockttp';
import { encodeFunctionData, keccak256, pad, toHex } from 'viem';
import {
  ACCOUNT_2,
  DEFAULT_FIXTURE_ACCOUNT_LOWERCASE,
} from '../../../constants';
import { getProductionRemoteFlagApiResponse } from '../../../feature-flags/feature-flag-registry';
import { CHAIN_IDS } from '../../../../../shared/constants/network';
import { TX_SENTINEL_URL } from '../../../../../shared/constants/transaction';
import {
  ERC20_ABI,
  ERC20_ALLOWANCE_SELECTOR,
  ERC20_BALANCE_OF_SELECTOR,
  ERC20_DECIMALS_SELECTOR,
  ERC20_TRANSFER_EVENT_TOPIC,
  ETH_USD_PRICE,
  GAS_API_BASE_URL,
  MAINNET_USDC_ADDRESS,
  MONAD_BLOCK_HASH,
  MONAD_BLOCK_NUMBER,
  MONAD_CHAIN_ID_DECIMAL,
  MONAD_SETTLEMENT_HASH,
  MONAD_TX_SENTINEL_URL,
  MONEY_ACCOUNT_ADDRESS,
  MONEY_ACCOUNT_DELEGATED_CODE,
  MONEY_ACCOUNT_DEPOSIT_REMOTE_FLAGS,
  MULTICALL3_AGGREGATE3_SELECTOR,
  MUSD_MONAD_ADDRESS,
  MUSD_USD_PRICE,
  NATIVE_TOKEN_ADDRESS,
  PRICE_API_BASE_URL,
  RELAY_API_BASE_URL,
  RELAY_SOLVER_ADDRESS,
  SENTINEL_RELAY_UUID,
  SUGGESTED_GAS_FEES,
  UINT256_MAX,
  UINT256_ZERO,
  UINT8_SIX,
  USD_PRICE_BY_ASSET_ID,
  USDC_BALANCE_RAW,
  USDC_USD_PRICE,
} from '../metamask-pay/constants';
import {
  priceV1ExchangeRates,
  priceV3Spot,
  txSentinelNetwork,
} from '../../../mock-response-data/api-responses';

/** Accountant `getRate()`. A zero rate makes share math divide by zero. */
const ACCOUNTANT_GET_RATE_SELECTOR = '0x679aefce';
/**
 * 1:1 vault rate in the 6-decimal share scalar `getSharesForWithdrawal` uses,
 * so a $50 withdraw encodes 50 mUSD of shares.
 */
const VAULT_RATE_ONE_TO_ONE = pad(toHex(1_000_000n), { size: 32 });

/** Opaque token Relay returns on execute quotes and expects back on /execute. */
const RELAY_EXECUTE_SIGNATURE = 'money-account-withdraw-e2e-signature';

type RelayQuoteRequestBody = {
  amount?: string;
  destinationCurrency?: string;
  metamask?: { executeVersion?: number };
  originCurrency?: string;
  recipient?: string;
  user?: string;
};

type RelayExecuteRequestBody = {
  requestId?: string;
};

function getProductionRemoteFlagApiResponseWithOverrides(
  overrides: Record<string, Json>,
): Json[] {
  const overrideNames = new Set(Object.keys(overrides));

  return [
    ...getProductionRemoteFlagApiResponse().filter(
      (entry) =>
        !Object.keys(entry as Record<string, Json>).some((name) =>
          overrideNames.has(name),
        ),
    ),
    ...Object.entries(overrides).map(([name, value]) => ({ [name]: value })),
  ];
}

/**
 * Serves the production remote flags plus the Money Account deposit overrides.
 * Seeding `RemoteFeatureFlagController` state alone is not enough: the
 * background controller refetches /v1/flags on load and would overwrite the
 * seeded flags with the mocked production defaults.
 *
 * @param server - Mockttp server.
 * @param overrides - Extra remote flag overrides merged into the response.
 */
async function mockMoneyAccountDepositFlags(
  server: Mockttp,
  overrides: Record<string, Json> = {},
): Promise<void> {
  const flags = getProductionRemoteFlagApiResponseWithOverrides({
    ...MONEY_ACCOUNT_DEPOSIT_REMOTE_FLAGS,
    ...overrides,
  });
  await server
    .forGet('https://client-config.api.cx.metamask.io/v1/flags')
    .withQuery({ client: 'extension', distribution: 'main' })
    .always()
    .thenCallback(() => ({
      ok: true,
      statusCode: 200,
      json: flags,
    }));
}

async function mockPriceApis(server: Mockttp): Promise<void> {
  await priceV1ExchangeRates
    .rule(server)
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        eth: {
          name: 'Ether',
          ticker: 'eth',
          value: 1 / ETH_USD_PRICE,
          currencyType: 'crypto',
        },
        usd: {
          name: 'US Dollar',
          ticker: 'usd',
          value: 1,
          currencyType: 'fiat',
        },
      },
    }));

  await priceV3Spot
    .rule(server)
    .always()
    .thenCallback((request) => {
      const url = new URL(request.url);
      const vsCurrency =
        url.searchParams.get('vsCurrency')?.toLowerCase() ?? 'usd';
      const includeMarketData =
        url.searchParams.get('includeMarketData') === 'true';
      const assetIds = url.searchParams
        .getAll('assetIds')
        .flatMap((value) => value.split(','))
        .filter(Boolean);
      const prices = Object.fromEntries(
        assetIds.flatMap((assetId) => {
          const price = USD_PRICE_BY_ASSET_ID[assetId.toLowerCase()];
          if (price === undefined) {
            return [];
          }
          return [
            [
              assetId,
              includeMarketData
                ? {
                    assetPriceType: 'fungible',
                    id: assetId,
                    price,
                    pricePercentChange1d: 0,
                  }
                : { [vsCurrency]: price },
            ],
          ];
        }),
      );
      return { statusCode: 200, json: prices };
    });
}

async function mockGasApis(server: Mockttp): Promise<void> {
  await server
    .forGet(`${GAS_API_BASE_URL}/v1/supportedNetworks`)
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: [CHAIN_IDS.MAINNET, CHAIN_IDS.MONAD],
    }));

  for (const chainIdDecimal of [1, MONAD_CHAIN_ID_DECIMAL]) {
    await server
      .forGet(`${GAS_API_BASE_URL}/networks/${chainIdDecimal}/suggestedGasFees`)
      .always()
      .thenCallback(() => ({ statusCode: 200, json: SUGGESTED_GAS_FEES }));
  }
}

/**
 * Multicall3 `aggregate3` returns `tuple(bool success, bytes returnData)[]`.
 * A flat 32-byte zero cannot be decoded, so encode the array for the exact
 * number of sub-calls read from the request calldata, each with empty data.
 *
 * @param callData - The `aggregate3` calldata.
 * @returns ABI-encoded result.
 */
function encodeAggregate3Result(callData: string): Hex {
  const count = parseInt(callData.slice(74, 138), 16) || 0;
  let result =
    '0000000000000000000000000000000000000000000000000000000000000020';
  result += count.toString(16).padStart(64, '0');
  for (let i = 0; i < count; i++) {
    const offset = count * 32 + i * 128;
    result += offset.toString(16).padStart(64, '0');
  }
  for (let i = 0; i < count; i++) {
    result +=
      '0000000000000000000000000000000000000000000000000000000000000001';
    result +=
      '0000000000000000000000000000000000000000000000000000000000000040';
    result +=
      '0000000000000000000000000000000000000000000000000000000000000020';
    result +=
      '0000000000000000000000000000000000000000000000000000000000000000';
  }
  return `0x${result}`;
}

function buildMonadBlock(): Record<string, unknown> {
  return {
    number: MONAD_BLOCK_NUMBER,
    hash: MONAD_BLOCK_HASH,
    parentHash: MONAD_BLOCK_HASH,
    baseFeePerGas: '0x3b9aca00',
    gasLimit: '0x1c9c380',
    gasUsed: '0x94670',
    timestamp: toHex(Math.floor(Date.now() / 1000)),
    transactions: [],
    miner: NATIVE_TOKEN_ADDRESS,
    difficulty: '0x0',
    extraData: '0x',
    nonce: '0x0000000000000000',
    logsBloom: `0x${'0'.repeat(512)}`,
    size: '0x0',
    stateRoot: MONAD_BLOCK_HASH,
    receiptsRoot: MONAD_BLOCK_HASH,
    transactionsRoot: MONAD_BLOCK_HASH,
    sha3Uncles: MONAD_BLOCK_HASH,
    totalDifficulty: '0x0',
    uncles: [],
  };
}

/**
 * Bookkeeping shared between the Relay quote mock and the settlement mocks so
 * each confirmed deposit settles for exactly the amount its own quote promised
 * (quotes for other amounts can still be served concurrently, e.g. the
 * deposit prefill racing a percentage click).
 */
type RelaySettlements = {
  /** Raw mUSD output keyed by lowercase Monad settlement tx hash. */
  amountByHash: Map<string, bigint>;
  /** Monad settlement tx hash keyed by lowercase Relay request id. */
  hashByRequestId: Map<string, Hex>;
  /** Fallback for receipts of hashes no quote produced (the vault batch). */
  lastAmountOutRaw: bigint;
  /**
   * Settlement hashes whose Transfer receipt is on Mainnet (a withdraw into a
   * Mainnet token). Everything else settles on Monad.
   */
  mainnetHashes: Set<string>;
};

function createRelaySettlements(): RelaySettlements {
  return {
    amountByHash: new Map(),
    hashByRequestId: new Map(),
    lastAmountOutRaw: 0n,
    mainnetHashes: new Set(),
  };
}

/**
 * Canned Monad JSON-RPC responses. Non-atomic deposits resolve the settled
 * amount from the mUSD Transfer log in the settlement receipt
 * (`getTransferredAmountFromTxHash`), so the receipt for a quote's settlement
 * hash reports a transfer of that quote's output to the Money Account.
 *
 * @param body - JSON-RPC request body.
 * @param settlements - Quote → settlement bookkeeping.
 * @returns JSON-RPC result.
 */
function resolveMonadRpcResult(
  body: Record<string, unknown>,
  settlements: RelaySettlements,
): unknown {
  const method = body?.method as string;
  const params = (body?.params as unknown[] | undefined) ?? [];

  switch (method) {
    case 'eth_chainId':
      return CHAIN_IDS.MONAD;
    case 'eth_blockNumber':
      return MONAD_BLOCK_NUMBER;
    case 'eth_getBlockByNumber':
    case 'eth_getBlockByHash':
      return buildMonadBlock();
    case 'eth_getTransactionReceipt': {
      const requestedHash = (params[0] as Hex) ?? MONAD_SETTLEMENT_HASH;
      const settledAmountRaw =
        settlements.amountByHash.get(requestedHash.toLowerCase()) ??
        settlements.lastAmountOutRaw;
      return {
        transactionHash: requestedHash,
        transactionIndex: '0x0',
        blockNumber: MONAD_BLOCK_NUMBER,
        blockHash: MONAD_BLOCK_HASH,
        from: NATIVE_TOKEN_ADDRESS,
        to: MUSD_MONAD_ADDRESS,
        cumulativeGasUsed: '0x94670',
        gasUsed: '0x94670',
        effectiveGasPrice: '0x3b9aca00',
        contractAddress: null,
        logs: [
          {
            address: MUSD_MONAD_ADDRESS,
            topics: [
              ERC20_TRANSFER_EVENT_TOPIC,
              pad(NATIVE_TOKEN_ADDRESS, { size: 32 }),
              pad(MONEY_ACCOUNT_ADDRESS, { size: 32 }),
            ],
            data: pad(toHex(settledAmountRaw), { size: 32 }),
            blockNumber: MONAD_BLOCK_NUMBER,
            blockHash: MONAD_BLOCK_HASH,
            transactionHash: requestedHash,
            transactionIndex: '0x0',
            logIndex: '0x0',
            removed: false,
          },
        ],
        status: '0x1',
        logsBloom: `0x${'0'.repeat(512)}`,
      };
    }
    case 'eth_getTransactionByHash': {
      const requestedHash = (params[0] as Hex) ?? MONAD_SETTLEMENT_HASH;
      return {
        hash: requestedHash,
        blockHash: MONAD_BLOCK_HASH,
        blockNumber: MONAD_BLOCK_NUMBER,
        from: NATIVE_TOKEN_ADDRESS,
        to: MUSD_MONAD_ADDRESS,
        gas: '0x94670',
        gasPrice: '0x3b9aca00',
        input: '0x',
        nonce: '0x0',
        transactionIndex: '0x0',
        value: '0x0',
        type: '0x2',
        chainId: CHAIN_IDS.MONAD,
        v: '0x0',
        r: '0x0',
        s: '0x0',
      };
    }
    case 'eth_sendRawTransaction':
    case 'eth_sendTransaction':
      return MONAD_SETTLEMENT_HASH;
    case 'eth_call': {
      const data = String(
        (params[0] as Record<string, string> | undefined)?.data ?? '',
      );
      const selector = data.slice(0, 10);
      switch (selector) {
        case ERC20_ALLOWANCE_SELECTOR:
          return UINT256_MAX;
        case ERC20_DECIMALS_SELECTOR:
          return UINT8_SIX;
        case ACCOUNTANT_GET_RATE_SELECTOR:
          return VAULT_RATE_ONE_TO_ONE;
        case MULTICALL3_AGGREGATE3_SELECTOR:
          return encodeAggregate3Result(data);
        default:
          return UINT256_ZERO;
      }
    }
    case 'eth_getTransactionCount':
      return '0x0';
    case 'eth_gasPrice':
    case 'eth_maxPriorityFeePerGas':
      return '0x3b9aca00';
    case 'eth_estimateGas':
      return '0x30d40';
    case 'eth_feeHistory':
      return {
        oldestBlock: MONAD_BLOCK_NUMBER,
        baseFeePerGas: ['0x3b9aca00', '0x3b9aca00'],
        gasUsedRatio: [0.5],
        reward: [['0x3b9aca00', '0x3b9aca00', '0x3b9aca00']],
      };
    case 'eth_getBalance':
      return '0x0';
    case 'eth_getCode': {
      // The Money Account is reported as already delegated to the production
      // EIP-7702 contract on Monad, so neither the upgrade pipeline nor the
      // vault deposit batch tries to upgrade it first.
      const address = String(params[0] ?? '').toLowerCase();
      return address === MONEY_ACCOUNT_ADDRESS
        ? MONEY_ACCOUNT_DELEGATED_CODE
        : '0x';
    }
    case 'eth_getLogs':
      return [];
    default:
      return '0x';
  }
}

/**
 * Sentinel JSON-RPC handler shared by the Mainnet and Monad hosts: relay
 * submissions return a UUID and simulations succeed with empty state diffs.
 *
 * @param body - JSON-RPC request body.
 * @returns JSON-RPC response body.
 */
function resolveSentinelRpcResponse(
  body: Record<string, unknown>,
): Record<string, unknown> {
  const id = body?.id ?? 1;

  if (body?.method === 'eth_sendRelayTransaction') {
    return { jsonrpc: '2.0', id, result: { uuid: SENTINEL_RELAY_UUID } };
  }

  if (body?.method === 'infura_simulateTransactions') {
    const params = body.params as Record<string, unknown>[] | undefined;
    const transactions = (params?.[0]?.transactions as
      | Record<string, string>[]
      | undefined) ?? [{}];
    return {
      jsonrpc: '2.0',
      id,
      result: {
        transactions: transactions.map((tx) => ({
          return: '0x',
          status: '0x1',
          gasUsed: '0x5de2',
          gasLimit: '0x493e0',
          fees: [],
          stateDiff: {},
          callTrace: {
            from: tx.from ?? '0x',
            to: tx.to ?? '0x',
            type: 'CALL',
            gas: '0x493e0',
            gasUsed: '0x5de2',
            value: tx.value ?? '0x0',
            input: tx.data ?? '0x',
            output: '0x',
            error: '',
            calls: null,
          },
          feeEstimate: 0,
          baseFeePerGas: 0,
        })),
        blockNumber: MONAD_BLOCK_NUMBER,
        id: 'money-account-deposit-e2e-simulation',
      },
    };
  }

  return { jsonrpc: '2.0', id, result: null };
}

/**
 * Answers Mainnet USDC `balanceOf` with the funded accounts' raw balance.
 *
 * Pay refreshes the payment-token snapshot with an Infura `eth_call` after
 * the amount is committed. Leaving that call to Anvil races the human-amount
 * snapshot: when the refresh loses, confirm stays on a $0.0001 balance.
 *
 * @param server - Mockttp server.
 */
async function mockMainnetUsdcBalance(server: Mockttp): Promise<void> {
  const fundedAccounts = new Set([
    DEFAULT_FIXTURE_ACCOUNT_LOWERCASE,
    ACCOUNT_2.toLowerCase(),
  ]);

  await server
    .forPost(/mainnet\.infura\.io/u)
    .always()
    .matching(async (request) => {
      const body = (await request.body.getJson()) as Record<string, unknown>;
      return isMainnetUsdcBalanceOf(body);
    })
    .thenCallback(async (request) => {
      const body = (await request.body.getJson()) as Record<string, unknown>;
      const data = String(
        (body.params as { data?: string }[] | undefined)?.[0]?.data ?? '',
      );
      // balanceOf(address): selector + 12 bytes of padding + the address.
      const account = `0x${data.slice(34, 74)}`.toLowerCase();
      const balance = fundedAccounts.has(account) ? USDC_BALANCE_RAW : 0n;
      return {
        statusCode: 200,
        json: {
          jsonrpc: '2.0',
          id: body.id ?? 1,
          result: pad(toHex(balance), { size: 32 }),
        },
      };
    });
}

/**
 * @param body - JSON-RPC request body.
 * @returns Whether this is a Mainnet USDC `balanceOf` eth_call.
 */
function isMainnetUsdcBalanceOf(body: Record<string, unknown>): boolean {
  if (body?.method !== 'eth_call') {
    return false;
  }
  const tx = (body.params as { to?: string; data?: string }[] | undefined)?.[0];
  const to = String(tx?.to ?? '').toLowerCase();
  const data = String(tx?.data ?? '').toLowerCase();
  return (
    to === MAINNET_USDC_ADDRESS.toLowerCase() &&
    data.startsWith(ERC20_BALANCE_OF_SELECTOR)
  );
}

/**
 * Registers every network mock the deposit needs after Confirm:
 *
 * 1. Source leg on Mainnet is mined by Anvil (no mock).
 * 2. Relay status reports success with the Monad settlement hash.
 * 3. Monad RPC serves the settlement receipt carrying the mUSD Transfer to the
 * Money Account, plus the canned reads the vault deposit batch needs.
 * 4. The sponsored Monad vault batch is relayed through tx-sentinel, which
 * reports it validated with the same settlement hash.
 *
 * @param server - Mockttp server.
 * @param settlements - Quote → settlement bookkeeping filled by the quote mock.
 */
async function mockDepositSettlement(
  server: Mockttp,
  settlements: RelaySettlements,
): Promise<void> {
  // Withdraw quotes settle on Mainnet: answer only the receipts for hashes
  // this run quoted, and let every other Mainnet call reach Anvil.
  await server
    .forPost(/mainnet\.infura\.io/u)
    .always()
    .matching(async (request) => {
      const body = (await request.body.getJson()) as Record<string, unknown>;
      if (body?.method !== 'eth_getTransactionReceipt') {
        return false;
      }
      const hash = String(
        (body.params as unknown[] | undefined)?.[0] ?? '',
      ).toLowerCase();
      return settlements.mainnetHashes.has(hash);
    })
    .thenCallback(async (request) => {
      const body = (await request.body.getJson()) as Record<string, unknown>;
      const hash = (body.params as Hex[])[0];
      const amount =
        settlements.amountByHash.get(hash.toLowerCase()) ??
        settlements.lastAmountOutRaw;
      return {
        statusCode: 200,
        json: {
          id: body.id ?? 1,
          jsonrpc: '2.0',
          result: {
            transactionHash: hash,
            transactionIndex: '0x0',
            blockNumber: MONAD_BLOCK_NUMBER,
            blockHash: MONAD_BLOCK_HASH,
            from: RELAY_SOLVER_ADDRESS,
            to: MAINNET_USDC_ADDRESS,
            cumulativeGasUsed: '0x94670',
            gasUsed: '0x94670',
            effectiveGasPrice: '0x3b9aca00',
            contractAddress: null,
            logs: [
              {
                address: MAINNET_USDC_ADDRESS,
                topics: [
                  ERC20_TRANSFER_EVENT_TOPIC,
                  pad(RELAY_SOLVER_ADDRESS, { size: 32 }),
                  pad(DEFAULT_FIXTURE_ACCOUNT_LOWERCASE as Hex, { size: 32 }),
                ],
                data: pad(toHex(amount), { size: 32 }),
                blockNumber: MONAD_BLOCK_NUMBER,
                transactionHash: hash,
                transactionIndex: '0x0',
                logIndex: '0x0',
                removed: false,
              },
            ],
            status: '0x1',
            logsBloom: `0x${'0'.repeat(512)}`,
          },
        },
      };
    });

  const settlementHashForRequest = (url: string): Hex => {
    const requestId = new URL(url).searchParams.get('requestId') ?? '';
    return (
      settlements.hashByRequestId.get(requestId.toLowerCase()) ??
      MONAD_SETTLEMENT_HASH
    );
  };

  await server
    .forPost(/monad-mainnet\.infura\.io/u)
    .always()
    .thenCallback(async (request) => {
      const body = (await request.body.getJson()) as
        | Record<string, unknown>
        | Record<string, unknown>[];
      const resolve = (single: Record<string, unknown>) => ({
        id: single?.id ?? 1,
        jsonrpc: '2.0',
        result: resolveMonadRpcResult(single, settlements),
      });
      return {
        statusCode: 200,
        json: Array.isArray(body) ? body.map(resolve) : resolve(body),
      };
    });

  const mainnetSentinelNetwork = {
    name: 'Mainnet',
    group: 'ethereum',
    chainID: 1,
    nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
    network: 'ethereum-mainnet',
    explorer: 'https://etherscan.io',
    confirmations: true,
    smartTransactions: false,
    relayTransactions: false,
    hidden: false,
    sendBundle: false,
  };

  const monadSentinelNetwork = {
    name: 'Monad Mainnet',
    group: 'monad',
    chainID: MONAD_CHAIN_ID_DECIMAL,
    nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 },
    network: 'monad-mainnet',
    explorer: 'https://monadscan.com/',
    confirmations: true,
    // The 7702 publish hook refuses the sponsored vault batch unless
    // Sentinel lists relay signers for this chain.
    cubistSigners: ['0x1111111111111111111111111111111111111111'],
    smartTransactions: false,
    relayTransactions: true,
    hidden: false,
    sendBundle: false,
  };

  await server
    .forGet(`${TX_SENTINEL_URL}/networks`)
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        '1': mainnetSentinelNetwork,
        [String(MONAD_CHAIN_ID_DECIMAL)]: monadSentinelNetwork,
      },
    }));

  // Per-chain flags (relay support, signers) are read from each network's
  // own `/network` endpoint.
  for (const [sentinelUrl, network] of [
    [TX_SENTINEL_URL, mainnetSentinelNetwork],
    [MONAD_TX_SENTINEL_URL, monadSentinelNetwork],
  ] as const) {
    await txSentinelNetwork
      .rule(server, { baseUrl: sentinelUrl })
      .always()
      .thenCallback(() => ({ statusCode: 200, json: network }));
  }

  for (const sentinelUrl of [TX_SENTINEL_URL, MONAD_TX_SENTINEL_URL]) {
    await server
      .forPost(new RegExp(`^${sentinelUrl.replace(/\./gu, '\\.')}/?$`, 'u'))
      .always()
      .thenCallback(async (request) => {
        const body = (await request.body.getJson()) as Record<string, unknown>;
        return { statusCode: 200, json: resolveSentinelRpcResponse(body) };
      });
  }

  await server
    .forGet(
      `${MONAD_TX_SENTINEL_URL}/smart-transactions/${SENTINEL_RELAY_UUID}`,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        transactions: [{ hash: MONAD_SETTLEMENT_HASH, status: 'VALIDATED' }],
      },
    }));

  for (const statusUrl of [
    `${RELAY_API_BASE_URL}/intents/status/v3`,
    `${RELAY_API_BASE_URL}/intents/status`,
  ]) {
    await server
      .forGet(statusUrl)
      .always()
      .thenCallback((request) => {
        const settlementHash = settlementHashForRequest(request.url);
        return {
          statusCode: 200,
          json: {
            status: 'success',
            inTxHashes: [settlementHash],
            txHashes: [settlementHash],
            originChainId: 1,
            destinationChainId: MONAD_CHAIN_ID_DECIMAL,
            updatedAt: Date.now(),
          },
        };
      });
  }
  await server
    .forGet(/intents\.(uat-)?api\.cx\.metamask\.io\/relay\/intents\/status/u)
    .always()
    .thenCallback((request) => {
      const settlementHash = settlementHashForRequest(request.url);
      return {
        statusCode: 200,
        json: {
          status: 'success',
          inTxHashes: [settlementHash],
          txHashes: [settlementHash],
        },
      };
    });
}

function buildRelayCurrency(
  chainId: number,
  address: Hex,
  symbol: string,
  decimals: number,
) {
  return {
    chainId,
    address,
    symbol,
    name: symbol,
    decimals,
    metadata: { logoURI: '', verified: true },
  };
}

function formatRawAmount(amountRaw: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = amountRaw / base;
  const fraction = (amountRaw % base)
    .toString()
    .padStart(decimals, '0')
    .replace(/0+$/u, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

/**
 * Builds a Relay quote for `originCurrency` → Monad mUSD at the mocked USD
 * prices. The single "deposit" step is a real Mainnet transaction (an ERC-20
 * transfer or native send to the Relay solver) that Anvil mines, so the
 * source leg confirms on-chain exactly as it would against Relay.
 *
 * @param body - Relay `/quote` request body.
 * @returns The quote payload and the raw mUSD output it promises.
 */
function buildRelayQuote(body: RelayQuoteRequestBody): {
  quote: Record<string, unknown>;
  amountOutRaw: bigint;
  requestId: Hex;
  settlementHash: Hex;
  settlesOnMainnet: boolean;
} {
  const originCurrency = (body.originCurrency ?? '').toLowerCase();
  // A withdraw quotes Monad mUSD into the receive token (Mainnet USDC by
  // default); a deposit quotes a Mainnet token into Monad mUSD.
  const isMusdSource = originCurrency === MUSD_MONAD_ADDRESS.toLowerCase();
  const isNativeSource = originCurrency === NATIVE_TOKEN_ADDRESS;
  let sourceDecimals = 6;
  let sourcePrice = USDC_USD_PRICE;
  let sourceAddress: Hex = MAINNET_USDC_ADDRESS;
  let sourceSymbol = 'USDC';
  if (isMusdSource) {
    sourcePrice = MUSD_USD_PRICE;
    sourceAddress = MUSD_MONAD_ADDRESS;
    sourceSymbol = 'mUSD';
  } else if (isNativeSource) {
    sourceDecimals = 18;
    sourcePrice = ETH_USD_PRICE;
    sourceAddress = NATIVE_TOKEN_ADDRESS;
    sourceSymbol = 'ETH';
  }
  const sourceChainId = isMusdSource ? MONAD_CHAIN_ID_DECIMAL : 1;
  // The Money Account cannot sign a plain transaction, so its quotes must be
  // Relay execute quotes. Deposits keep the plain step that Anvil mines.
  const isExecute = isMusdSource && Boolean(body.metamask?.executeVersion);
  const user = (body.user ??
    (isMusdSource
      ? MONEY_ACCOUNT_ADDRESS
      : DEFAULT_FIXTURE_ACCOUNT_LOWERCASE)) as Hex;
  const recipient = (body.recipient ??
    (isMusdSource
      ? DEFAULT_FIXTURE_ACCOUNT_LOWERCASE
      : MONEY_ACCOUNT_ADDRESS)) as Hex;

  let amountInRaw = 0n;
  try {
    amountInRaw = BigInt(body.amount ?? '0');
  } catch {
    amountInRaw = 0n;
  }
  // amountUsd = amountIn / 10^sourceDecimals * price, kept in raw mUSD (6dp).
  const amountOutRaw =
    (amountInRaw * BigInt(sourcePrice) * 10n ** 6n) /
    10n ** BigInt(sourceDecimals);
  const amountUsd = formatRawAmount(amountOutRaw, 6);
  // One request id (and Monad settlement hash) per quoted output, so the
  // status and receipt mocks can answer for the quote that was confirmed.
  const requestId = keccak256(pad(toHex(amountOutRaw), { size: 32 }));
  const settlementHash = keccak256(requestId);

  const currencyIn = {
    currency: buildRelayCurrency(
      sourceChainId,
      sourceAddress,
      sourceSymbol,
      sourceDecimals,
    ),
    amount: amountInRaw.toString(),
    amountFormatted: formatRawAmount(amountInRaw, sourceDecimals),
    amountUsd,
    minimumAmount: amountInRaw.toString(),
  };
  const currencyOut = {
    currency: isMusdSource
      ? buildRelayCurrency(1, MAINNET_USDC_ADDRESS, 'USDC', 6)
      : buildRelayCurrency(
          MONAD_CHAIN_ID_DECIMAL,
          MUSD_MONAD_ADDRESS,
          'mUSD',
          6,
        ),
    amount: amountOutRaw.toString(),
    amountFormatted: amountUsd,
    amountUsd,
    minimumAmount: amountOutRaw.toString(),
  };
  const zeroFee = {
    currency: buildRelayCurrency(1, NATIVE_TOKEN_ADDRESS, 'ETH', 18),
    amount: '0',
    amountFormatted: '0.0',
    amountUsd: '0',
    minimumAmount: '0',
  };
  // The solver account and its token balances don't exist on the local node,
  // so these deposits pay Amsterdam's state-creation gas costs.
  const stepData = isNativeSource
    ? {
        from: user,
        to: RELAY_SOLVER_ADDRESS,
        data: '0x',
        value: amountInRaw.toString(),
        chainId: 1,
        gas: '250000',
        maxFeePerGas: '3000000000',
        maxPriorityFeePerGas: '1500000000',
      }
    : {
        from: user,
        to: isMusdSource ? MUSD_MONAD_ADDRESS : MAINNET_USDC_ADDRESS,
        data: encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'transfer',
          args: [RELAY_SOLVER_ADDRESS, amountInRaw],
        }),
        value: '0',
        chainId: sourceChainId,
        gas: '200000',
        maxFeePerGas: '3000000000',
        maxPriorityFeePerGas: '1500000000',
      };

  return {
    amountOutRaw,
    requestId,
    settlementHash,
    settlesOnMainnet: isMusdSource,
    quote: {
      ...(isExecute
        ? { metamask: { isExecute: true, signature: RELAY_EXECUTE_SIGNATURE } }
        : {}),
      steps: [
        {
          id: 'deposit',
          action: 'Confirm transaction in your wallet',
          description: 'Depositing funds to the relayer to execute the swap',
          kind: 'transaction',
          requestId,
          depositAddress: RELAY_SOLVER_ADDRESS,
          items: [
            {
              status: 'incomplete',
              data: stepData,
              check: {
                endpoint: `/intents/status/v3?requestId=${requestId}`,
                method: 'GET',
              },
            },
          ],
        },
      ],
      fees: {
        gas: zeroFee,
        relayer: zeroFee,
        relayerGas: zeroFee,
        relayerService: zeroFee,
        app: zeroFee,
        subsidized: zeroFee,
      },
      details: {
        operation: 'swap',
        sender: user,
        recipient,
        currencyIn,
        currencyOut,
        refundCurrency: currencyIn,
        totalImpact: { usd: '0', percent: '0' },
        swapImpact: { usd: '0', percent: '0' },
        rate: String(sourcePrice),
        slippageTolerance: {
          origin: { usd: '0', value: '0', percent: '0.00' },
          destination: { usd: '0', value: '0', percent: '0.00' },
        },
        timeEstimate: 15,
        userBalance: '0',
        isFixedRate: true,
        route: [
          {
            action: 'send',
            currency: currencyIn.currency,
            amount: currencyIn.amount,
            amountUsd,
          },
          {
            action: 'receive',
            currency: currencyOut.currency,
            amount: currencyOut.amount,
            amountUsd,
          },
        ],
      },
    },
  };
}

/**
 * Registers the Relay quote and execute mocks. Records each served quote's request id,
 * settlement hash and mUSD output so the settlement mocks report the amount
 * the confirmed quote promised.
 *
 * @param server - Mockttp server.
 * @param settlements - Quote → settlement bookkeeping to fill.
 */
async function mockRelayQuote(
  server: Mockttp,
  settlements: RelaySettlements,
): Promise<void> {
  const handler = async (request: {
    body: { getJson: () => Promise<unknown> };
  }) => {
    const body =
      ((await request.body.getJson()) as RelayQuoteRequestBody | undefined) ??
      {};
    if (!body.amount || body.amount === '0') {
      return { statusCode: 400, json: { message: 'Amount is required' } };
    }
    const { quote, amountOutRaw, requestId, settlementHash, settlesOnMainnet } =
      buildRelayQuote(body);
    settlements.hashByRequestId.set(requestId.toLowerCase(), settlementHash);
    settlements.amountByHash.set(settlementHash.toLowerCase(), amountOutRaw);
    settlements.lastAmountOutRaw = amountOutRaw;
    if (settlesOnMainnet) {
      settlements.mainnetHashes.add(settlementHash.toLowerCase());
    }
    return { statusCode: 200, json: quote };
  };

  await server
    .forPost(`${RELAY_API_BASE_URL}/quote`)
    .always()
    .thenCallback(handler);
  await server
    .forPost(/intents\.(uat-)?api\.cx\.metamask\.io\/relay\/quote/u)
    .always()
    .thenCallback(handler);

  // Echo the quote's request id so the status mocks resolve its settlement.
  await server
    .forPost(/intents\.(uat-)?api\.cx\.metamask\.io\/relay\/execute/u)
    .always()
    .thenCallback(async (request) => {
      const body = ((await request.body.getJson()) ??
        {}) as RelayExecuteRequestBody;
      return { statusCode: 200, json: { requestId: body.requestId } };
    });
}

/**
 * All network mocks for the Money Account deposit E2E flows.
 *
 * @param server - Mockttp server.
 * @param options - Mock options.
 * @param options.remoteFlagOverrides - Extra `/v1/flags` overrides.
 */
export async function mockMoneyAccountDeposit(
  server: Mockttp,
  {
    remoteFlagOverrides = {},
  }: { remoteFlagOverrides?: Record<string, Json> } = {},
): Promise<void> {
  const settlements = createRelaySettlements();

  await mockMoneyAccountDepositFlags(server, remoteFlagOverrides);
  await mockPriceApis(server);
  await mockGasApis(server);
  await mockRelayQuote(server, settlements);
  await mockMainnetUsdcBalance(server);
  await mockDepositSettlement(server, settlements);
}
