import { MockedEndpoint, Mockttp } from 'mockttp';
import { withFixtures } from '../../../helpers';
import { SolanaNode } from '../../../seeder/solana/node';
import {
  mockClientSideDetectionApi,
  mockMultiCoinPrice,
  mockPhishingDetectionApi,
  mockPriceApiExchangeRates,
  mockPriceApiSpotPrice,
} from '../common-solana';
import { proxySolanaBlockchainCalls } from '../mocks/local-solana-node-mocks';
import { buildSolanaPositiveBalanceFixture } from '../unified-solana-assets';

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
export function buildSolanaNodeOptions(accounts: SolanaFixtureAccount[]): {
  genesisBalances: Record<string, number>;
  initialBalances: Record<string, number>;
  ticksPerSlot: number;
} {
  const toBalances = (mode: SolanaFundingMode) =>
    Object.fromEntries(
      accounts
        .filter(({ funding = 'airdrop' }) => funding === mode)
        .map(({ address, balance }) => [address, balance]),
    );

  return {
    ticksPerSlot: SOLANA_FIXTURE_TICKS_PER_SLOT,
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
        { type: 'solana', options: buildSolanaNodeOptions(accounts) },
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
): Promise<MockedEndpoint[]> {
  const solanaNode = localNodes.find(
    (node): node is SolanaNode => node instanceof SolanaNode,
  );
  if (!solanaNode) {
    throw new Error('Solana local node was not started');
  }

  return [
    await mockMultiCoinPrice(mockServer),
    await mockPriceApiSpotPrice(mockServer),
    await mockPriceApiExchangeRates(mockServer),
    await mockClientSideDetectionApi(mockServer),
    await mockPhishingDetectionApi(mockServer),
    ...(await proxySolanaBlockchainCalls(mockServer, solanaNode)),
  ];
}
