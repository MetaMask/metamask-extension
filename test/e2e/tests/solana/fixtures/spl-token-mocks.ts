import { MockedEndpoint, Mockttp } from 'mockttp';
import { v6AccountsApiBalancesJson } from '../../../helpers/accounts-api-v6-balances';
import {
  accountsBalancesV5,
  accountsSupportedNetworksV2,
  priceV3Spot,
  tokensV3Assets,
} from '../../../mock-response-data/api-responses';
import type {
  SolanaFixtureToken,
  SolanaFixtureTokenBalance,
} from './spl-tokens';

const SOLANA_CHAIN_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const SOL_ASSET_ID = `${SOLANA_CHAIN_ID}/slip44:501`;
const LAMPORTS_PER_SOL = 1_000_000_000;
/** Matches `mockPriceApiSpotPrice` in common-solana. */
const SOL_SPOT_PRICE_USD = 112.87;
const TOKEN_ICON_BASE_URL =
  'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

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
export async function mockSolanaFixtureTokenApi(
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
    [`${SOLANA_CHAIN_ID}/slip44:501`]: {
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
 *   token's `priceUsd`, plus SOL at the `mockPriceApiSpotPrice` rate. Mixed-chain
 *   requests are not answered here and fall through to the generic mock.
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
    const accountId = `${SOLANA_CHAIN_ID}:${address}`;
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
        fullSupport: [SOLANA_CHAIN_ID],
        partialSupport: {
          spotPricesV2: [SOLANA_CHAIN_ID],
          spotPricesV3: [SOLANA_CHAIN_ID],
        },
      }),
    await accountsSupportedNetworksV2
      .rule(mockServer)
      .always()
      .thenJson(200, {
        fullSupport: [
          ...accountsSupportedNetworksV2.body.fullSupport,
          'eip155:1337',
          SOLANA_CHAIN_ID,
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
      .thenCallback((request) => ({
        statusCode: 200,
        json: Object.fromEntries(
          getRequestedAssetIds(request.url).map((id) => {
            const entry = pricesByAssetId[id];
            return [
              id,
              entry
                ? {
                    ...entry,
                    marketCap: 1_000_000,
                    pricePercentChange1d: 0,
                  }
                : null,
            ];
          }),
        ),
      })),
  ];
}
