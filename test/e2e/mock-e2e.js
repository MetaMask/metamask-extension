const fs = require('fs');
const path = require('path');
const { escapeRegExp } = require('lodash');
const { RulePriority } = require('mockttp');

const {
  ACCOUNTS_PROD_API_BASE_URL,
} = require('../../shared/constants/accounts');
const { REWARDS_API_URL } = require('../../shared/constants/rewards');
const {
  GAS_API_BASE_URL,
  SWAPS_API_V2_BASE_URL,
  TOKEN_API_BASE_URL,
} = require('../../shared/constants/swaps');
const {
  DEFAULT_FIXTURE_ACCOUNT_LOWERCASE,
  DEFAULT_BTC_CONVERSION_RATE,
  LOCAL_NODE_ACCOUNT,
} = require('./constants');
const { SECURITY_ALERTS_PROD_API_BASE_URL } = require('./tests/ppom/constants');
const { SOLANA_WS_PORT } = require('./websocket/solana-mocks');
const {
  ACCOUNT_ACTIVITY_WS_PORT,
} = require('./websocket/account-activity-mocks');
const { PERPS_WS_PORT } = require('./websocket/perps-mocks');

const { ALLOWLISTED_URLS } = require('./mock-e2e-allowlist');
const {
  v6AccountsApiBalancesJson,
} = require('./helpers/accounts-api-v6-balances');
const {
  getProductionRemoteFlagApiResponse,
} = require('./feature-flags/feature-flag-registry');
const {
  setupSnapRegistryMocks,
} = require('./mock-response-data/snaps/snap-registry-mocks');

const DEFAULT_ETH_USD_PRICE = 3010;

const CDN_CONFIG_PATH = 'test/e2e/mock-cdn/cdn-config.txt';
const CDN_STALE_DIFF_PATH = 'test/e2e/mock-cdn/cdn-stale-diff.txt';
const CDN_STALE_PATH = 'test/e2e/mock-cdn/cdn-stale.txt';
const PPOM_VERSION_PATH = 'test/e2e/mock-cdn/ppom-version.json';
const PPOM_VERSION_HEADERS_PATH = 'test/e2e/mock-cdn/ppom-version-headers.json';

const CDN_CONFIG_RES_HEADERS_PATH =
  'test/e2e/mock-cdn/cdn-config-res-headers.json';
const CDN_STALE_DIFF_RES_HEADERS_PATH =
  'test/e2e/mock-cdn/cdn-stale-diff-res-headers.json';
const CDN_STALE_RES_HEADERS_PATH =
  'test/e2e/mock-cdn/cdn-stale-res-headers.json';

const ACCOUNTS_API_TOKENS_PATH =
  'test/e2e/mock-response-data/accounts-api-tokens.json';
const AGGREGATOR_METADATA_PATH =
  'test/e2e/mock-response-data/aggregator-metadata.json';
const CHAIN_ID_NETWORKS_PATH =
  'test/e2e/mock-response-data/chain-id-network-chains.json';
const CLIENT_SIDE_DETECTION_BLOCKLIST_PATH =
  'test/e2e/mock-response-data/client-side-detection-blocklist.json';
const ON_RAMP_CONTENT_PATH = 'test/e2e/mock-response-data/on-ramp-content.json';
const TEST_DAPP_STYLES_1_PATH =
  'test/e2e/mock-response-data/test-dapp-styles-1.txt';
const TEST_DAPP_STYLES_2_PATH =
  'test/e2e/mock-response-data/test-dapp-styles-2.txt';
const TOKEN_BLOCKLIST_PATH = 'test/e2e/mock-response-data/token-blocklist.json';

const snapsExecutionEnvBasePath = path.dirname(
  require.resolve('@metamask/snaps-execution-environments/package.json'),
);
const snapsExecutionEnvHtmlPath = path.join(
  snapsExecutionEnvBasePath,
  'dist',
  'webpack',
  'iframe',
  'index.html',
);
const snapsExecutionEnvHtml = fs.readFileSync(
  snapsExecutionEnvHtmlPath,
  'utf-8',
);

const snapsExecutionEnvJsPath = path.join(
  snapsExecutionEnvBasePath,
  'dist',
  'webpack',
  'iframe',
  'bundle.js',
);
const snapsExecutionEnvJs = fs.readFileSync(snapsExecutionEnvJsPath, 'utf-8');

const blocklistedHosts = [
  'arbitrum-mainnet.infura.io',
  'avalanche-mainnet.infura.io',
  'bsc-dataseed.binance.org',
  'bsc-mainnet.infura.io',
  'carrot.megaeth.com',
  'linea-mainnet.infura.io',
  'linea-sepolia.infura.io',
  'mainnet.infura.io',
  'optimism-mainnet.infura.io',
  'polygon-mainnet.infura.io',
  'sei-mainnet.infura.io',
  'sepolia.infura.io',
  'testnet-rpc.monad.xyz',
  'monad-mainnet.infura.io',
];
const {
  mockEmptyStalelistAndHotlist,
} = require('./tests/phishing-controller/mocks');
const { mockIdentityServices } = require('./tests/identity/mocks');
const {
  MockttpNotificationTriggerServer,
} = require('./helpers/notifications/mock-notification-trigger-server');

const emptyHtmlPage = () => `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>E2E Test Page</title>
    <link rel="icon" href="data:image/png;base64,iVBORw0KGgo=">
  </head>
  <body data-testid="empty-page-body">
    Empty page by MetaMask
  </body>
</html>`;

const BITCOIN_DISCOVERY_BLOCKS = [
  {
    id: '00000000000000000001d3a19bc9dbde9d1d26b25aa49269b575282bb6d74409',
    height: 932936,
    version: 1073676288,
    timestamp: 1768825157,
    tx_count: 1104,
    size: 2006326,
    weight: 3993304,
    merkle_root:
      '68b04e69caac6a24c585e8a357fd9a5de8b084bda8b043690efaafcd11343c2a',
    previousblockhash:
      '000000000000000000013d73c3bd23225714f2fd8b801ed076818f2971897748',
    mediantime: 1768823212,
    nonce: 1426240500,
    bits: 386001906,
    difficulty: 146472570619930.78,
  },
];

const BITCOIN_DISCOVERY_CHAIN_TIP_HASH =
  '00000000000000000001d3a19bc9dbde9d1d26b25aa49269b575282bb6d74409';

// The canonical Bitcoin mainnet genesis block hash (height 0). The snap fetches
// `/block-height/0` and verifies it against this known value during discovery.
const BITCOIN_MAINNET_GENESIS_HASH =
  '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';

const BITCOIN_DISCOVERY_FEE_ESTIMATES = {
  1: 1,
  2: 1,
  3: 1,
  6: 1,
  144: 1,
};

// The canonical Solana mainnet genesis hash. `getGenesisHash` is the network
// identity check the Solana snap runs during discovery — like Bitcoin's
// `/block-height/0`, returning any other value makes the snap reject the network.
const SOLANA_MAINNET_GENESIS_HASH =
  '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';

const SOLANA_RPC_CONTEXT = { apiVersion: '2.0.18', slot: 308460925 };

// Well-formed empty/identity results for every JSON-RPC method the Solana snap
// calls during account discovery. Mirrors the shapes in
// `test/e2e/tests/solana/common-solana.ts`. Returning these (instead of letting
// the requests fall through to the empty-200 catch-all) lets discovery resolve
// to "no extra accounts" in a single pass instead of a retry storm.
const SOLANA_DISCOVERY_RPC_RESULTS = {
  getGenesisHash: SOLANA_MAINNET_GENESIS_HASH,
  getHealth: 'ok',
  getVersion: { 'solana-core': '2.0.18', 'feature-set': 3271415109 },
  getSlot: SOLANA_RPC_CONTEXT.slot,
  getBalance: { context: SOLANA_RPC_CONTEXT, value: 0 },
  getAccountInfo: { context: SOLANA_RPC_CONTEXT, value: null },
  getMultipleAccounts: { context: SOLANA_RPC_CONTEXT, value: [] },
  getProgramAccounts: [],
  getTokenAccountsByOwner: { context: SOLANA_RPC_CONTEXT, value: [] },
  getTokenAccountBalance: {
    context: SOLANA_RPC_CONTEXT,
    value: { amount: '0', decimals: 9, uiAmount: null, uiAmountString: '0' },
  },
  getLatestBlockhash: {
    context: SOLANA_RPC_CONTEXT,
    value: {
      blockhash: '6E9FiVcuvavWyKTfYC7N9ezJWkNgJVQsroDTHvqApncg',
      lastValidBlockHeight: 341034515,
    },
  },
  getMinimumBalanceForRentExemption: 890880,
  getFeeForMessage: { context: SOLANA_RPC_CONTEXT, value: 5000 },
  getEpochInfo: {
    absoluteSlot: 308460925,
    blockHeight: 286665030,
    epoch: 762,
    slotIndex: 156925,
    slotsInEpoch: 432000,
    transactionCount: 386021115957,
  },
};

// Every host the Tron snap sends provider requests to: mainnet via Infura or
// TronGrid, plus the Shasta/Nile testnets (current `*.api.trongrid.io` and
// legacy `*.trongrid.io` hostnames).
const TRON_PROVIDER_HOSTS =
  'https:\\/\\/(?:tron-mainnet\\.infura\\.io\\/v3\\/[^/]+|(?:api|shasta\\.api|nile\\.api|shasta|nile)\\.trongrid\\.io)';

// TronGrid account endpoints polled during discovery and the snap's account
// sync cronjob. Group 1 is the base58 address, group 2 the list-endpoint
// suffix (`/transactions`, `/transactions/trc20`, or `/trc20/balance`).
const TRON_ACCOUNT_URL_RE = new RegExp(
  `^${TRON_PROVIDER_HOSTS}\\/v1\\/accounts\\/([A-Za-z0-9]{20,})(\\/transactions(?:\\/trc20)?|\\/trc20\\/balance)?(\\?.*)?$`,
  'u',
);

// The JSON-RPC endpoint TronWeb hits when initialising a network provider.
const TRON_JSONRPC_URL_RE = new RegExp(
  `^${TRON_PROVIDER_HOSTS}\\/jsonrpc$`,
  'u',
);

// EIP-1559 gas estimates served for every chain. Tests that predict on-chain
// costs (e.g. bridge quote fees) derive them from these values, so keep them in
// sync rather than duplicating the numbers.
const MOCK_SUGGESTED_GAS_FEES = {
  low: {
    suggestedMaxPriorityFeePerGas: '1',
    suggestedMaxFeePerGas: '20.44436136',
    minWaitTimeEstimate: 15000,
    maxWaitTimeEstimate: 30000,
  },
  medium: {
    suggestedMaxPriorityFeePerGas: '1.5',
    suggestedMaxFeePerGas: '25.80554517',
    minWaitTimeEstimate: 15000,
    maxWaitTimeEstimate: 45000,
  },
  high: {
    suggestedMaxPriorityFeePerGas: '2',
    suggestedMaxFeePerGas: '27.277766977',
    minWaitTimeEstimate: 15000,
    maxWaitTimeEstimate: 60000,
  },
  estimatedBaseFee: '19.444436136',
  networkCongestion: 0.14685,
  latestPriorityFeeRange: ['0.378818859', '6.555563864'],
  historicalPriorityFeeRange: ['0.1', '248.262969261'],
  historicalBaseFeeRange: ['14.146999781', '28.825256275'],
  priorityFeeTrend: 'down',
  baseFeeTrend: 'up',
};

// Zero-balance TronGrid account, mirroring the shape produced by
// `createTronGridAccountResponse` in `test/e2e/seeder/tron/assets.ts`, which
// the snap's response validation is known to accept.
const tronEmptyAccountResponse = (address) => ({
  data: [
    {
      address,
      assetV2: [],
      balance: 0,
      free_asset_net_usageV2: [],
      frozenV2: [],
      trc20: [],
    },
  ],
  success: true,
  meta: { at: Date.now(), page_size: 1 },
});

const tronEmptyListResponse = () => ({
  data: [],
  success: true,
  meta: { at: Date.now(), page_size: 0 },
});

/**
 * Registers default non-EVM discovery mocks for the shared E2E environment.
 *
 * These handlers keep Bitcoin esplora discovery, Solana signature lookups, and
 * Tron account polling from falling through to the generic empty-200
 * catch-all, which otherwise causes provider retries and slow non-EVM icon
 * rendering in multichain flows.
 *
 * @param {Mockttp} server - The mock server used for E2E network mocks.
 * @returns {Promise<void>}
 */
async function setupDefaultNonEvmDiscoveryMocks(server) {
  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/blocks$/u,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: BITCOIN_DISCOVERY_BLOCKS,
    }));

  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/blocks\/tip\/height$/u,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      body: String(BITCOIN_DISCOVERY_BLOCKS[0].height),
    }));

  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/blocks\/tip\/hash$/u,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      body: BITCOIN_DISCOVERY_CHAIN_TIP_HASH,
    }));

  // The Bitcoin snap fetches `/block-height/0` and verifies the genesis hash
  // before deriving accounts — a network-identity check not covered by the
  // discovery mocks above (#43817) nor by the Solana-scoped completion work
  // (#43961/#43958), so this handler stays. Unmocked, the request falls to the
  // empty-200 catch-all, whose malformed body retry-storms discovery and
  // delays the non-EVM account icons past the default wait. Height 0 must
  // return the real genesis hash: the snap's chain check rejects a tip hash
  // there and crashes account creation.
  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/block-height\/(?<height>\d+)$/u,
    )
    .always()
    .thenCallback((request) => {
      const height = request.url.match(/block-height\/(?<h>\d+)/u)?.groups?.h;
      return {
        statusCode: 200,
        body:
          height === '0'
            ? BITCOIN_MAINNET_GENESIS_HASH
            : BITCOIN_DISCOVERY_CHAIN_TIP_HASH,
      };
    });

  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/scripthash\/[0-9a-f]{64}\/txs$/u,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: [],
    }));

  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/scripthash\/[0-9a-f]{64}\/utxo$/u,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: [],
    }));

  await server
    .forGet(
      /^https:\/\/bitcoin-mainnet\.infura\.io\/v3\/[a-f0-9]{32}\/esplora\/fee-estimates$/u,
    )
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: BITCOIN_DISCOVERY_FEE_ESTIMATES,
    }));

  await server
    .forPost(/^https:\/\/solana-(mainnet|devnet)\.infura\.io\/v3\/.*/u)
    .withBodyIncluding('getSignaturesForAddress')
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        id: '1337',
        jsonrpc: '2.0',
        result: [],
      },
    }));

  // The Solana snap calls many more JSON-RPC methods than `getSignaturesForAddress`
  // during discovery (balance, account info, blockhash, the `getGenesisHash`
  // network check, …). Mock each with a well-formed empty/identity result so the
  // request doesn't fall through to the empty-200 catch-all and trigger a retry
  // storm. Registered at FALLBACK priority: mockttp always prefers a matching
  // DEFAULT-priority rule (`.always()` rules included), so test-specific mocks
  // that need richer Solana responses (e.g. the solana-wallet-standard specs)
  // take precedence, and these defaults only answer methods no spec mocked.
  // They still beat the empty-200 catch-all, which is also FALLBACK priority
  // but loses to these rules within the set (`.always()` wins the first pass).
  for (const [method, result] of Object.entries(SOLANA_DISCOVERY_RPC_RESULTS)) {
    await server
      .forPost(/^https:\/\/solana-(mainnet|devnet)\.infura\.io\/v3\/.*/u)
      .withJsonBodyIncluding({ method })
      .asPriority(RulePriority.FALLBACK)
      .always()
      .thenCallback(async (request) => {
        const body = await request.body.getJson();
        return {
          statusCode: 200,
          json: { id: body?.id ?? '1337', jsonrpc: '2.0', result },
        };
      });
  }

  // The Tron snap (preinstalled, v3+) polls TronGrid account state during
  // BIP44 discovery and its 60-second sync cronjob, and TronWeb POSTs to
  // `/jsonrpc` when initialising the Shasta/Nile testnet providers. None of
  // these had shared mocks, so in flows without Tron-specific mocks (e.g. the
  // benchmarks) every call fell to the empty-200 catch-all and retry-stormed
  // the snap's service policy. Registered at FALLBACK priority like the
  // Solana defaults above so Tron-specific spec mocks take precedence.
  await server
    .forGet(TRON_ACCOUNT_URL_RE)
    .asPriority(RulePriority.FALLBACK)
    .always()
    .thenCallback((request) => {
      const match = request.url.match(TRON_ACCOUNT_URL_RE);
      const address = match?.[1] ?? '';
      const isListEndpoint = Boolean(match?.[2]);
      return {
        statusCode: 200,
        json: isListEndpoint
          ? tronEmptyListResponse()
          : tronEmptyAccountResponse(address),
      };
    });

  await server
    .forPost(TRON_JSONRPC_URL_RE)
    .asPriority(RulePriority.FALLBACK)
    .always()
    .thenCallback(async (request) => {
      const body = await request.body.getJson();
      return {
        statusCode: 200,
        json: { jsonrpc: '2.0', id: body?.id ?? 1, result: null },
      };
    });
}

/**
 * The browser makes requests to domains within its own namespace for
 * functionality specific to the browser. For example when running E2E tests in
 * firefox the act of adding the extension from the firefox settins triggers
 * a series of requests to various mozilla.net or mozilla.com domains. These
 * are not requests that the extension itself makes.
 */
/**
 * `SENTRY_DSN_PERFORMANCE` envelope endpoint. Only targeted when the `ci`
 * manifest flag is enabled, so it is CI test infrastructure, not user traffic.
 */
const SENTRY_PERFORMANCE_ENVELOPE_URL =
  'https://sentry.io/api/4510302346608640/envelope/';

const browserAPIRequestDomains =
  /^.*\.(googleapis\.com|google\.com|mozilla\.net|mozilla\.com|mozilla\.org|gvt1\.com)$/iu;

/**
 * Some third-party providers might use random URLs that we don't want to track
 * in the privacy report "in clear". We identify those private hosts with a
 * `pattern` regexp and replace the original host by a more generic one (`host`).
 * For example, "my-secret-host.provider.com" could be denoted as "*.provider.com" in
 * the privacy report. This would prevent disclosing the "my-secret-host" subdomain
 * in this case.
 */
const privateHostMatchers = [
  // { pattern: RegExp, host: string }
  { pattern: /^.*\.btc.*\.quiknode\.pro$/iu, host: '*.btc*.quiknode.pro' },
  {
    pattern: /^.*-solana.*-.*\.mainnet\.rpcpool\.com/iu,
    host: '*solana*.mainnet.rpcpool.com',
  },
];

/** Well above TokenDataSource's default ERC-20 occurrence floor of 3. */
const TOKEN_METADATA_OCCURRENCES = 100;

const WELL_KNOWN_MAINNET_ERC20_ASSETS = [
  {
    assetId: 'eip155:1/erc20:0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    name: 'Wrapped Ether',
    symbol: 'WETH',
    decimals: 18,
  },
  {
    assetId: 'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    name: 'USD Coin',
    symbol: 'USDC',
    decimals: 6,
  },
  {
    assetId: 'eip155:1/erc20:0xdAC17F958D2ee523a2206206994597C13D831ec7',
    name: 'Tether USD',
    symbol: 'USDT',
    decimals: 6,
  },
  {
    assetId: 'eip155:1/erc20:0x6B175474E89094C44Da98b954EedeAC495271d0F',
    name: 'Dai Stablecoin',
    symbol: 'DAI',
    decimals: 18,
  },
];

/**
 * Default Tokens / Token API metadata for natives and well-known ERC-20s.
 *
 * ERC-20s include `occurrences` so TokenDataSource's spam filter (core 15)
 * does not drop them when `includeOccurrences=true`.
 *
 * @param {string} assetIds - Concatenated `assetIds` query values.
 * @returns {object[]}
 */
function getWellKnownTokenAssetMetadata(assetIds) {
  const results = [];
  const includesAssetId = (assetId) =>
    assetIds.includes(assetId) || assetIds.includes(assetId.toLowerCase());

  if (assetIds.includes('eip155:1/slip44:60')) {
    results.push({
      assetId: 'eip155:1/slip44:60',
      name: 'Ethereum',
      symbol: 'ETH',
      decimals: 18,
    });
  }

  if (
    assetIds.includes('eip155:11155111/slip44:60') ||
    assetIds.includes('eip155:11155111')
  ) {
    results.push({
      assetId: 'eip155:11155111/slip44:60',
      name: 'Sepolia Ether',
      symbol: 'SepoliaETH',
      decimals: 18,
    });
  }

  if (
    assetIds.includes(
      'eip155:11155111/erc20:0x0000000000000000000000000000000000000000',
    )
  ) {
    results.push({
      assetId:
        'eip155:11155111/erc20:0x0000000000000000000000000000000000000000',
      name: 'Sepolia Ether',
      symbol: 'SepoliaETH',
      decimals: 18,
    });
  }

  // Chain 1337 uses slip44:1 per nativeAssetIdentifiers in the fixture.
  // Support both slip44:1 and slip44:60 requests for backward compat.
  if (
    assetIds.includes('eip155:1337/slip44:1') ||
    assetIds.includes('eip155:1337/slip44:60')
  ) {
    results.push({
      assetId: 'eip155:1337/slip44:1',
      name: 'Ethereum',
      symbol: 'ETH',
      decimals: 18,
    });
  }

  // Monad native is slip44:268435779 (not ETH slip44:60).
  if (
    assetIds.includes('eip155:143/slip44:268435779') ||
    assetIds.includes('eip155:143/slip44:60')
  ) {
    results.push({
      assetId: 'eip155:143/slip44:268435779',
      name: 'Monad',
      symbol: 'MON',
      decimals: 18,
    });
  }

  for (const token of WELL_KNOWN_MAINNET_ERC20_ASSETS) {
    if (includesAssetId(token.assetId)) {
      results.push({
        ...token,
        occurrences: TOKEN_METADATA_OCCURRENCES,
      });
    }
  }

  return results;
}

/**
 * Builds Accounts API v5/v6 multi-account balance rows for unified assets E2E.
 *
 * @param {object} req - Mockttp request.
 * @param {object} unifiedEvmAccountsApiBalances - withFixtures overrides.
 * @returns {object[]}
 */
function buildUnifiedEvmAccountsApiBalances(
  req,
  unifiedEvmAccountsApiBalances,
) {
  const url = new URL(req.url);
  const accountIdsParam = url.searchParams.get('accountIds') ?? '';
  const accountIds = accountIdsParam ? accountIdsParam.split(',') : [];

  const mainnetNativeOverride =
    typeof unifiedEvmAccountsApiBalances.mainnetNativeEthHuman === 'string'
      ? unifiedEvmAccountsApiBalances.mainnetNativeEthHuman
      : null;
  const localhostNativeOverride =
    typeof unifiedEvmAccountsApiBalances.localhostNativeEthHuman === 'string'
      ? unifiedEvmAccountsApiBalances.localhostNativeEthHuman
      : null;
  const defaultNativeOverride =
    typeof unifiedEvmAccountsApiBalances.nativeBalance === 'string'
      ? unifiedEvmAccountsApiBalances.nativeBalance
      : null;
  const mainnetAdditional = Array.isArray(
    unifiedEvmAccountsApiBalances.mainnetAdditionalBalances,
  )
    ? unifiedEvmAccountsApiBalances.mainnetAdditionalBalances
    : [];

  const balances = [];
  for (const id of accountIds) {
    const parts = id.split(':');
    if (parts[0] !== 'eip155' || parts.length < 3) {
      continue;
    }
    const chainRef = parts[1];
    const accountAddress = parts.slice(2).join(':').toLowerCase();
    const isKnownFundedTestAccount =
      accountAddress === DEFAULT_FIXTURE_ACCOUNT_LOWERCASE ||
      accountAddress === LOCAL_NODE_ACCOUNT.toLowerCase();
    // Seed known E2E accounts with 25 ETH; newly added accounts (e.g. hardware
    // wallets) start at zero unless overridden via unifiedEvmAccountsApiBalances.
    let nativeBalance = isKnownFundedTestAccount ? '25' : '0';
    if (defaultNativeOverride === '0' && !isKnownFundedTestAccount) {
      nativeBalance = '0';
    } else if (chainRef === '1' && mainnetNativeOverride !== null) {
      nativeBalance = mainnetNativeOverride;
    } else if (
      chainRef === '1337' &&
      localhostNativeOverride !== null &&
      isKnownFundedTestAccount
    ) {
      nativeBalance = localhostNativeOverride;
    } else if (defaultNativeOverride !== null) {
      nativeBalance = defaultNativeOverride;
    }

    // Native CAIP-19 slip44 must match AssetsController / nativeAssetIdentifiers.
    // Localhost (1337) uses slip44:1; Monad (143) uses slip44:268435779; others use 60 (ETH).
    let slip44 = '60';
    if (chainRef === '1337') {
      slip44 = '1';
    } else if (chainRef === '143') {
      slip44 = '268435779';
    }
    balances.push({
      accountId: id,
      assetId: `eip155:${chainRef}/slip44:${slip44}`,
      balance: nativeBalance,
    });

    if (chainRef === '1' && mainnetAdditional.length > 0) {
      for (const row of mainnetAdditional) {
        if (row?.assetId && row.balance !== undefined) {
          balances.push({
            accountId: id,
            assetId: row.assetId,
            balance: String(row.balance),
          });
        }
      }
    }
  }

  return balances;
}

/**
 * @typedef {import('mockttp').Mockttp} Mockttp
 * @typedef {import('mockttp').MockedEndpoint} MockedEndpoint
 */

/**
 * @typedef {object} SetupMockReturn
 * @property {MockedEndpoint} mockedEndpoint - If a testSpecificMock was provided, returns the mockedEndpoint
 * @property {() => string[]} getPrivacyReport - A function to get the current privacy report.
 */

/**
 * Setup E2E network mocks.
 *
 * @param {Mockttp} server - The mock server used for network mocks.
 * @param {(server: Mockttp) => Promise<MockedEndpoint[]>} testSpecificMock - A function for setting up test-specific network mocks
 * @param {object} options - Network mock options.
 * @param {string} options.chainId - The chain ID used by the default configured network.
 * @param {object | undefined} [options.unifiedEvmAccountsApiBalances] - Overrides default Accounts API v5 balances (assets-unify-state). See UnifiedEvmAccountsApiBalances typedef in helpers.js.
 * @returns {Promise<SetupMockReturn>}
 */
async function setupMocking(
  server,
  testSpecificMock,
  { chainId, unifiedEvmAccountsApiBalances = {} } = {},
) {
  let numNetworkReqs = 0;
  const privacyReport = new Set();
  // FALLBACK priority so that this catch-all only handles requests no other
  // DEFAULT-priority mock matches. This also lets other FALLBACK-priority
  // defaults (e.g. the Solana discovery mocks below) take precedence over the
  // catch-all while still yielding to test-specific and shared DEFAULT mocks.
  await server
    .forAnyRequest()
    .asPriority(RulePriority.FALLBACK)
    .thenPassThrough({
      beforeRequest: ({ headers: { host }, url }) => {
        if (!host || !url) {
          return {
            response: {
              statusCode: 200,
            },
          };
        }
        if (blocklistedHosts.includes(host)) {
          return {
            url: 'http://localhost:8545',
          };
        } else if (ALLOWLISTED_URLS.includes(url)) {
          // If the URL or the host is in the allowlist, we pass the request as it is, to the live server.
          return {};
        }
        return {
          // If the URL or the host is not in the allowlist nor blocklisted, we return a 200.
          response: {
            statusCode: 200,
          },
        };
      },
    });

  function getNetworkReport() {
    return { numNetworkReqs };
  }

  function clearNetworkReport() {
    numNetworkReqs = 0;
  }

  const mockedEndpoint = await testSpecificMock(server);
  // Mocks below this line can be overridden by test-specific mocks

  // Snaps execution ACL registry
  await setupSnapRegistryMocks(server);

  await setupDefaultNonEvmDiscoveryMocks(server);

  // remote feature flags — production-accurate defaults from the registry
  // FF will apply to all environments: rc, prod and dev
  await server
    .forGet('https://client-config.api.cx.metamask.io/v1/flags')
    .withQuery({
      client: 'extension',
      distribution: 'main',
    })
    .asPriority(RulePriority.FALLBACK)
    .thenCallback(() => {
      // E2E has no canonical profile id, so threshold flags stay unresolved
      // arrays and BackendWebSocketService treats them as off. Pin a boolean
      // here (not in production code). Tests can still override this mock.
      const flags = getProductionRemoteFlagApiResponse().map((entry) => {
        if (
          entry &&
          typeof entry === 'object' &&
          'backendWebSocketConnection' in entry
        ) {
          return { backendWebSocketConnection: true };
        }
        return entry;
      });
      return {
        ok: true,
        statusCode: 200,
        json: flags,
      };
    });

  // Config registry: networks config (ConfigRegistryController polling) and
  // events config (AnalyticsController event-purpose classification, added in
  // config-registry-controller 5.0.0). Without these mocks the unmocked-host
  // catch-all returns a bare 200 with an empty body, which fails JSON parsing
  // and retries 4x per poll before surfacing as a Sentry capture.
  await server
    .forGet('https://client-config.api.cx.metamask.io/v1/config/networks')
    .asPriority(RulePriority.FALLBACK)
    .thenCallback(() => ({
      ok: true,
      statusCode: 200,
      json: { data: { version: '0', timestamp: 0, chains: [] } },
    }));
  await server
    .forGet('https://client-config.api.cx.metamask.io/v1/config/events-config')
    .asPriority(RulePriority.FALLBACK)
    .thenCallback(() => ({
      ok: true,
      statusCode: 200,
      json: {
        data: { schemaVersion: '0', version: '0', timestamp: 0, events: {} },
      },
    }));

  // Subscriptions Polling Get Subscriptions
  await server
    .forGet('https://subscription.api.cx.metamask.io/v1/subscriptions')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          subscriptions: [],
          trialedProducts: [],
        },
      };
    });

  // Subscriptions Eligibility
  await server
    .forGet(
      'https://subscription.api.cx.metamask.io/v1/subscriptions/eligibility',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            canSubscribe: false,
            canViewEntryModal: false,
            minBalanceUSD: 1000,
            product: 'shield',
            modalType: 'A',
            cohorts: [],
            assignedCohort: null,
            hasAssignedCohortExpired: null,
          },
        ],
      };
    });

  // Rewards API
  for (const rewardsApiUrl of [REWARDS_API_URL.UAT, REWARDS_API_URL.PRD]) {
    await server
      .forPost(`${rewardsApiUrl}/public/rewards/ois`)
      .thenCallback(() => {
        return { statusCode: 200, json: { ois: [], sids: [] } };
      });
  }

  // User Profile Lineage
  await server
    .forGet('https://authentication.api.cx.metamask.io/api/v2/profile/lineage')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          lineage: [
            {
              agent: 'mobile',
              metametrics_id: '0xdeadbeef',
              created_at: '2021-01-01',
              updated_at: '2021-01-01',
              counter: 1,
            },
          ],
          created_at: '2025-07-16T10:03:57Z',
          profile_id: '0deaba86-4b9d-4137-87d7-18bc5bf7708d',
        },
      };
    });

  // Chomp API service
  await server
    .forGet('https://chomp.api.cx.metamask.io/v1/chomp')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          auth: { message: '' },
          chains: {
            '0x8f': {
              autoDepositDelegate: '0x0000000000000000000000000000000000000001',
              protocol: {
                vedaProtocol: {
                  supportedTokens: [
                    {
                      tokenAddress:
                        '0x00000000000000000000000000000000000000aa',
                      tokenDecimals: 6,
                    },
                  ],
                  adapterAddress: '0x0000000000000000000000000000000000000002',
                  intentTypes: ['cash-deposit', 'cash-withdrawal'],
                },
              },
            },
          },
        },
      };
    });

  // Account link
  const accountLinkRegex =
    /^https:\/\/etherscan.io\/address\/0x[a-fA-F0-9]{40}$/u;
  await server.forGet(accountLinkRegex).thenCallback(() => {
    return {
      statusCode: 200,
      body: emptyHtmlPage(),
    };
  });

  // Token tracker link
  const tokenTrackerRegex =
    /^https:\/\/etherscan.io\/token\/0x[a-fA-F0-9]{40}$/u;
  await server.forGet(tokenTrackerRegex).thenCallback(() => {
    return {
      statusCode: 200,
      body: emptyHtmlPage(),
    };
  });

  // Explorer link
  const explorerLinkRegex = /^https:\/\/etherscan.io\/tx\/0x[a-fA-F0-9]{64}$/u;
  await server.forGet(explorerLinkRegex).thenCallback(() => {
    return {
      statusCode: 200,
      body: emptyHtmlPage(),
    };
  });

  await server
    .forPost(
      `${SECURITY_ALERTS_PROD_API_BASE_URL}/validate/0x${chainId.toString(16)}`,
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          block: 20733513,
          result_type: 'Benign',
          reason: '',
          description: '',
          features: [],
        },
      };
    });

  await server
    .forPost(`${SECURITY_ALERTS_PROD_API_BASE_URL}/address/evm/scan`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          result_type: 'Benign',
          label: '',
        },
      };
    });

  await server
    .forPost(
      'https://arbitrum-mainnet.infura.io/v3/00000000000000000000000000000000',
    )
    .withJsonBodyIncluding({
      method: 'eth_chainId',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          jsonrpc: '2.0',
          id: '1675864782845',
          result: '0xa4b1',
        },
      };
    });

  await server.forPost('https://api.segment.io/v1/batch').thenCallback(() => {
    return {
      statusCode: 200,
    };
  });

  await server
    .forPost('https://sentry.io/api/0000000/envelope/')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {},
      };
    });

  await server
    .forPost('https://sentry.io/api/0000000/store/')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {},
      };
    });

  // `SENTRY_DSN_PERFORMANCE`
  // Intercept with a canned 200 rather than passing through: tracing emits
  // hundreds of performance envelopes per test, and the real-network
  // round-trips starve startup, flake the non-EVM account render, and consume
  // the `metamask-performance` quota from CI.
  await server.forPost(SENTRY_PERFORMANCE_ENVELOPE_URL).thenCallback((req) => {
    console.log(
      'Request going to Sentry metamask-performance ============',
      req.url,
      false,
    );
    return {
      statusCode: 200,
      json: {},
    };
  });

  await server
    .forGet('https://www.4byte.directory/api/v1/signatures/')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 1,
              created_at: null,
              text_signature: 'deposit()',
              hex_signature: null,
              bytes_signature: null,
            },
          ],
        },
      };
    });

  const targetChainId = chainId === 1337 ? 1 : chainId;
  await server
    .forGet(`${GAS_API_BASE_URL}/networks/${targetChainId}/gasPrices`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          SafeGasPrice: '1',
          ProposeGasPrice: '2',
          FastGasPrice: '3',
        },
      };
    });

  await server
    .forGet(`${SWAPS_API_V2_BASE_URL}/networks/1/token`)
    .withQuery({ address: '0x72c9Fb7ED19D3ce51cea5C56B3e023cd918baaDf' })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          symbol: 'AGLT',
          type: 'erc20',
          decimals: '18',
          address: '0x72c9fb7ed19d3ce51cea5c56b3e023cd918baadf',
          occurences: 1,
          aggregators: ['dynamic'],
        },
      };
    });

  await server
    .forGet(`${GAS_API_BASE_URL}/networks/${chainId}/suggestedGasFees`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: MOCK_SUGGESTED_GAS_FEES,
      };
    });

  // STX v26 always routes to per-network tx-sentinel hosts. Default mocks cover
  // all sentinel subdomains so startup/liveness/polling does not hang in E2E.
  const txSentinelNetworksRegistry = {
    1: {
      name: 'Mainnet',
      group: 'ethereum',
      chainID: 1,
      nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
      network: 'ethereum-mainnet',
      explorer: 'https://etherscan.io',
      confirmations: true,
      smartTransactions: true,
      hidden: false,
    },
  };
  await server
    .forGet(/https:\/\/tx-sentinel-[\w-]+\.api\.cx\.metamask\.io\/networks$/u)
    .thenJson(200, txSentinelNetworksRegistry);
  await server
    .forGet(/https:\/\/tx-sentinel-[\w-]+\.api\.cx\.metamask\.io\/network$/u)
    .thenJson(200, txSentinelNetworksRegistry[1]);

  await server
    .forGet(`${SWAPS_API_V2_BASE_URL}/featureFlags`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          ethereum: {
            fallbackToV1: false,
            mobileActive: true,
            extensionActive: true,
          },
          bsc: {
            fallbackToV1: false,
            mobileActive: true,
            extensionActive: true,
          },
          polygon: {
            fallbackToV1: false,
            mobileActive: true,
            extensionActive: true,
          },
          avalanche: {
            fallbackToV1: false,
            mobileActive: true,
            extensionActive: true,
          },
          smartTransactions: {
            mobileActive: false,
            extensionActive: true,
          },
          updated_at: '2022-03-17T15:54:00.360Z',
        },
      };
    });

  // Surveys
  await server
    .forGet(
      new RegExp(
        `${escapeRegExp(ACCOUNTS_PROD_API_BASE_URL)}/v1/users/[^/]+/surveys`,
        'u',
      ),
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          userId: '0x123',
          surveys: {},
        },
      };
    });

  await server
    .forGet(`https://token.api.cx.metamask.io/tokens/${chainId}`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            address: '0x0d8775f648430679a709e98d2b0cb6250d2887ef',
            symbol: 'BAT',
            decimals: 18,
            name: 'Basic Attention Token',
            iconUrl:
              'https://assets.coingecko.com/coins/images/677/thumb/basic-attention-token.png?1547034427',
            aggregators: [
              'aave',
              'bancor',
              'coinGecko',
              'oneInch',
              'paraswap',
              'pmm',
              'zapper',
              'zerion',
              'zeroEx',
            ],
            occurrences: 9,
          },
          {
            address: '0x6b175474e89094c44da98b954eedeac495271d0f',
            symbol: 'DAI',
            decimals: 18,
            name: 'Dai Stablecoin',
            iconUrl:
              'https://raw.githubusercontent.com/MetaMask/contract-metadata/master/images/dai.svg',
            type: 'erc20',
            aggregators: [
              'metamask',
              'aave',
              'bancor',
              'cmc',
              'cryptocom',
              'coinGecko',
              'oneInch',
              'pmm',
              'sushiswap',
              'zerion',
              'lifi',
              'socket',
              'squid',
              'openswap',
              'sonarwatch',
              'uniswapLabs',
              'coinmarketcap',
            ],
            occurrences: 17,
            erc20Permit: true,
            fees: { '0xb0da5965d43369968574d399dbe6374683773a65': 0 },
            storage: { balance: 2 },
          },
        ],
      };
    });

  // Token API: per-chain suggested occurrence floors — mocked globally so token
  // list / spam-filter fetches do not hit the live endpoint in E2E.
  await server
    .forGet('https://token.api.cx.metamask.io/v1/suggestedOccurrenceFloors')
    .always()
    .thenJson(200, {
      1: 3,
      143: 1,
      204: 1,
      232: 1,
      690: 1,
      1329: 1,
      4663: 1,
      10143: 1,
      59144: 1,
      98866: 1,
    });

  const TOKEN_BLOCKLIST = fs.readFileSync(TOKEN_BLOCKLIST_PATH);
  await server
    .forGet(`${TOKEN_API_BASE_URL}/blocklist`)
    .withQuery({ chainId: '1', region: 'global' })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(TOKEN_BLOCKLIST),
      };
    });

  const AGGREGATOR_METADATA = fs.readFileSync(AGGREGATOR_METADATA_PATH);
  await server
    .forGet(`${SWAPS_API_V2_BASE_URL}/networks/1/aggregatorMetadata`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(AGGREGATOR_METADATA),
      };
    });

  // Bridge API mocks - must be after AGGREGATOR_METADATA is defined
  // Network 1 (Mainnet)
  await server
    .forGet(`https://bridge.api.cx.metamask.io/networks/1/topAssets`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            address: '0x0000000000000000000000000000000000000000',
            symbol: 'ETH',
          },
          {
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            symbol: 'USDC',
          },
          {
            address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
            symbol: 'USDT',
          },
          {
            address: '0x6b175474e89094c44da98b954eedeac495271d0f',
            symbol: 'DAI',
          },
        ],
      };
    });

  await server
    .forGet('https://bridge.api.cx.metamask.io/networks/1/aggregatorMetadata')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(AGGREGATOR_METADATA),
      };
    });

  await server
    .forGet('https://bridge.api.cx.metamask.io/networks/1/tokens')
    .withQuery({ includeBlockedTokens: 'true' })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            chainId: 1,
            address: '0x0000000000000000000000000000000000000000',
            symbol: 'ETH',
            name: 'Ethereum',
            decimals: 18,
            icon: 'https://media.socket.tech/tokens/all/ETH',
            logoURI: 'https://media.socket.tech/tokens/all/ETH',
            chainAgnosticId: null,
          },
          {
            chainId: 1,
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            symbol: 'USDC',
            name: 'USD Coin',
            decimals: 6,
            icon: 'https://media.socket.tech/tokens/all/USDC',
            logoURI: 'https://media.socket.tech/tokens/all/USDC',
            chainAgnosticId: null,
          },
          {
            chainId: 1,
            address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
            symbol: 'USDT',
            name: 'Tether USD',
            decimals: 6,
            icon: 'https://media.socket.tech/tokens/all/USDT',
            logoURI: 'https://media.socket.tech/tokens/all/USDT',
            chainAgnosticId: null,
          },
          {
            chainId: 1,
            address: '0x6b175474e89094c44da98b954eedeac495271d0f',
            symbol: 'DAI',
            name: 'Dai Stablecoin',
            decimals: 18,
            icon: 'https://media.socket.tech/tokens/all/DAI',
            logoURI: 'https://media.socket.tech/tokens/all/DAI',
            chainAgnosticId: null,
          },
        ],
      };
    });

  // Network 59144 (Linea)
  await server
    .forGet('https://bridge.api.cx.metamask.io/networks/59144/topAssets')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            address: '0x0000000000000000000000000000000000000000',
            symbol: 'ETH',
          },
          {
            address: '0x176211869cA2b568f2A7D4EE941E073a821EE1ff',
            symbol: 'USDC',
          },
          {
            address: '0xa219439258ca9da29e9cc4ce5596924745e12b93',
            symbol: 'USDT',
          },
          {
            address: '0xe5d7c2a44ffddf6b295a15c148167daaaf5cf34f',
            symbol: 'WETH',
          },
        ],
      };
    });

  await server
    .forGet(
      'https://bridge.api.cx.metamask.io/networks/59144/aggregatorMetadata',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(AGGREGATOR_METADATA),
      };
    });

  await server
    .forGet('https://bridge.api.cx.metamask.io/networks/59144/tokens')
    .withQuery({ includeBlockedTokens: 'true' })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            chainId: 59144,
            address: '0x0000000000000000000000000000000000000000',
            symbol: 'ETH',
            name: 'Ethereum',
            decimals: 18,
            icon: 'https://media.socket.tech/tokens/all/ETH',
            logoURI: 'https://media.socket.tech/tokens/all/ETH',
            chainAgnosticId: null,
          },
          {
            chainId: 59144,
            address: '0x176211869cA2b568f2A7D4EE941E073a821EE1ff',
            symbol: 'USDC',
            name: 'USD Coin',
            decimals: 6,
            icon: 'https://media.socket.tech/tokens/all/USDC',
            logoURI: 'https://media.socket.tech/tokens/all/USDC',
            chainAgnosticId: null,
          },
          {
            chainId: 59144,
            address: '0xa219439258ca9da29e9cc4ce5596924745e12b93',
            symbol: 'USDT',
            name: 'Tether USD',
            decimals: 6,
            icon: 'https://media.socket.tech/tokens/all/USDT',
            logoURI: 'https://media.socket.tech/tokens/all/USDT',
            chainAgnosticId: null,
          },
          {
            chainId: 59144,
            address: '0xe5d7c2a44ffddf6b295a15c148167daaaf5cf34f',
            symbol: 'WETH',
            name: 'Wrapped Ether',
            decimals: 18,
            icon: 'https://media.socket.tech/tokens/all/WETH',
            logoURI: 'https://media.socket.tech/tokens/all/WETH',
            chainAgnosticId: null,
          },
        ],
      };
    });

  await server
    .forGet(`${SWAPS_API_V2_BASE_URL}/networks/1/tokens`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            name: 'Ethereum',
            symbol: 'ETH',
            decimals: 18,
            type: 'native',
            iconUrl:
              'https://token.api.cx.metamask.io/assets/nativeCurrencyLogos/ethereum.svg',
            coingeckoId: 'ethereum',
            address: '0x0000000000000000000000000000000000000000',
            occurrences: 100,
            aggregators: [],
          },
          {
            address: '0x6b175474e89094c44da98b954eedeac495271d0f',
            symbol: 'DAI',
            decimals: 18,
            name: 'Dai Stablecoin',
            iconUrl:
              'https://static.cx.metamask.io/api/v1/tokenIcons/1/0x6b175474e89094c44da98b954eedeac495271d0f.png',
            type: 'erc20',
            aggregators: [
              'aave',
              'bancor',
              'cmc',
              'cryptocom',
              'coinGecko',
              'oneInch',
              'pmm',
              'zerion',
              'lifi',
            ],
            occurrences: 9,
            fees: {
              '0xb0da5965d43369968574d399dbe6374683773a65': 0,
            },
            storage: {
              balance: 2,
            },
          },
          {
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            symbol: 'USDC',
            decimals: 6,
            name: 'USD Coin',
            iconUrl:
              'https://static.cx.metamask.io/api/v1/tokenIcons/1/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
            type: 'erc20',
            aggregators: [
              'aave',
              'bancor',
              'cryptocom',
              'coinGecko',
              'oneInch',
              'pmm',
              'zerion',
              'lifi',
            ],
            occurrences: 8,
            fees: {},
            storage: {
              balance: 9,
            },
          },
          {
            address: '0xc6bdb96e29c38dc43f014eed44de4106a6a8eb5f',
            symbol: 'INUINU',
            decimals: 18,
            name: 'Inu Inu',
            iconUrl:
              'https://assets.coingecko.com/coins/images/26391/thumb/logo_square_200.png?1657752596',
            type: 'erc20',
            aggregators: ['coinGecko'],
            occurrences: 1,
          },
        ],
      };
    });

  await server
    .forGet(`${SWAPS_API_V2_BASE_URL}/networks/1/topAssets`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [
          {
            address: '0x0000000000000000000000000000000000000000',
            symbol: 'ETH',
          },
          {
            address: '0x6b175474e89094c44da98b954eedeac495271d0f',
            symbol: 'DAI',
          },
          {
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            symbol: 'USDC',
          },
          {
            address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
            symbol: 'USDT',
          },
        ],
      };
    });

  await server
    .forGet(`https://token.api.cx.metamask.io/token/${chainId}`)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {},
      };
    });

  // It disables loading of token icons, e.g. this URL: https://static.cx.metamask.io/api/v1/tokenIcons/1337/0x0000000000000000000000000000000000000000.png
  const tokenIconRegex = new RegExp(
    `^https:\\/\\/static\\.cx\\.metamask\\.io\\/api\\/vi\\/tokenIcons\\/${chainId}\\/.*\\.png`,
    'u',
  );
  await server.forGet(tokenIconRegex).thenCallback(() => {
    return {
      statusCode: 200,
    };
  });

  // Price API: Spot prices for native token (ETH)
  // Uses zero address (0x0000000000000000000000000000000000000000) to represent native token
  // API format: v3/spot-prices?assetIds={assetIds}&vsCurrency=usd&includeMarketData=true
  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds: 'eip155:1/slip44:60',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          'eip155:1/slip44:60': {
            id: 'ethereum',
            price: DEFAULT_ETH_USD_PRICE,
            marketCap: 382623505141,
            pricePercentChange1d: 0,
          },
        },
      };
    });

  // Sepolia native — TokenDataSource / Price API request either slip44:60 or
  // the zero-address ERC-20 alias. Both must return the ETH fixture rate.
  const sepoliaSpotPrice = {
    id: 'ethereum',
    price: DEFAULT_ETH_USD_PRICE,
    marketCap: 382623505141,
    pricePercentChange1d: 0,
  };
  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds: 'eip155:11155111/slip44:60',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        'eip155:11155111/slip44:60': sepoliaSpotPrice,
      },
    }));
  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds:
        'eip155:11155111/erc20:0x0000000000000000000000000000000000000000',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        'eip155:11155111/erc20:0x0000000000000000000000000000000000000000':
          sepoliaSpotPrice,
        'eip155:11155111/slip44:60': sepoliaSpotPrice,
      },
    }));

  // Localhost (chain 1337) native ETH — slip44:1 per nativeAssetIdentifiers in fixtures.
  // assets-unify requests this with cacheOnly=false; extra query params are allowed by mockttp.
  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds: 'eip155:1337/slip44:1',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        'eip155:1337/slip44:1': {
          id: 'ethereum',
          price: DEFAULT_ETH_USD_PRICE,
          marketCap: 382623505141,
          pricePercentChange1d: 0,
        },
      },
    }));

  // Monad native — slip44:268435779 (not ETH slip44:60).
  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds: 'eip155:143/slip44:268435779',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        'eip155:143/slip44:268435779': {
          id: 'monad',
          price: DEFAULT_ETH_USD_PRICE,
          marketCap: 382623505141,
          pricePercentChange1d: 0,
        },
      },
    }));

  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .asPriority(RulePriority.FALLBACK)
    .always()
    .thenCallback((request) => {
      const assetIds = new URL(request.url).searchParams
        .getAll('assetIds')
        .flatMap((value) => value.split(','))
        .filter(Boolean);
      return {
        statusCode: 200,
        json: Object.fromEntries(
          assetIds.map((assetId) => [
            assetId,
            { price: 0, marketCap: 0, pricePercentChange1d: 0 },
          ]),
        ),
      };
    });

  // The price API client only caches this response when it contains both
  // `fullSupport` and `partialSupport`; anything else (such as the empty-200
  // catch-all this used to land on) makes it silently fall back to its
  // hardcoded list without caching, so every later price fetch re-requests the
  // endpoint. The lists below are that same hardcoded fallback
  // (`SPOT_PRICES_SUPPORT_INFO` in @metamask/assets-controllers), so supported
  // chains are unchanged and only the repeated requests go away.
  const spotPricesSupportedChains = [
    'eip155:1',
    'eip155:10',
    'eip155:25',
    'eip155:30',
    'eip155:42',
    'eip155:50',
    'eip155:56',
    'eip155:57',
    'eip155:82',
    'eip155:88',
    'eip155:100',
    'eip155:106',
    'eip155:122',
    'eip155:128',
    'eip155:137',
    'eip155:143',
    'eip155:146',
    'eip155:196',
    'eip155:232',
    'eip155:250',
    'eip155:252',
    'eip155:288',
    'eip155:321',
    'eip155:324',
    'eip155:336',
    'eip155:361',
    'eip155:747',
    'eip155:988',
    'eip155:999',
    'eip155:1088',
    'eip155:1101',
    'eip155:1284',
    'eip155:1285',
    'eip155:1329',
    'eip155:1776',
    'eip155:1868',
    'eip155:2525',
    'eip155:2741',
    'eip155:4217',
    'eip155:4326',
    'eip155:5000',
    'eip155:5031',
    'eip155:5042',
    'eip155:7000',
    'eip155:8453',
    'eip155:4663',
    'eip155:9745',
    'eip155:10000',
    'eip155:33139',
    'eip155:41923',
    'eip155:42161',
    'eip155:42220',
    'eip155:42262',
    'eip155:42431',
    'eip155:42793',
    'eip155:43111',
    'eip155:43114',
    'eip155:57073',
    'eip155:59144',
    'eip155:60808',
    'eip155:68414',
    'eip155:73115',
    'eip155:80094',
    'eip155:81457',
    'eip155:88888',
    'eip155:97741',
    'eip155:98866',
    'eip155:167000',
    'eip155:333999',
    'eip155:534352',
    'eip155:747474',
    'eip155:984122',
    'eip155:1440000',
    'eip155:1313161554',
    'eip155:1666600000',
    'eip155:16661',
  ];
  await server
    .forGet('https://price.api.cx.metamask.io/v2/supportedNetworks')
    .asPriority(RulePriority.FALLBACK)
    .always()
    .thenJson(200, {
      fullSupport: spotPricesSupportedChains.slice(0, 11),
      partialSupport: {
        spotPricesV2: spotPricesSupportedChains,
        spotPricesV3: spotPricesSupportedChains,
      },
    });

  // Native SOL + BTC v3 spot (multichain portfolio / assets unify). Without these,
  // Tron-only or default E2E flows still request these URLs but only ETH was mocked above.
  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501': {
          id: 'solana',
          price: 112.87,
          marketCap: 58245152246,
          allTimeHigh: 293.31,
          allTimeLow: 0.500801,
          totalVolume: 6991628445,
          high1d: 119.85,
          low1d: 105.87,
          circulatingSupply: 515615042.5147497,
          dilutedMarketCap: 67566552200,
          marketCapPercentChange1d: 6.43259,
          priceChange1d: 6.91,
          pricePercentChange1h: -0.10747351712871725,
          pricePercentChange1d: 6.517062579985171,
          pricePercentChange7d: -1.2651850097746231,
          pricePercentChange14d: -17.42211401987578,
          pricePercentChange30d: -7.317068682545842,
          pricePercentChange200d: -22.09390252653303,
          pricePercentChange1y: -31.856951873653344,
        },
      },
    }));

  await server
    .forGet(`https://price.api.cx.metamask.io/v3/spot-prices`)
    .withQuery({
      assetIds: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        'bip122:000000000019d6689c085ae165831e93/slip44:0': {
          id: 'bitcoin',
          price: DEFAULT_BTC_CONVERSION_RATE,
          marketCap: 1910000000000,
          allTimeHigh: 124000,
          allTimeLow: 67.81,
          totalVolume: 45000000000,
          high1d: 96500,
          low1d: 94800,
          circulatingSupply: 19800000,
          dilutedMarketCap: 1910000000000,
          marketCapPercentChange1d: 0.5,
          priceChange1d: 120,
          pricePercentChange1h: 0.01,
          pricePercentChange1d: 0.12,
          pricePercentChange7d: 2.1,
          pricePercentChange14d: -1.2,
          pricePercentChange30d: 5.3,
          pricePercentChange200d: 40,
          pricePercentChange1y: 85,
        },
      },
    }));

  await server
    .forGet('https://price.api.cx.metamask.io/v1/spot-prices/bitcoin')
    .withQuery({ vsCurrency: 'usd' })
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        id: 'bitcoin',
        price: DEFAULT_BTC_CONVERSION_RATE,
        marketCap: 1836592437357,
        allTimeHigh: 126080,
        allTimeLow: 67.81,
        totalVolume: 45216146754,
        high1d: 92435,
        low1d: 90129,
        circulatingSupply: 19975290,
        dilutedMarketCap: 1836592437357,
        marketCapPercentChange1d: 1.72888,
        priceChange1d: 1535.29,
        pricePercentChange1h: -0.09840133404969334,
        pricePercentChange1d: 1.6980683447716627,
        pricePercentChange7d: -1.6285705945180806,
        pricePercentChange14d: 4.795747124043681,
        pricePercentChange30d: 2.1388997840239408,
        pricePercentChange200d: -14.088182161660676,
        pricePercentChange1y: -1.0484081200296924,
      },
    }));

  const PPOM_VERSION = fs.readFileSync(PPOM_VERSION_PATH);
  const PPOM_VERSION_HEADERS = fs.readFileSync(PPOM_VERSION_HEADERS_PATH);
  const CDN_CONFIG = fs.readFileSync(CDN_CONFIG_PATH);
  const CDN_STALE = fs.readFileSync(CDN_STALE_PATH);
  const CDN_STALE_DIFF = fs.readFileSync(CDN_STALE_DIFF_PATH);
  const CDN_CONFIG_RES_HEADERS = fs.readFileSync(CDN_CONFIG_RES_HEADERS_PATH);
  const CDN_STALE_RES_HEADERS = fs.readFileSync(CDN_STALE_RES_HEADERS_PATH);
  const CDN_STALE_DIFF_RES_HEADERS = fs.readFileSync(
    CDN_STALE_DIFF_RES_HEADERS_PATH,
  );

  await server
    .forHead(
      'https://static.cx.metamask.io/api/v1/confirmations/ppom/ppom_version.json',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
      };
    });

  await server
    .forGet(
      'https://static.cx.metamask.io/api/v1/confirmations/ppom/ppom_version.json',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(PPOM_VERSION),
        headers: JSON.parse(PPOM_VERSION_HEADERS),
      };
    });

  await server
    .forGet(
      /^https:\/\/static.cx.metamask.io\/api\/v1\/confirmations\/ppom\/config\/0x1\/(.*)/u,
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        rawBody: CDN_CONFIG,
        headers: JSON.parse(CDN_CONFIG_RES_HEADERS),
      };
    });

  await server
    .forGet(
      /^https:\/\/static.cx.metamask.io\/api\/v1\/confirmations\/ppom\/stale_diff\/0x1\/(.*)/u,
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        rawBody: CDN_STALE_DIFF,
        headers: JSON.parse(CDN_STALE_DIFF_RES_HEADERS),
      };
    });

  await server
    .forGet(
      /^https:\/\/static.cx.metamask.io\/api\/v1\/confirmations\/ppom\/stale\/0x1\/(.*)/u,
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        rawBody: CDN_STALE,
        headers: JSON.parse(CDN_STALE_RES_HEADERS),
      };
    });

  await mockEmptyStalelistAndHotlist(server);

  await server
    .forPost('https://customnetwork.test/api/customRPC')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          jsonrpc: '2.0',
          id: '1675864782845',
          result: '0x122',
        },
      };
    });

  await mockLensNameProvider(server);
  await mockTokenNameProvider(server, chainId);

  // IPFS endpoint for NFT metadata
  await server
    .forGet(
      'https://bafybeidxfmwycgzcp4v2togflpqh2gnibuexjy4m4qqwxp7nh3jx5zlh4y.ipfs.dweb.link/1.json',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
      };
    });

  // Override notification list with empty response to prevent unread dot.
  // .always() ensures every fetch returns [] (not just the first one).
  // Notification-specific tests re-register this endpoint via testSpecificMock.
  await server
    .forPost('https://notification.api.cx.metamask.io/api/v4/notifications')
    .always()
    .thenCallback(() => ({ statusCode: 200, json: [] }));

  // Identity APIs
  await mockIdentityServices(server);

  // Trigger API and Authenticated User Storage notification preferences
  new MockttpNotificationTriggerServer().setupServer(server);

  await server.forGet(/^https:\/\/sourcify.dev\/(.*)/u).thenCallback(() => {
    return {
      statusCode: 404,
    };
  });

  // On Ramp Content
  const ON_RAMP_CONTENT = fs.readFileSync(ON_RAMP_CONTENT_PATH);
  await server
    .forGet('https://on-ramp-content.api.cx.metamask.io/regions/networks')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(ON_RAMP_CONTENT),
      };
    });

  // Chains Metadata
  const CHAIN_ID_NETWORKS = fs.readFileSync(CHAIN_ID_NETWORKS_PATH);
  await server
    .forGet('https://chainid.network/chains.json')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(CHAIN_ID_NETWORKS),
      };
    });

  // Accounts API: supported networks
  await server
    .forGet('https://accounts.api.cx.metamask.io/v1/supportedNetworks')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          fullSupport: [1, 137, 56, 59144, 8453, 10, 42161, 534352],
          partialSupport: {
            balances: [42220, 43114],
          },
        },
      };
    });

  // Tokens API v3 assets: default handler for token metadata lookups used by
  // useTokensData (via useDisplayName). Returns well-known tokens by asset ID;
  // all other requests get an empty array. Tests can override via testSpecificMock.
  await server
    .forGet('https://tokens.api.cx.metamask.io/v3/assets')
    .always()
    .thenCallback((request) => {
      const assetIds = new URL(request.url).searchParams
        .getAll('assetIds')
        .join(',');
      return {
        statusCode: 200,
        json: getWellKnownTokenAssetMetadata(assetIds),
      };
    });

  // Token API assets: used by fetchTokenAssets (TokenAsset cache / TDP deep links).
  await server
    .forGet('https://token.api.cx.metamask.io/assets')
    .always()
    .thenCallback((request) => {
      const assetIds = new URL(request.url).searchParams
        .getAll('assetIds')
        .join(',');
      return {
        statusCode: 200,
        json: getWellKnownTokenAssetMetadata(assetIds),
      };
    });

  // v2 supported networks — mocked globally so all tests work.
  // Rpc token detection calls token.api; TokenDataSource calls tokens.api.
  // Both responses use the same chain list.
  const tokenSupportedNetworks = {
    fullSupport: [
      'eip155:1',
      'eip155:10',
      'eip155:25',
      'eip155:56',
      'eip155:100',
      'eip155:137',
      'eip155:143',
      'eip155:250',
      'eip155:324',
      'eip155:1101',
      'eip155:1284',
      'eip155:1285',
      'eip155:1329',
      'eip155:8453',
      'eip155:42161',
      'eip155:42220',
      'eip155:43114',
      'eip155:59144',
      'eip155:1313161554',
      'eip155:1666600000',
      'eip155:11297108109',
      'eip155:13371',
      'eip155:534352',
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      'tron:728126428',
      'stellar:pubnet',
      'eip155:698',
      'eip155:16507',
      'eip155:41923',
      'eip155:747474',
      'eip155:80094',
      'eip155:33139',
      'eip155:2741',
      'eip155:1868',
      'eip155:166',
      'eip155:1440000',
      'eip155:252',
      'eip155:43111',
      'eip155:50',
      'eip155:42',
      'eip155:9745',
      'eip155:999',
      'eip155:1776',
      'eip155:4326',
      'eip155:196',
      'eip155:68414',
      'eip155:42793',
      'eip155:60808',
      'eip155:30',
      'bip122:000000000019d6689c085ae165831e93',
      'eip155:88888',
      'eip155:988',
      'eip155:42431',
      'eip155:4217',
      'eip155:5000',
      'eip155:1337',
    ],
    partialSupport: ['solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'],
  };

  await server
    .forGet('https://token.api.cx.metamask.io/v2/supportedNetworks')
    .always()
    .thenJson(200, tokenSupportedNetworks);

  await server
    .forGet('https://tokens.api.cx.metamask.io/v2/supportedNetworks')
    .always()
    .thenJson(200, tokenSupportedNetworks);

  // Veda performance API: vault APY for builds that still read it through
  // MoneyAccountBalanceService, such as the older main commits a benchmark
  // detector measures. A valid response stops TanStack Query retrying against
  // the catch-all.
  await server
    .forGet(/^https:\/\/api\.sevenseas\.capital\/performance\/[^/]+\/[^/]+$/u)
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        Response: {
          apy: 0.045,
          timestamp: '2026-01-01T00:00:00Z',
        },
      },
    }));

  // MoneyAccountApiDataService.fetchVaults (useMoneyVaultApy): a valid catalog
  // stops TanStack Query retrying against the catch-all.
  await server
    .forGet('https://money.api.cx.metamask.io/v1/vaults')
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        vaults: [
          {
            chain_id: 143,
            vault_address: '0x1C8a336051D2024E318A229d01F9F6CF96efD316',
            vault_key: 'standard',
            name: 'Money Account mUSD Vault',
            asset_symbol: 'mUSD',
            asset_decimals: 6,
            asset_contract_address:
              '0xaca92e438df0b2401ff60da7e4337b687a2435da',
            current_apy: '0.045',
            as_of_block: 1,
            as_of_timestamp: '2026-01-01T00:00:00Z',
            data_freshness: 'live',
            indexer_lag_seconds: 0,
          },
        ],
      },
    }));

  // Accounts API: v2 supported networks (used by AccountsApiDataSource when assetsUnifyState is enabled)
  await server
    .forGet('https://accounts.api.cx.metamask.io/v2/supportedNetworks')
    .always()
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          fullSupport: [
            'eip155:1',
            'eip155:137',
            'eip155:56',
            'eip155:59144',
            'eip155:8453',
            'eip155:10',
            'eip155:42161',
            'eip155:534352',
          ],
          partialSupport: ['eip155:42220', 'eip155:43114'],
        },
      };
    });

  // Veda performance API: vault APY, fetched by MoneyAccountBalanceService
  // whenever a Money Account surface renders. A minimal valid response stops
  // TanStack Query from retrying against the catch-all.
  await server
    .forGet(/^https:\/\/api\.sevenseas\.capital\/performance\/[^/]+\/[^/]+$/u)
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        Response: {
          apy: 0.045,
          timestamp: '2026-01-01T00:00:00Z',
        },
      },
    }));

  // Money API: positions for a Money account, fetched as the API leg of
  // MoneyAccountBalanceService:fetchBalanceWithFallback. A zero balance
  // satisfies the service's balance invariant (musd + vmusd === total).
  await server
    .forGet(/^https:\/\/money\.api\.cx\.metamask\.io\/v1\/positions\/[^/]+$/u)
    .always()
    .thenCallback((req) => {
      const url = new URL(req.url);
      const address = url.pathname.split('/').pop();
      return {
        statusCode: 200,
        json: {
          address,
          as_of_block: 1,
          as_of_timestamp: '2026-01-01T00:00:00Z',
          data_freshness: 'live',
          indexer_lag_seconds: 0,
          balance: {
            musd_balance: '0',
            vmusd_value_in_musd: '0',
            total_balance: '0',
            by_asset: [],
            total_balance_usd: '0',
          },
          positions: [],
        },
      };
    });

  // Accounts API: v5/v6 multi-account balances (used by AccountsApiDataSource
  // when assetsUnifyState is enabled). Default: 25 ETH native per requested
  // chain for the default fixture account. Override via
  // withFixtures({ unifiedEvmAccountsApiBalances }) when login() asserts a
  // custom fiat total. The v6 body checksums ERC-20 asset ids, honors
  // includeAssetIds and excludeAssetIds, and sets unprocessedIncludeAssetIds.
  const respondWithUnifiedEvmAccountsApiBalances = (useV6Contract) => {
    return (req) => {
      const balances = buildUnifiedEvmAccountsApiBalances(
        req,
        unifiedEvmAccountsApiBalances,
      );

      if (useV6Contract) {
        return {
          statusCode: 200,
          json: v6AccountsApiBalancesJson(req.url, balances),
        };
      }

      return {
        statusCode: 200,
        json: {
          count: balances.length,
          balances,
          unprocessedNetworks: [],
        },
      };
    };
  };

  await server
    .forGet('https://accounts.api.cx.metamask.io/v5/multiaccount/balances')
    .always()
    .thenCallback(respondWithUnifiedEvmAccountsApiBalances(false));

  await server
    .forGet('https://accounts.api.cx.metamask.io/v6/multiaccount/balances')
    .always()
    .thenCallback(respondWithUnifiedEvmAccountsApiBalances(true));

  // Accounts API: tokens
  const ACCOUNTS_API_TOKENS = fs.readFileSync(ACCOUNTS_API_TOKENS_PATH);
  await server
    .forGet('https://account.api.cx.metamask.io/networks')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(ACCOUNTS_API_TOKENS),
      };
    });

  // Accounts API: transactions
  await server
    .forGet('https://accounts.api.cx.metamask.io/v5/multiaccount/transactions')
    .always()
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          data: [],
          unprocessedAccounts: [],
          pageInfo: { hasNextPage: false, count: 0 },
        },
      };
    });

  // Client Side Detection: Request Blocklist
  const CLIENT_SIDE_DETECTION_BLOCKLIST = fs.readFileSync(
    CLIENT_SIDE_DETECTION_BLOCKLIST_PATH,
  );
  await server
    .forGet(
      'https://client-side-detection.api.cx.metamask.io/v1/request-blocklist',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: JSON.parse(CLIENT_SIDE_DETECTION_BLOCKLIST),
      };
    });

  // Nft API: tokens
  await server
    .forGet(
      `https://nft.api.cx.metamask.io/users/${DEFAULT_FIXTURE_ACCOUNT_LOWERCASE}/tokens`,
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          tokens: [],
          continuation: null,
        },
      };
    });

  // On Ramp: Eligibility MetaMask Card
  await server
    .forGet('https://on-ramp.api.cx.metamask.io/eligibility/mm-card')
    .thenCallback(() => {
      return {
        statusCode: 200,
        body: true,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
        },
      };
    });

  // On Ramp: Geolocation (production, staging, and dev environments)
  for (const host of [
    'on-ramp.api.cx.metamask.io',
    'on-ramp.uat-api.cx.metamask.io',
    'on-ramp.dev-api.cx.metamask.io',
  ]) {
    await server.forGet(`https://${host}/geolocation`).thenCallback(() => {
      return {
        statusCode: 200,
        body: 'US-TX',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
        },
      };
    });
  }

  // Geolocation API v2 (GeolocationController -> GeolocationApiService).
  // Mirrors the legacy on-ramp mock above (US-TX) but in the v2 JSON shape.
  for (const host of [
    'geolocation.api.cx.metamask.io',
    'geolocation.dev-api.cx.metamask.io',
  ]) {
    await server.forGet(`https://${host}/v2/geolocation`).thenCallback(() => {
      return {
        statusCode: 200,
        json: { country: 'US', region: 'TX', timezone: 'America/Chicago' },
      };
    });
  }

  // On Ramp: Countries list (RampsController.init on startup)
  for (const host of [
    'on-ramp-cache.api.cx.metamask.io',
    'on-ramp-cache.uat-api.cx.metamask.io',
    'on-ramp.dev-api.cx.metamask.io',
  ]) {
    await server
      .forGet(`https://${host}/v2/regions/countries`)
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: [],
        };
      });
  }

  // Snaps: Execution environment html
  await server
    .forGet(/^https:\/\/execution\.metamask\.io\/iframe\/[^/]+\/index\.html$/u)
    .thenCallback(() => {
      return {
        statusCode: 200,
        body: snapsExecutionEnvHtml,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      };
    });

  // Snaps: Execution environment js
  await server
    .forGet(/^https:\/\/execution\.metamask\.io\/iframe\/[^/]+\/bundle\.js$/u)
    .thenCallback(() => {
      return {
        statusCode: 200,
        body: snapsExecutionEnvJs,
        headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
      };
    });

  /**
   * Solana Websocket
   * Setup HTTP intercept for WebSocket handshake requests
   */
  await server
    .forAnyWebSocket()
    .matching((req) =>
      /^wss:\/\/solana-(mainnet|devnet)\.infura\.io\//u.test(req.url),
    )
    .thenForwardTo(`ws://localhost:${SOLANA_WS_PORT}`);

  /**
   * Backend WebSocket (AccountActivity, etc.)
   * Forward gateway WebSocket connections to local mock server
   */
  await server
    .forAnyWebSocket()
    .matching((req) =>
      /^wss:\/\/gateway\.api\.cx\.metamask\.io\//u.test(req.url),
    )
    .thenForwardTo(`ws://localhost:${ACCOUNT_ACTIVITY_WS_PORT}`);

  /**
   * Hyperliquid Perps Websocket
   * Redirect Hyperliquid API WebSocket calls to local mock server for E2E tests.
   * Used when PerpsController makes real Hyperliquid calls (e.g. from background).
   */
  await server
    .forAnyWebSocket()
    .matching((req) => /^wss:\/\/api\.hyperliquid\.xyz\/ws/u.test(req.url))
    .thenForwardTo(`ws://localhost:${PERPS_WS_PORT}`);

  /**
   * Hyperliquid REST API mocks for Perps E2E tests.
   * When PerpsController makes REST calls to api.hyperliquid.xyz, return mock data.
   * Reads request body via mockttp's req.body.getJson()/getText() and parses safely.
   */
  await server
    .forPost(/^https:\/\/api\.hyperliquid\.xyz\/info$/u)
    .thenCallback(async (req) => {
      let type;
      let parsed = null;
      const { body } = req;
      if (body) {
        const json = await body.getJson().catch(() => undefined);
        if (json !== undefined && json !== null && typeof json === 'object') {
          parsed = json;
        }
        if (parsed === null) {
          const raw = await body.getText().catch(() => '');
          if (raw && typeof raw === 'string' && raw.trim() !== '') {
            try {
              parsed = JSON.parse(raw);
            } catch {
              parsed = null;
            }
          }
        }
        if (parsed !== null && typeof parsed === 'object') {
          const { type: parsedType, method: parsedMethod } = parsed;
          type = parsedType ?? parsedMethod;
        }
      }
      // Shared universe definition used by both 'meta' and 'metaAndAssetCtxs'
      const mockUniverse = [
        { name: 'BTC', szDecimals: 5, maxLeverage: 50 },
        { name: 'ETH', szDecimals: 4, maxLeverage: 50 },
        { name: 'AVAX', szDecimals: 2, maxLeverage: 20 },
      ];
      // Shared asset contexts (funding, volume, prices) — one entry per universe item
      const mockAssetCtxs = [
        {
          funding: '0.0001',
          openInterest: '1000',
          prevDayPx: '48000',
          dayNtlVlm: '50000000',
          premium: '0.0002',
          oraclePx: '50000',
          markPx: '50010',
          midPx: '50000',
          impactPxs: ['49995', '50005'],
        },
        {
          funding: '0.0001',
          openInterest: '5000',
          prevDayPx: '2900',
          dayNtlVlm: '10000000',
          premium: '0.0001',
          oraclePx: '3000',
          markPx: '3001',
          midPx: '3000',
          impactPxs: ['2995', '3005'],
        },
        {
          funding: '0.0001',
          openInterest: '200',
          prevDayPx: '24',
          dayNtlVlm: '500000',
          premium: '0.00005',
          oraclePx: '25',
          markPx: '25.01',
          midPx: '25',
          impactPxs: ['24.95', '25.05'],
        },
      ];
      if (type === 'meta') {
        return {
          statusCode: 200,
          json: { universe: mockUniverse },
        };
      }
      if (type === 'metaAndAssetCtxs') {
        // Two-element array: [metaInfo, assetCtxs[]]
        return {
          statusCode: 200,
          json: [{ universe: mockUniverse }, mockAssetCtxs],
        };
      }
      if (type === 'allMids') {
        return {
          statusCode: 200,
          json: { mids: { BTC: '50000', ETH: '3000', AVAX: '25' } },
        };
      }
      if (type === 'clearinghouseState') {
        const emptySummary = {
          accountValue: '0',
          totalNtlPos: '0',
          totalRawUsd: '0',
          totalMarginUsed: '0',
        };
        // Align REST with Perps WS mocks (e.g. WS_USER_WITH_FUNDED_ACCOUNT): background
        // `getAccountState` / withdraw use InfoClient, not only WebSocket stream data.
        const e2ePerpsUser = '0x5cfe73b6021e818b776b421b1c4db2474086a7e1';
        const reqUser =
          parsed && typeof parsed.user === 'string'
            ? parsed.user.toLowerCase()
            : '';
        if (reqUser === e2ePerpsUser) {
          return {
            statusCode: 200,
            json: {
              marginSummary: {
                accountValue: '10000.0',
                totalNtlPos: '0.0',
                totalRawUsd: '10000.0',
                totalMarginUsed: '0.0',
                withdrawable: '10000.0',
                totalVaultEquity: '0.0',
              },
              crossMarginSummary: {
                accountValue: '10000.0',
                totalNtlPos: '0.0',
                totalRawUsd: '10000.0',
                totalMarginUsed: '0.0',
                withdrawable: '10000.0',
                totalVaultEquity: '0.0',
              },
              crossMaintenanceMarginUsed: '0.0',
              withdrawable: '10000.0',
              assetPositions: [],
              time: Date.now(),
            },
          };
        }
        return {
          statusCode: 200,
          json: {
            assetPositions: [],
            crossMarginSummary: emptySummary,
            marginSummary: emptySummary,
            withdrawable: '0',
            crossMaintenanceMarginUsed: '0',
            time: Date.now(),
          },
        };
      }
      if (type === 'candleSnapshot') {
        const coin = (parsed && parsed.req && parsed.req.coin) || 'BTC';
        const prices = { BTC: '50000', ETH: '3000', AVAX: '25' };
        const price = prices[coin] || '100';
        // Respect endTime so load-more fetches don't overlap with existing candles.
        // Use 40 candles (> DEFAULT_CANDLES=30 + EDGE_DETECTION_THRESHOLD=5) so the
        // chart's initial visible range starts above the edge-detection threshold and
        // onNeedMoreHistory does not fire immediately on first render.
        //
        // Place the LAST candle one full interval before endTime: endTime is
        // oldestExistingCandle.time - 1 ms, which truncates to the same second as
        // the oldest existing candle. Placing the last returned candle at
        // endTime - interval guarantees at least one full period gap between the
        // "older" batch and the existing candles so setData never receives
        // duplicate second-level timestamps.
        const endTime =
          (parsed && parsed.req && parsed.req.endTime) || Date.now();
        const interval = 300000; // 5m in ms
        const count = 40;
        const lastCandleTime = endTime - interval;
        const candles = [];
        for (let i = count - 1; i >= 0; i--) {
          candles.push({
            t: lastCandleTime - i * interval,
            T: lastCandleTime - i * interval + interval - 1,
            s: coin,
            i: (parsed && parsed.req && parsed.req.interval) || '5m',
            o: price,
            c: price,
            h: price,
            l: price,
            v: '1000.0',
            n: 10,
          });
        }
        return { statusCode: 200, json: candles };
      }
      if (type === 'maxBuilderFee') {
        // Mirrors the WS INFO POST mock in perps/mocks/websocketDefaultMocks.ts:
        // 0.001 is the configured MaxFeeDecimal, so the controller treats the
        // builder fee as already approved and skips the approveBuilderFee
        // /exchange call. perps-controller queries this over HTTP (not the WS
        // info client) from the TP/SL and order paths, so the WS mock alone is
        // not enough.
        return { statusCode: 200, json: 0.001 };
      }
      if (type === 'perpDexs') {
        // Mirrors the WS INFO POST mock: [null] where null = the main DEX. The
        // controller derives perpDexIndex from this, and omitting null skips the
        // main-DEX mapping entirely.
        return { statusCode: 200, json: [null] };
      }
      if (type === 'openOrders') {
        return { statusCode: 200, json: [] };
      }
      if (type === 'frontendOpenOrders') {
        // perps-controller reads TP/SL triggers with `frontendOpenOrders`, not
        // `openOrders`, and immediately calls `.forEach` on the result. The
        // catch-all below returns `{}`, which is not iterable.
        return { statusCode: 200, json: [] };
      }
      if (type === 'userNonFundingLedgerUpdates') {
        // `#isWalletOnHyperliquid` treats a non-array or empty ledger as "this
        // wallet has no Hyperliquid account", which silently defers the
        // unified-account migration and the referral write.
        return {
          statusCode: 200,
          json: [
            {
              time: 1735689600000,
              hash: '0x0000000000000000000000000000000000000000000000000000000000000001',
              delta: {
                type: 'deposit',
                amount: '10000.0',
                nonce: 1,
                usdc: '10000.0',
              },
            },
          ],
        };
      }
      if (type === 'userAbstraction') {
        // A compatible mode, so the controller skips the EIP-712 migration that
        // 15.1.0 drives at action time.
        return { statusCode: 200, json: 'unifiedAccount' };
      }
      if (type === 'userToMultiSigSigners') {
        // Hyperliquid returns null for single-signer accounts;
        // `#isHyperliquidMultiSigAccount` reads any non-null answer as multi-sig.
        return { statusCode: 200, json: null };
      }
      if (type === 'referral') {
        // Mirrors the WS INFO POST mock: already referred by the MetaMask
        // builder, so the controller skips the setReferrer /exchange call.
        return {
          statusCode: 200,
          json: { referredBy: '0xea2c82b5aba243ab631c0ce151763d5e38df75b3' },
        };
      }
      if (type === 'userFills') {
        return { statusCode: 200, json: [] };
      }
      return { statusCode: 200, json: {} };
    });

  await server
    .forPost(/^https:\/\/api\.hyperliquid\.xyz\/exchange$/u)
    .thenCallback(async (request) => {
      // Mockttp's CompletedBody exposes `getJson()`, not a `.json` property —
      // reading `request.body.json` always yielded undefined, so every action
      // fell through to the generic `{ type: 'default' }` response below. Parse
      // it the same defensive way the /info handler above does.
      const body = (await request.body?.getJson().catch(() => undefined)) ?? {};
      const action = body.action ?? {};
      const actionType = action.type;

      if (actionType === 'order') {
        const orders = Array.isArray(action.orders) ? action.orders : [];
        // perps-controller requires exactly one status per submitted order, so
        // a TP/SL batch (take profit + stop loss) must answer with two. Trigger
        // orders rest until their price is crossed; plain orders fill.
        const statuses = orders.map((order, index) => {
          const orderType = order?.t;
          const isTrigger =
            typeof orderType === 'object' &&
            orderType !== null &&
            'trigger' in orderType;
          if (isTrigger) {
            return { resting: { oid: 100001 + index } };
          }
          return {
            filled: {
              totalSz: '4.0',
              avgPx: '25.05',
              oid: 100001 + index,
            },
          };
        });

        return {
          statusCode: 200,
          json: {
            status: 'ok',
            response: {
              type: 'order',
              data: {
                statuses: statuses.length
                  ? statuses
                  : [
                      {
                        filled: { totalSz: '4.0', avgPx: '25.05', oid: 100001 },
                      },
                    ],
              },
            },
          },
        };
      }

      if (actionType === 'cancel') {
        const cancels = Array.isArray(action.cancels) ? action.cancels : [];
        // Same one-status-per-request contract as `order`.
        return {
          statusCode: 200,
          json: {
            status: 'ok',
            response: {
              type: 'cancel',
              data: { statuses: cancels.map(() => 'success') },
            },
          },
        };
      }

      if (actionType === 'withdraw3') {
        return {
          statusCode: 200,
          json: { status: 'ok', response: { type: 'default' } },
        };
      }

      return {
        statusCode: 200,
        json: { status: 'ok', response: { type: 'default' } },
      };
    });

  // Test Dapp Styles
  const TEST_DAPP_STYLES_1 = fs.readFileSync(TEST_DAPP_STYLES_1_PATH);
  const TEST_DAPP_STYLES_2 = fs.readFileSync(TEST_DAPP_STYLES_2_PATH);
  await server
    .forGet(
      'https://cdnjs.cloudflare.com/ajax/libs/mdbootstrap/4.14.1/css/mdb.min.css',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        body: TEST_DAPP_STYLES_1,
      };
    });

  await server
    .forGet(
      'https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/4.4.1/css/bootstrap.min.css',
    )
    .thenCallback(() => {
      return {
        statusCode: 200,
        body: TEST_DAPP_STYLES_2,
      };
    });

  // Token Icons
  await server
    .forGet('https://static.cx.metamask.io/api/v1/tokenIcons')
    .thenCallback(() => {
      return {
        statusCode: 200,
      };
    });

  // Dynamic Banner Content
  await server
    .forGet(/^https:\/\/(cdn|preview)\.contentful\.com\/.*$/u)
    .withQuery({
      content_type: 'promotionalBanner',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          items: [],
          includes: { Asset: [] },
        },
      };
    });

  /**
   * Returns an array of alphanumerically sorted hostnames that were requested
   * during the current test suite.
   *
   * @returns {string[]} privacy report for the current test suite.
   */
  function getPrivacyReport() {
    return [...privacyReport]
      .filter(
        (host) =>
          typeof host === 'string' && host.length > 0 && host !== 'null',
      )
      .sort();
  }

  /**
   * Excludes hosts from the privacyReport if they are refered to by the MetaMask Portfolio
   * in a different tab. This is because the Portfolio is a separate application
   *
   * @param request
   */
  const portfolioRequestsMatcher = (request) =>
    request.headers.referer === 'https://app.metamask.io/';

  /**
   * Tests a request against private domains and returns a set of generic hostnames that
   * match.
   *
   * @param request
   * @returns A set of matched results.
   */
  const matchPrivateHosts = (request) => {
    const privateHosts = new Set();

    for (const { pattern, host: privateHost } of privateHostMatchers) {
      if (privateHost && request.headers.host?.match(pattern)) {
        privateHosts.add(privateHost);
      }
    }

    return privateHosts;
  };

  /**
   * Listen for requests and add the hostname to the privacy report if it did
   * not previously exist. This is used to track which hosts are requested
   * during the current test suite and used to ask for extra scrutiny when new
   * hosts are added to the privacy-snapshot.json file. We intentionally do not
   * add hosts to the report that are requested as part of the browsers normal
   * operation. See the browserAPIRequestDomains regex above.
   */
  server.on('request-initiated', (request) => {
    numNetworkReqs += 1;

    const privateHosts = matchPrivateHosts(request);
    if (privateHosts.size) {
      for (const privateHost of privateHosts) {
        privacyReport.add(privateHost);
      }
      // At this point, we know the request at least one private doamin, so we just stops here to avoid
      // using the request any further.
      return;
    }

    if (
      request.headers.host &&
      request.headers.host.match(browserAPIRequestDomains) === null &&
      !portfolioRequestsMatcher(request)
    ) {
      privacyReport.add(request.headers.host);
    }
  });

  return {
    mockedEndpoint,
    getPrivacyReport,
    getNetworkReport,
    clearNetworkReport,
  };
}

async function mockLensNameProvider(server) {
  const handlesByAddress = {
    '0xcd2a3d9f938e13cd947ec05abc7fe734df8dd826': 'test.lens',
    '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb': 'test2.lens',
    '0xcccccccccccccccccccccccccccccccccccccccc': 'test3.lens',
    '0x0c54fccd2e384b4bb6f2e405bf5cbc15a017aafb': 'test4.lens',
  };

  await server.forPost('https://api.lens.dev').thenCallback(async (request) => {
    const json = await request.body?.getJson();
    const address = json?.variables?.address;
    const handle = handlesByAddress[address];

    return {
      statusCode: 200,
      json: {
        data: {
          profiles: {
            items: [
              {
                handle,
              },
            ],
          },
        },
      },
    };
  });
}

async function mockTokenNameProvider(server) {
  const namesByAddress = {
    '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef': 'Test Token',
    '0xb0bdabea57b0bdabea57b0bdabea57b0bdabea57': 'Test Token 2',
  };

  for (const address of Object.keys(namesByAddress)) {
    const name = namesByAddress[address];

    await server
      .forGet(/https:\/\/token\.api\.cx\.metamask\.io\/token\/.*/gu)
      .withQuery({ address })
      .thenCallback(() => {
        return {
          statusCode: 200,
          json: {
            name,
          },
        };
      });
  }
}

module.exports = {
  setupMocking,
  emptyHtmlPage,
  MOCK_SUGGESTED_GAS_FEES,
  browserAPIRequestDomains,
  getWellKnownTokenAssetMetadata,
  SENTRY_PERFORMANCE_ENVELOPE_URL,
};
