import { MockedEndpoint, Mockttp } from 'mockttp';
import { SOLANA_MAINNET_SCOPE } from '../../../constants';
import { withFixtures } from '../../../helpers';
import { v6AccountsApiBalancesJson } from '../../../helpers/accounts-api-v6-balances';
import {
  accountsBalancesV5,
  accountsSupportedNetworksV2,
  priceV3Spot,
  tokensV3Assets,
} from '../../../mock-response-data/api-responses';
import {
  SolanaNode,
  type SolanaGenesisAccount,
} from '../../../seeder/solana/node';
import {
  mockClientSideDetectionApi,
  mockGetMintAccountInfo,
  mockMultiCoinPrice,
  LAMPORTS_PER_SOL,
  mockPhishingDetectionApi,
  mockPriceApiExchangeRates,
  mockPriceApiSpotPrice,
  SOL_SPOT_PRICE_USD,
  mockSolanaGetBalance,
  mockSolanaGetFeeForMessage,
  mockSolanaGetLatestBlockhash,
  mockSolanaGetMinimumBalanceForRentExemption,
  mockSolanaGetMultipleAccounts,
  mockSolanaGetSignaturesForAddress,
  mockSolanaGetTokenAccountBalance,
  mockSolanaGetTokenAccountsByOwner,
  mockSolanaSendTransaction,
  mockSolanaSimulateTransaction,
  type SolanaStaticTokenAccount,
} from '../common-solana';
import { proxySolanaBlockchainCalls } from '../mocks/local-solana-node-mocks';
import { buildSolanaPositiveBalanceFixture } from '../unified-solana-assets';
import {
  buildSplTokenGenesisAccounts,
  getAssociatedTokenAddress,
} from './spl-token-genesis';
import type {
  SolanaFixtureToken,
  SolanaFixtureTokenBalance,
} from './spl-tokens';

type WithFixturesOptions = Parameters<typeof withFixtures>[0];
type WithFixturesTestSuite = Parameters<typeof withFixtures>[1];

export type SolanaFundingMode = 'airdrop' | 'genesis';

export type SolanaFixtureAccount = {
  address: string;
  /** Native SOL balance in lamports. */
  balance: number;
  /**
   * How the account is funded on the local node. `airdrop` (default) keeps
   * the airdrop transaction in its activity history and waits for
   * finalization. `genesis` is ready immediately with no activity history,
   * so use it only in specs that don't assert on activity.
   */
  funding?: SolanaFundingMode;
  /**
   * SPL token balances held by the account. The token mints and the
   * account's associated token accounts are created at genesis.
   */
  tokens?: SolanaFixtureTokenBalance[];
};

export type WithSolanaFixturesOptions = Omit<
  WithFixturesOptions,
  'localNodeOptions' | 'testSpecificMock'
> & {
  accounts: SolanaFixtureAccount[];
  afterLocalNodesStart?: (context: {
    localNodes: unknown[];
  }) => Promise<void> | void;
  /**
   * Defaults to {@link buildSolanaPositiveBalanceFixture}, which seeds the
   * wallet state with the Solana account and SOL asset metadata.
   */
  fixtures?: unknown;
  includeAnvil?: boolean;
  /**
   * When false, no local Solana node is started and the JSON-RPC calls are
   * served as static mocks derived from `accounts`. A submitted transaction
   * goes to a static `sendTransaction` mock and its result is not checked, so
   * this is only suitable for flows that do not assert on the outcome.
   */
  localNode?: boolean;
  testSpecificMock?: (
    mockServer: Mockttp,
    context: { localNodes: unknown[] },
  ) => Promise<MockedEndpoint[]>;
  title?: string;
};

/**
 * Ticks per slot for the fixture validator. Uses the validator default (64).
 *
 * Funding waits until the airdrop is `finalized`, because the Solana snap
 * reads balances without a commitment and therefore at `finalized`.
 * Fewer ticks would shorten that wait (~15.5s at 64 ticks, ~8s at 32, ~4.5s
 * at 16), but they also shorten the blockhash validity window (150 slots),
 * which could expire a transaction on a loaded CI runner. 64 keeps the
 * window at its default until the Solana specs are proven stable.
 */
export const SOLANA_FIXTURE_TICKS_PER_SLOT = 64;

/**
 * Builds the `solana-test-validator` start options from fixture accounts,
 * splitting them by `funding` mode.
 *
 * @param accounts - Accounts that must be funded on the local node.
 * @returns The start options consumed by `SolanaNode.start`.
 */
export async function buildSolanaNodeOptions(
  accounts: SolanaFixtureAccount[],
): Promise<{
  genesisAccounts: SolanaGenesisAccount[];
  genesisBalances: Record<string, number>;
  initialBalances: Record<string, number>;
  ticksPerSlot: number;
}> {
  const toBalances = (mode: SolanaFundingMode) =>
    Object.fromEntries(
      accounts
        .filter(({ funding = 'airdrop' }) => funding === mode)
        .map(({ address, balance }) => [address, balance]),
    );

  return {
    ticksPerSlot: SOLANA_FIXTURE_TICKS_PER_SLOT,
    genesisAccounts: await buildSplTokenGenesisAccounts(
      accounts
        .filter(({ tokens }) => tokens?.length)
        .map(({ address, tokens = [] }) => ({ address, tokens })),
    ),
    genesisBalances: toBalances('genesis'),
    initialBalances: toBalances('airdrop'),
  };
}

/**
 * Runs a test with a local `solana-test-validator` that serves all Solana
 * JSON-RPC traffic, while external services (prices, phishing detection) are
 * mocked. Mirrors `withTronFixtures`.
 *
 * @param options - Fixture options, including the accounts to fund.
 * @param testSuite - The test body.
 */
export async function withSolanaFixtures(
  options: WithSolanaFixturesOptions,
  testSuite: WithFixturesTestSuite,
): Promise<void> {
  const {
    accounts,
    afterLocalNodesStart,
    fixtures = buildSolanaPositiveBalanceFixture(),
    includeAnvil = true,
    localNode = true,
    testSpecificMock,
    ...withFixtureOptions
  } = options;

  // Captured in afterLocalNodesStart (which runs before the network mocks are
  // set up) so the fixture mocks can proxy calls to the local Solana node.
  // withFixtures' testSpecificMock keeps its single-argument contract.
  let capturedLocalNodes: unknown[] = [];

  await withFixtures(
    {
      ...withFixtureOptions,
      fixtures,
      localNodeOptions: [
        ...(includeAnvil ? ['anvil'] : []),
        ...(localNode
          ? [
              {
                type: 'solana',
                options: await buildSolanaNodeOptions(accounts),
              },
            ]
          : []),
      ],
      afterLocalNodesStart: async (context: { localNodes: unknown[] }) => {
        capturedLocalNodes = context.localNodes;
        await afterLocalNodesStart?.(context);
      },
      testSpecificMock: async (mockServer: Mockttp) => {
        const customEndpoints =
          (await testSpecificMock?.(mockServer, {
            localNodes: capturedLocalNodes,
          })) ?? [];
        const solanaEndpoints = await mockSolanaFixtureApis(
          mockServer,
          capturedLocalNodes,
          accounts,
          localNode,
        );
        return [...customEndpoints, ...solanaEndpoints];
      },
    },
    testSuite,
  );
}

async function mockSolanaFixtureApis(
  mockServer: Mockttp,
  localNodes: unknown[],
  accounts: SolanaFixtureAccount[],
  localNode: boolean,
): Promise<MockedEndpoint[]> {
  const solanaNode = localNodes.find(
    (node): node is SolanaNode => node instanceof SolanaNode,
  );
  if (localNode && !solanaNode) {
    throw new Error('Solana local node was not started');
  }

  const fixtureTokens = getFixtureTokens(accounts);

  return [
    // Registered before `mockPriceApiSpotPrice`: Mockttp serves the first
    // matching `.always()` rule, so the fixture's Solana-only spot-price rule
    // would otherwise be shadowed by the generic price mock.
    // Accounts API balances are served when SPL tokens are involved, or when
    // there is no local node to read balances from. SOL-only specs with a
    // local node keep reading balances from it via the Snap.
    ...(!localNode || fixtureTokens.length
      ? await mockSolanaFixtureAccountsApi(mockServer, accounts)
      : []),
    // Token metadata for every SPL token declared by an account, so specs
    // don't have to add it themselves. Without it the Snap never saves the
    // transaction and the send silently never shows up.
    ...(fixtureTokens.length
      ? [await mockSolanaFixtureTokenApi(mockServer, fixtureTokens)]
      : []),
    await mockMultiCoinPrice(mockServer),
    await mockPriceApiSpotPrice(mockServer),
    await mockPriceApiExchangeRates(mockServer),
    await mockClientSideDetectionApi(mockServer),
    await mockPhishingDetectionApi(mockServer),
    ...(solanaNode
      ? await proxySolanaBlockchainCalls(mockServer, solanaNode)
      : await mockStaticSolanaBlockchainCalls(mockServer, accounts)),
  ];
}

/**
 * Static blockchain-data mocks for nodeless flows. Balances and token
 * accounts come from `accounts`; the transaction-preparation responses are
 * account-agnostic. A submitted transaction is accepted by a static
 * `sendTransaction` mock and its result is not checked. Mirrors
 * `mockStaticTronBlockchainCalls`.
 *
 * @param mockServer - The mockttp server instance.
 * @param accounts - Fixture accounts and their balances.
 * @returns The registered mocked endpoints.
 */
async function mockStaticSolanaBlockchainCalls(
  mockServer: Mockttp,
  accounts: SolanaFixtureAccount[],
): Promise<MockedEndpoint[]> {
  const balanceByAddress = new Map(
    accounts.map(({ address, balance }) => [address, balance]),
  );
  const tokenAccounts: SolanaStaticTokenAccount[] = await Promise.all(
    accounts.flatMap(({ address, tokens = [] }) =>
      tokens.map(async ({ amount, token }) => ({
        amount,
        decimals: token.decimals,
        mint: token.mint,
        owner: address,
        pubkey: await getAssociatedTokenAddress(address, token.mint),
      })),
    ),
  );

  return [
    await mockSolanaGetBalance(mockServer, balanceByAddress),
    await mockSolanaGetTokenAccountsByOwner(mockServer, tokenAccounts),
    await mockSolanaGetTokenAccountBalance(mockServer, tokenAccounts),
    await mockSolanaGetSignaturesForAddress(mockServer),
    await mockSolanaGetLatestBlockhash(mockServer),
    await mockSolanaGetMinimumBalanceForRentExemption(mockServer),
    await mockSolanaGetFeeForMessage(mockServer),
    await mockSolanaSimulateTransaction(mockServer),
    await mockSolanaGetMultipleAccounts(mockServer),
    // Mint metadata for USDC and wrapped SOL, as the swap specs use.
    await mockGetMintAccountInfo(mockServer),
    // The swap review step signs and submits the quoted transaction. Nothing
    // verifies the result, but an unanswered broadcast would error the UI.
    await mockSolanaSendTransaction(mockServer),
  ];
}

const SOL_ASSET_ID = `${SOLANA_MAINNET_SCOPE}/slip44:501`;
const TOKEN_ICON_BASE_URL =
  'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

/**
 * Collects the distinct SPL tokens declared by the fixture accounts.
 *
 * @param accounts - Fixture accounts.
 * @returns The tokens, deduplicated by CAIP asset ID.
 */
function getFixtureTokens(
  accounts: SolanaFixtureAccount[],
): SolanaFixtureToken[] {
  const tokensByAssetId = new Map<string, SolanaFixtureToken>();
  for (const { tokens = [] } of accounts) {
    for (const { token } of tokens) {
      tokensByAssetId.set(token.caipAssetId, token);
    }
  }
  return [...tokensByAssetId.values()];
}

function getRequestedAssetIds(url: string): string[] {
  return new URL(url).searchParams
    .getAll('assetIds')
    .flatMap((value) => value.split(','))
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Mocks the Tokens API `v3/assets` endpoint for Solana fixture tokens. It
 * answers only for the exact asset IDs requested, because the Solana Snap
 * rejects a response that contains asset IDs it did not ask for (for example
 * the native SOL entry in a token-only lookup) and then never saves the
 * transaction.
 *
 * Requests that include at least one Solana asset are handled. Asset IDs of
 * other chains in a mixed-chain request are answered from the default fixture.
 *
 * @param mockServer - The mockttp server instance.
 * @param tokens - SPL tokens to describe.
 * @returns The registered mocked endpoint.
 */
async function mockSolanaFixtureTokenApi(
  mockServer: Mockttp,
  tokens: SolanaFixtureToken[],
): Promise<MockedEndpoint> {
  const assetsById: Record<
    string,
    {
      coingeckoId?: string;
      decimals: number;
      iconUrl: string;
      name: string;
      symbol: string;
    }
  > = {
    [`${SOLANA_MAINNET_SCOPE}/slip44:501`]: {
      coingeckoId: 'solana',
      decimals: 9,
      iconUrl: `${TOKEN_ICON_BASE_URL}/slip44/501.png`,
      name: 'Solana',
      symbol: 'SOL',
    },
    ...Object.fromEntries(
      tokens.map((token) => [
        token.caipAssetId,
        {
          decimals: token.decimals,
          iconUrl: `${TOKEN_ICON_BASE_URL}/token/${token.mint}.png`,
          name: token.name,
          symbol: token.symbol,
        },
      ]),
    ),
  };

  const defaultAssetsById = new Map(
    tokensV3Assets.body.map((asset) => [asset.assetId, asset]),
  );

  return await tokensV3Assets
    .rule(mockServer)
    .matching((request) =>
      getRequestedAssetIds(request.url).some((id) => id.startsWith('solana:')),
    )
    .always()
    .thenCallback((request) => {
      const requestedIds = getRequestedAssetIds(request.url);

      return {
        statusCode: 200,
        json: requestedIds.flatMap((id) => {
          if (assetsById[id]) {
            return [{ assetId: id, ...assetsById[id] }];
          }
          // Mixed-chain lookups from the extension also ask for assets of
          // other chains; keep serving those from the default fixture.
          const defaultAsset = defaultAssetsById.get(id);
          return defaultAsset ? [defaultAsset] : [];
        }),
      };
    });
}

type AccountsApiFixtureAccount = {
  address: string;
  /** Native SOL balance in lamports. */
  balance: number;
  tokens?: SolanaFixtureTokenBalance[];
};

/**
 * Mocks the endpoints that make SPL tokens held on the local node visible in
 * the wallet, the way `withTronFixtures` does, without seeding wallet state:
 *
 * - Accounts API v2, v5 and v6: SOL and each fixture token's balance, read
 *   from the same `accounts` the local node was funded with.
 * - Price API `v2/supportedNetworks`: lists Solana under `spotPricesV3`. The
 *   assets controller prices only listed chains, so without this no USDC price
 *   is requested.
 * - Price API `v3/spot-prices`: answers Solana-only requests with each fixture
 *   token's `priceUsd`, plus SOL at the `mockPriceApiSpotPrice` rate, both as
 *   market data and as a price per requested currency (which the bridge reads).
 *   Mixed-chain requests are not answered here and fall through to the generic
 *   mock.
 *
 * Registered only when an account declares `tokens`. It must run before
 * `mockPriceApiSpotPrice`, because the first matching `.always()` rule wins.
 *
 * @param mockServer - The mockttp server instance.
 * @param accounts - Fixture accounts and their balances.
 * @returns The registered mocked endpoints.
 */
export async function mockSolanaFixtureAccountsApi(
  mockServer: Mockttp,
  accounts: AccountsApiFixtureAccount[],
): Promise<MockedEndpoint[]> {
  const balances = accounts.flatMap(({ address, balance, tokens = [] }) => {
    const accountId = `${SOLANA_MAINNET_SCOPE}:${address}`;
    return [
      {
        accountId,
        assetId: SOL_ASSET_ID,
        balance: String(balance / LAMPORTS_PER_SOL),
      },
      ...tokens.map(({ amount, token }) => ({
        accountId,
        assetId: token.caipAssetId,
        balance: amount,
      })),
    ];
  });

  const pricesByAssetId: Record<string, { id: string; price: number }> = {
    [SOL_ASSET_ID]: { id: 'solana', price: SOL_SPOT_PRICE_USD },
  };
  for (const { tokens = [] } of accounts) {
    for (const { token } of tokens) {
      pricesByAssetId[token.caipAssetId] = {
        id: token.symbol.toLowerCase(),
        price: token.priceUsd,
      };
    }
  }

  return [
    // The assets controller only prices chains listed under `spotPricesV3`, so
    // Solana (and its SPL tokens) must be added here, as the Tron fixtures do.
    await mockServer
      .forGet('https://price.api.cx.metamask.io/v2/supportedNetworks')
      .always()
      .thenJson(200, {
        fullSupport: [SOLANA_MAINNET_SCOPE],
        partialSupport: {
          spotPricesV2: [SOLANA_MAINNET_SCOPE],
          spotPricesV3: [SOLANA_MAINNET_SCOPE],
        },
      }),
    await accountsSupportedNetworksV2
      .rule(mockServer)
      .always()
      .thenJson(200, {
        fullSupport: [
          ...accountsSupportedNetworksV2.body.fullSupport,
          'eip155:1337',
          SOLANA_MAINNET_SCOPE,
        ],
        partialSupport: accountsSupportedNetworksV2.body.partialSupport,
      }),
    await accountsBalancesV5
      .rule(mockServer)
      .always()
      .thenCallback(() => ({
        statusCode: 200,
        json: {
          count: balances.length,
          unprocessedNetworks: [],
          balances,
        },
      })),
    await mockServer
      .forGet(
        /https:\/\/accounts\.api\.cx\.metamask\.io\/v6\/multiaccount\/balances/u,
      )
      .always()
      .thenCallback((request) => ({
        statusCode: 200,
        json: v6AccountsApiBalancesJson(request.url, balances),
      })),
    await priceV3Spot
      .rule(mockServer)
      .matching((request) => {
        const requestedIds = getRequestedAssetIds(request.url);
        return (
          requestedIds.length > 0 &&
          requestedIds.every((id) => id.startsWith('solana:'))
        );
      })
      .always()
      .thenCallback((request) => {
        // The bridge controller asks for plain prices per currency
        // (`{ [assetId]: { usd: 1 } }`), unlike the assets controller, which
        // reads `price` and the market data. Serving both keeps the bridge's
        // fiat values (such as the network fee) available.
        const vsCurrency = (
          new URL(request.url).searchParams.get('vsCurrency') ?? 'usd'
        ).toLowerCase();

        return {
          statusCode: 200,
          json: Object.fromEntries(
            getRequestedAssetIds(request.url).map((id) => {
              const entry = pricesByAssetId[id];
              return [
                id,
                entry
                  ? {
                      ...entry,
                      [vsCurrency]: entry.price,
                      marketCap: 1_000_000,
                      pricePercentChange1d: 0,
                    }
                  : null,
              ];
            }),
          ),
        };
      }),
  ];
}
