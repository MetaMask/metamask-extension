import { ReadableStream as ReadableStreamWeb } from 'stream/web';
import { Readable } from 'stream';
import * as fs from 'fs/promises';
import { Mockttp, MockedEndpoint } from 'mockttp';
import { DAPP_PATH, SOLANA_MAINNET_SCOPE } from '../../constants';
import { mockProtocolSnap } from '../../mock-response-data/snaps/snap-binary-mocks';
import {
  mockTokensV2SupportedNetworks,
  mockTokensV3Assets,
} from '../btc/mocks/tokens-api';
import {
  bridgeGetTokensPopular,
  bridgeGetTokensSearch,
  bridgeGetTxStatus,
  priceV3Spot,
  tokensV3Assets,
} from '../../mock-response-data/api-responses';
import { toRawTokenAmount } from './fixtures/spl-token-genesis';
import {
  SOLANA_USDC,
  TOKEN_ACCOUNT_LAMPORTS,
  TOKEN_ACCOUNT_SIZE,
} from './fixtures/spl-tokens';
/**
 * Holds the actual transaction signature captured from sendTransaction.
 * Shared between mock functions so that getSignaturesForAddress and
 * getTransaction return the correct signature.
 */
export type SignatureHolder = { value: string };

export type UsdcToSolSwapAmounts = {
  destinationTokenAmount: string;
  feeTokenAmount: string;
  minimumDestinationTokenAmount: string;
  sourceTokenAmount: string;
};

type TokenBalance = {
  accountIndex: number;
  uiTokenAmount: {
    amount: string;
    decimals: number;
    uiAmount: number;
    uiAmountString: string;
  };
};

type UsdcToSolTransactionResponse = {
  result: {
    meta: {
      fee: number;
      postBalances: number[];
      postTokenBalances: TokenBalance[];
      preBalances: number[];
      preTokenBalances: TokenBalance[];
    };
    transaction: {
      signatures: string[];
    };
  };
};

type UsdcToSolQuoteResponse = {
  quote: {
    destTokenAmount: string;
    feeData: {
      metabridge: {
        amount: string;
      };
    };
    minDestTokenAmount: string;
    srcTokenAmount: string;
    steps: {
      destAmount: string;
      srcAmount: string;
    }[];
  };
}[];

/**
 * Updates the raw and display amounts for a token balance identified by its
 * transaction account index.
 *
 * @param tokenBalances - Transaction token balances to search and update.
 * @param accountIndex - Account index of the token balance to update.
 * @param amount - New raw token amount, expressed in the token's smallest unit.
 * @throws If no token balance exists for the requested account index.
 */
function setTokenBalanceAmount(
  tokenBalances: TokenBalance[],
  accountIndex: number,
  amount: string,
): void {
  const tokenBalance = tokenBalances.find(
    (balance) => balance.accountIndex === accountIndex,
  );
  if (!tokenBalance) {
    throw new Error(`Missing token balance for account index ${accountIndex}`);
  }

  const { decimals } = tokenBalance.uiTokenAmount;
  const uiAmount = Number(amount) / 10 ** decimals;
  tokenBalance.uiTokenAmount.amount = amount;
  tokenBalance.uiTokenAmount.uiAmount = uiAmount;
  tokenBalance.uiTokenAmount.uiAmountString = uiAmount.toString();
}

function applyUsdcToSolSwapAmounts(
  response: UsdcToSolTransactionResponse,
  amounts: UsdcToSolSwapAmounts,
): void {
  const { meta } = response.result;
  const sourceTokenAmount = Number(amounts.sourceTokenAmount);
  const destinationTokenAmount = Number(amounts.destinationTokenAmount);
  const feeTokenAmount = Number(amounts.feeTokenAmount);

  meta.postBalances[0] =
    meta.preBalances[0] - meta.fee + destinationTokenAmount;
  meta.postBalances[12] = meta.preBalances[12] - destinationTokenAmount;

  setTokenBalanceAmount(
    meta.postTokenBalances,
    1,
    String(
      Number(meta.preTokenBalances[0].uiTokenAmount.amount) -
        sourceTokenAmount -
        feeTokenAmount,
    ),
  );
  setTokenBalanceAmount(
    meta.postTokenBalances,
    3,
    String(
      Number(meta.preTokenBalances[1].uiTokenAmount.amount) + feeTokenAmount,
    ),
  );
  setTokenBalanceAmount(
    meta.postTokenBalances,
    12,
    String(
      Number(meta.preTokenBalances[2].uiTokenAmount.amount) -
        destinationTokenAmount,
    ),
  );
  setTokenBalanceAmount(
    meta.postTokenBalances,
    13,
    String(
      Number(meta.preTokenBalances[3].uiTokenAmount.amount) + sourceTokenAmount,
    ),
  );
}

/**
 * Extract the first signature from a base64-encoded Solana transaction.
 * The serialized format starts with a compact-u16 signature count, then
 * 64-byte signatures.
 *
 * @param base64Tx - The base64-encoded serialized transaction.
 * @returns The first signature as a base58 string.
 */
async function extractSignatureFromBase64Tx(base64Tx: string): Promise<string> {
  const buffer = Buffer.from(base64Tx, 'base64');
  // byte[0] = number of signatures (compact-u16; 1 = 0x01)
  // bytes[1..64] = first signature (64 bytes)
  const signatureBytes = buffer.slice(1, 65);
  const { default: bs58Mod } = await import('bs58');
  return bs58Mod.encode(signatureBytes);
}

const SOLANA_URL_REGEX_MAINNET =
  /^https:\/\/solana-(mainnet|devnet)\.infura\.io\/v3*/u;
const SOLANA_URL_REGEX_DEVNET = /^https:\/\/solana-devnet\.infura\.io\/v3\/.*/u;
const SPOT_PRICE_API =
  /^https:\/\/price\.api\.cx\.metamask\.io\/v[1-9]\/spot-prices/u;
const SOLANA_EXCHANGE_RATES_PRICE_API =
  /^https:\/\/price\.api\.cx\.metamask\.io\/v[1-9]\/exchange-rates\/fiat/u;
const SOLANA_STATIC_TOKEN_IMAGE_REGEX_MAINNET =
  /^https:\/\/static\.cx\.metamask\.io\/api\/v2\/tokenIcons\/assets\/solana\/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/u;
const SOLANA_BITCOIN_MIN_API =
  /^https:\/\/min-api\.cryptocompare\.com\/data\/pricemulti/u;
export const METAMASK_PHISHING_DETECTION_API =
  /^https:\/\/phishing-detection\.api\.cx\.metamask\.io\/$/u;
export const METAMASK_CLIENT_SIDE_DETECTION_REGEX =
  /^https:\/\/client-side-detection\.api\.cx\.metamask\.io\/$/u;
export const ACCOUNTS_API =
  /^https:\/\/accounts\.api\.cx\.metamask\.io\/v1\/accounts\/0x5cfe73b6021e818b776b421b1c4db2474086a7e1\/$/u;

export const BRIDGE_GET_QUOTE_API =
  /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/getQuote(?!Stream)/u;

export const BRIDGE_GET_QUOTE_STREAM_API =
  /^https:\/\/bridge\.(api|dev-api)\.cx\.metamask\.io\/getQuoteStream/u;

const SSE_RESPONSE_HEADER = { 'Content-Type': 'text/event-stream' };

const getEventId = (index: number) => `${Date.now().toString()}-${index}`;
const emitLine = (controller: ReadableStreamDefaultController, line: string) =>
  controller.enqueue(Buffer.from(line));

const mockSseEventSource = (mockQuotes: unknown[], delay: number = 500) => {
  let index = 0;
  return Readable.fromWeb(
    new ReadableStreamWeb({
      async pull(controller) {
        if (index === mockQuotes.length) {
          controller.close();
          return;
        }
        const quote = mockQuotes[index];
        emitLine(controller, `event: quote\n`);
        emitLine(controller, `id: ${getEventId(index + 1)}\n`);
        emitLine(controller, `data: ${JSON.stringify(quote)}\n\n`);
        index += 1;
        await new Promise((resolve) => setTimeout(resolve, delay));
      },
    }),
  );
};

export const SECURITY_ALERT_BRIDGE_URL_REGEX =
  /^https:\/\/security-alerts\.api\.cx\.metamask\.io\/solana\/message\/scan/u;
export const SOLANA_TOKEN_PROGRAM =
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export enum SendFlowPlaceHolders {
  AMOUNT = 'Enter amount to send',
  RECIPIENT = 'Enter receiving address',
  LOADING = 'Preparing transaction',
}

export const SIMPLEHASH_URL = 'https://api.simplehash.com';

export const SOLANA_DEVNET_URL = 'https://solana-devnet.infura.io/v3/';

export const SOL_BALANCE = 50000000000;

// https://docs.anza.xyz/implemented-proposals/rent#two-tiered-rent-regime
export const MINIMUM_BALANCE_FOR_RENT_EXEMPTION = 890880; // = 0.00089088 SOL

export const SOL_TO_USD_RATE = 225.88;

export const USD_BALANCE = SOL_BALANCE * SOL_TO_USD_RATE;

export const LAMPORTS_PER_SOL = 1_000_000_000;

export const SOL_SPOT_PRICE_USD = 112.87;

export const commonSolanaAddress =
  '3xTPAZxmpwd8GrNEKApaTw6VH4jqJ31WFXUvQzgwhR7c'; // Disclaimer: This account is intended solely for testing purposes. Do not use or trade any tokens associated with this account in production or live environments.

export const commonSolanaTxConfirmedDetailsFixture = {
  status: 'confirmed',
  amount: '-0.007079 SOL',
  networkFeeFiat: '<$0.01',
  fromAddress: 'HH9ZzgQvSVmznKcRfwHuEphuxk7zU5f92CkXFDQfVJcq',
  toAddress: '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
  txHash:
    '3AcYfpsSaFYogY4Y4YN77MkhDgVBEgUe1vuEeqKnCMm5udTrFCyw9w17mNM8DUnHnQD2VHRFeipMUb27Q3iqMQJr',
};

export const commonSolanaTxFailedDetailsFixture = {
  status: 'failed',
  amount: '0.000000005 SOL',
  networkFeeFiat: '<$0.01',
  fromAddress: 's3zTLVvDbrBzbQ36sr2Z4xrzpRHFv3noWChbNi6vcjr',
  toAddress: 'AL9Z5JgZdeCKnaYg6jduy9PQGzo3moo7vZYVSTJwnSEq',
  txHash:
    '3dcsK2iXLKHqb5v3bboQvvd7LScajnXENhhxeje2tn3cgQ9e4YJZc7h5QFRypTmYwccAzy4DUskt6R9mXib3Tu1D',
};

export async function readResponseJsonFile(fileName: string): Promise<object> {
  try {
    const fileContents = await fs.readFile(
      `test/e2e/tests/solana/mocks/${fileName}`,
      'utf-8',
    );
    const jsonObject = JSON.parse(fileContents);
    return jsonObject;
  } catch (error: unknown) {
    if (error instanceof Error) {
      throw new Error(`Failed to read or parse JSON file: ${error.message}`);
    }
    throw new Error('Failed to read or parse JSON file');
  }
}

export async function mockAccountsApi(mockServer: Mockttp) {
  const response = {
    pageInfo: {
      count: 0,
      cursor: null,
      hasNextPage: false,
    },
    data: [],
    unprocessedNetworks: [],
  };
  return await mockServer
    .forGet(ACCOUNTS_API)
    .withQuery({
      networks: '0x1,0x89,0x38,0xe708,0x2105,0xa,0xa4b1,0x82750',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: response,
      };
    });
}

export async function mockClientSideDetectionApi(mockServer: Mockttp) {
  return await mockServer
    .forPost(METAMASK_CLIENT_SIDE_DETECTION_REGEX)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          recentlyAdded: [
            '4479785186623bfab0f5cb3ab40c5ea69722ff7a3a37e82f48a8b7704bc1e5c9',
            '102979a759f49e65e27d610f8daf54f1f17e78d8cc7f32526ba04b36c372af0b',
          ],
          recentlyRemoved: [],
          lastFetchedAt: '2025-02-18T11:08:02Z',
        },
      };
    });
}

export async function mockPhishingDetectionApi(mockServer: Mockttp) {
  console.log('mockPhishingDetectionApi');
  return await mockServer
    .forPost(METAMASK_PHISHING_DETECTION_API)
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: [],
      };
    });
}

export async function mockPriceApiSpotPriceSolanaUsdc(mockServer: Mockttp) {
  const response = await readResponseJsonFile('priceApiSpotSolanaUsdc.json');
  return await priceV3Spot
    .rule(mockServer)
    .always()
    .withQuery({
      assetIds:
        'solana%35eykt4UsFv8P8NJdTREpY1vzqKqZKvdp%2token%3EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      vsCurrency: 'usd',
      includeMarketData: 'true',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: response,
      };
    });
}
export async function mockPriceApiNative(mockServer: Mockttp) {
  return await priceV3Spot
    .rule(mockServer)
    .always()
    .withQuery({
      assetIds: 'eip155:1/slip44:60',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          'eip155:1/slip44:60': {
            id: 'ethereum',
            price: 0.999117772642222,
            marketCap: 120730309.278268,
            allTimeHigh: 1.24053260919415,
            allTimeLow: 0.000108596671808063,
            totalVolume: 9010559.46688706,
            high1d: 1.04615771175613,
            low1d: 0.989917959436686,
            circulatingSupply: 120698129.773088,
            dilutedMarketCap: 120730309.278268,
            marketCapPercentChange1d: -3.34335,
            priceChange1d: -140.536403039107,
            pricePercentChange1h: -0.127159732673363,
            pricePercentChange1d: -3.40772116422561,
            pricePercentChange7d: 0.946312983866069,
            pricePercentChange14d: -3.47111933351513,
            pricePercentChange30d: -3.63371831966747,
            pricePercentChange200d: 153.231041911147,
            pricePercentChange1y: 54.625598917999,
          },
        },
      };
    });
}

export async function mockPriceApiSpotPrice(mockServer: Mockttp) {
  return await mockServer
    .forGet(SPOT_PRICE_API)
    .always()
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501': {
            id: 'solana',
            price: SOL_SPOT_PRICE_USD,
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
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv':
            {
              id: 'usd-coin',
              price: 0.9999,
              marketCap: 59878237545,
              allTimeHigh: 1.17,
              allTimeLow: 0.877647,
              totalVolume: 15910794136,
              high1d: 1.001,
              low1d: 0.999781,
              circulatingSupply: 59884477611.62816,
              dilutedMarketCap: 59993084685,
              marketCapPercentChange1d: -0.54935,
              priceChange1d: -0.00000967395266227,
              pricePercentChange1h: -0.0036230127807169886,
              pricePercentChange1d: -0.0009674830537401128,
              pricePercentChange7d: -0.0040353282511238105,
              pricePercentChange14d: 0.008577550625780632,
              pricePercentChange30d: 0.004483705121822349,
              pricePercentChange200d: 0.029482859180996183,
              pricePercentChange1y: -0.11068819291624574,
            },
          // Localhost chain 1337 — native token uses slip44:1
          'eip155:1337/slip44:1': {
            id: 'ethereum',
            price: 3401,
            marketCap: 0,
            pricePercentChange1d: 0,
          },
        },
      };
    });
}

export async function mockPriceApiExchangeRates(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      usd: {
        name: 'US Dollar',
        ticker: 'usd',
        value: 1,
        currencyType: 'fiat',
      },
      eur: {
        name: 'Euro',
        ticker: 'eur',
        value: 0.9563709966805755,
        currencyType: 'fiat',
      },
      gbp: {
        name: 'British Pound Sterling',
        ticker: 'gbp',
        value: 0.7925789957213786,
        currencyType: 'fiat',
      },
    },
  };
  return await mockServer
    .forGet(SOLANA_EXCHANGE_RATES_PRICE_API)
    .always()
    .thenCallback(() => {
      return response;
    });
}

export async function mockStaticMetamaskTokenIconMainnet(mockServer: Mockttp) {
  console.log('mockStaticMetamaskTokenIcon');
  return await mockServer
    .forGet(SOLANA_STATIC_TOKEN_IMAGE_REGEX_MAINNET)
    .thenCallback(() => {
      return {
        statusCode: 200,
      };
    });
}

export async function mockTokenApiMainnetTest(mockServer: Mockttp) {
  console.log('mockTokenApi');
  const response = {
    statusCode: 200,
    json: [
      {
        decimals: 9,
        assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        name: 'Solana',
        symbol: 'SOL',
      },
      {
        decimals: 6,
        assetId:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:2RBko3xoz56aH69isQMUpzZd9NYHahhwC23A5F3Spkin',
        name: 'PUMPKIN',
        symbol: 'PKIN',
      },
      {
        decimals: 6,
        assetId:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        name: 'USDC',
        symbol: 'USDC',
      },
    ],
  };
  return await tokensV3Assets
    .rule(mockServer)
    .always()
    .thenCallback(() => {
      return response;
    });
}

export async function mockTokenApiMainnet(mockServer: Mockttp) {
  console.log('mockTokenApi');
  const response = {
    statusCode: 200,
    json: [
      {
        decimals: 9,
        assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        name: 'Solana',
        symbol: 'SOL',
      },
      {
        decimals: 6,
        assetId:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:2RBko3xoz56aH69isQMUpzZd9NYHahhwC23A5F3Spkin',
        name: 'PUMPKIN',
        symbol: 'PKIN',
      },
    ],
  };
  return await tokensV3Assets
    .rule(mockServer)
    .always()
    .thenCallback(() => {
      return response;
    });
}

export async function mockMultiCoinPrice(mockServer: Mockttp) {
  return await mockServer.forGet(SOLANA_BITCOIN_MIN_API).thenCallback(() => {
    return {
      statusCode: 200,
      json: {
        BTC: {
          USD: 96155.06,
        },
        SOL: {
          USD: 180.5,
        },
      },
    };
  });
}

export async function mockSolanaBalanceQuote({
  mockServer,
  balance = SOL_BALANCE,
}: {
  mockServer: Mockttp;
  balance?: number;
}) {
  const response = {
    statusCode: 200,
    json: {
      id: '1337',
      jsonrpc: '2.0',
      result: {
        context: {
          apiVersion: '2.0.18',
          slot: 308460925,
        },
        value: balance,
      },
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getBalance',
    })
    .always()
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetMinimumBalanceForRentExemption(
  mockServer: Mockttp,
) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getMinimumBalanceForRentExemption',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: MINIMUM_BALANCE_FOR_RENT_EXEMPTION,
        },
      };
    });
}

export async function simulateSolanaTransactionFailed(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      result: {
        id: '1337',
        jsonrpc: '2.0',
        result: {
          context: {
            slot: 12345678,
          },
          value: {
            err: {
              InstructionError: [
                1,
                {
                  Custom: 1,
                },
              ],
            },
            logs: [
              'Program 11111111111111111111111111111111 invoke [1]',
              'Program 11111111111111111111111111111111 failed: custom program error: 0x1',
            ],
            accounts: null,
            unitsConsumed: 200000,
          },
        },
      },
    },
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'simulateTransaction',
    })
    .thenCallback(() => {
      return response;
    });
}

export async function simulateSolanaTransaction(
  mockServer: Mockttp,
  isNative: boolean = true,
) {
  const response = isNative
    ? {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: {
            context: {
              apiVersion: '2.0.21',
              slot: 318191894,
            },
            value: {
              accounts: null,
              err: null,
              innerInstructions: null,
              logs: [
                'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [1]',
                'Program log: Instruction: Transfer',
                'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 4644 of 1400000 compute units',
                'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA success',
                'Program ComputeBudget111111111111111111111111111111 invoke [1]',
                'Program ComputeBudget111111111111111111111111111111 success',
              ],
              replacementBlockhash: {
                blockhash: '2xWVC3snr4U29m8Rhio9HMmPaYNAQPrRn1bXjB1BJFuM',
                lastValidBlockHeight: 296475563,
              },
              returnData: null,
              unitsConsumed: 4794,
            },
          },
        },
      }
    : {
        statusCode: 200,
        json: {
          result: {
            value: {
              accounts: null,
              err: null,
              innerInstructions: null,
              logs: [
                'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [1]',
                'Program log: Instruction: Transfer',
                'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 4644 of 1400000 compute units',
                'Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA success',
                'Program ComputeBudget111111111111111111111111111111 invoke [1]',
                'Program ComputeBudget111111111111111111111111111111 success',
              ],
              replacementBlockhash: {
                blockhash: '8geweh6EzwMCZBSwPuPjY7mUSC9YePtvRJ42dcsrGyRj',
                lastValidBlockHeight: 295648133,
              },
              returnData: null,
              unitsConsumed: 4794,
            },
          },
        },
      };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'simulateTransaction',
    })
    .thenCallback(() => {
      return response;
    });
}
export async function mockGetFailedTransaction(mockServer: Mockttp) {
  console.log('mockGetFailedTransaction');
  const response = {
    statusCode: 200,
    json: {
      id: '1337',
      jsonrpc: '2.0',
      result: {
        blockTime: 1741612022,
        meta: {
          computeUnitsConsumed: 6654,
          err: {
            InstructionError: [
              1,
              {
                Custom: 6003,
              },
            ],
          },
          fee: 5000,
          innerInstructions: [],
          loadedAddresses: {
            readonly: [],
            writable: [],
          },
          logMessages: [],
          postBalances: [
            14290605326, 49054080, 2616960, 1141440, 0, 0, 1141440, 1,
          ],
          postTokenBalances: [],
          preBalances: [
            14290610326, 49054080, 2616960, 1141440, 0, 0, 1141440, 1,
          ],
          preTokenBalances: [],
          rewards: [],
          status: {
            Err: {
              InstructionError: [
                1,
                {
                  Custom: 6003,
                },
              ],
            },
          },
        },
        slot: 325836308,
        transaction: {
          message: {
            accountKeys: [
              'D5shgkAbSHH1VGDybY5bEbgbvvCMbop4u5WKTKxb3cFq',
              'A3FsKE2XRcVadCp4gjeYb8BJoVaDiVFLbdaM5nvZpUZJ',
              'F6rApkRBD31K6zZrwXt8aQrRKwzbZqCMH2vbMvBgftPX',
              'HEvSKofvBgfaexv23kMabbYqxasxU3mQ4ibBMEmJWHny',
              '38cqxKympqDkL7KDQM6CgJJ3uCvNvDTCHN6vSZAhHCRG',
              'Sysvar1nstructions1111111111111111111111111',
              'cjg3oHmg9uuPsP8D6g29NWvhySJkdYdAo9D25PRbKXJ',
              'ComputeBudget111111111111111111111111111111',
            ],
            header: {
              numReadonlySignedAccounts: 0,
              numReadonlyUnsignedAccounts: 5,
              numRequiredSignatures: 1,
            },
            instructions: [],
            recentBlockhash: '7s7d5NA26LQyEc34egMDbUFVub3gE5XSDrC1AunVmabY',
          },
          signatures: [
            '3dcsK2iXLKHqb5v3bboQvvd7LScajnXENhhxeje2tn3cgQ9e4YJZc7h5QFRypTmYwccAzy4DUskt6R9mXib3Tu1D',
          ],
        },
        version: 'legacy',
      },
    },
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getTransaction')
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetSuccessTransaction(mockServer: Mockttp) {
  const succededTransaction = await readResponseJsonFile(
    'succeededTransaction.json',
  );
  const response = {
    statusCode: 200,
    json: succededTransaction,
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getTransaction')
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetSuccessSplTokenTransaction(mockServer: Mockttp) {
  const succeededSplTransaction = await readResponseJsonFile(
    'succeededSplTokenTransaction.json',
  );
  const response = {
    statusCode: 200,
    json: succeededSplTransaction,
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getTransaction')
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetLatestBlockhash(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      id: '1337',
      jsonrpc: '2.0',
      result: {
        context: {
          apiVersion: '2.0.18',
          slot: 308460925,
        },
        value: {
          blockhash: '6E9FiVcuvavWyKTfYC7N9ezJWkNgJVQsroDTHvqApncg',
          lastValidBlockHeight: 341034515,
        },
      },
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getLatestBlockhash',
    })
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetFailedSignaturesForAddress(mockServer: Mockttp) {
  console.log('mockGetFailedSignaturesForAddress');
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getSignaturesForAddress')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: [
            {
              blockTime: 1739973211,
              confirmationStatus: 'finalized',
              err: {
                InstructionError: [0, 'CustomError'],
              },
              memo: null,
              signature:
                '3AcYfpsSaFYogY4Y4YN77MkhDgVBEgUe1vuEeqKnCMm5udTrFCyw9w17mNM8DUnHnQD2VHRFeipMUb27Q3iqMQJr',
              slot: 321700491,
            },
          ],
        },
      };
    });
}

export async function mockGetSuccessSignaturesForAddress(mockServer: Mockttp) {
  console.log('mockGetSuccessSignaturesForAddress');
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getSignaturesForAddress')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: [
            {
              blockTime: 1739973211,
              confirmationStatus: 'finalized',
              err: null,
              memo: null,
              signature:
                '3AcYfpsSaFYogY4Y4YN77MkhDgVBEgUe1vuEeqKnCMm5udTrFCyw9w17mNM8DUnHnQD2VHRFeipMUb27Q3iqMQJr',
              slot: 321700491,
            },
          ],
        },
      };
    });
}

export async function mockGetSuccessSignaturesForBridge(mockServer: Mockttp) {
  console.log('mockGetSuccessSignaturesForBridge');
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getSignaturesForAddress')
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: [
            {
              blockTime: 1748277595,
              confirmationStatus: 'finalized',
              err: null,
              memo: '[66] 0x6320fa51e6aaa93f522013db85b1ee724ab9f4c77b8230902c8eff9568951be8',
              signature:
                '2fwnBMKmGJ86uagQ9NEAyUfWeCrvTDn5WiZtiB8AFVtf1RiSaNmyfTxBw8Un7G5BRpoXACzvfhohyxCsCXhJWBJp',
              slot: 342622364,
            },
          ],
        },
      };
    });
}

export async function mockSendSolanaFailedTransaction(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      id: '1337',
      jsonrpc: '2.0',
      error: {
        code: -32002,
        message:
          'Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1',
        data: {
          accounts: null,
          err: {
            InstructionError: [
              0,
              {
                Custom: 1,
              },
            ],
          },
          logs: [
            'Program 11111111111111111111111111111111 invoke [1]',
            'Program 11111111111111111111111111111111 failed: custom program error: 0x1',
          ],
          unitsConsumed: 200000,
          returnData: null,
        },
      },
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'sendTransaction',
    })
    .thenCallback(() => {
      return response;
    });
}

const SOL_TO_USDC_SWAP_SIGNATURE =
  '2m8z8uPZyoZwQpissDbhSfW5XDTFmpc7cSFithc5e1w8iCwFcvVkxHeaVhgFSdgUPb5cebbKGjuu48JMLPjfEATr';
const USDC_TO_SOL_SWAP_SIGNATURE =
  '28rWme56aMyaP8oX18unFeZg65iyDEhjLhvMBpxyFgKcn38P37ZRsssSZoHDCCr5xUfwfpqsVSSBoShLitHQLdrr';

export async function mockGetSignaturesSuccessSwap(
  mockServer: Mockttp,
  signatureOrHolder: string | SignatureHolder = SOL_TO_USDC_SWAP_SIGNATURE,
) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getSignaturesForAddress')
    .thenCallback(() => {
      const signature =
        typeof signatureOrHolder === 'string'
          ? signatureOrHolder
          : signatureOrHolder.value || SOL_TO_USDC_SWAP_SIGNATURE;
      return {
        statusCode: 200,
        json: {
          result: [
            {
              blockTime: 1748363309,
              confirmationStatus: 'finalized',
              err: null,
              memo: null,
              signature,
              slot: 342840492,
            },
          ],
        },
      };
    });
}

export async function mockSendSwapSolanaTransaction(
  mockServer: Mockttp,
  signatureHolder?: SignatureHolder,
  defaultSignature: string = USDC_TO_SOL_SWAP_SIGNATURE,
) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'sendTransaction',
    })
    .thenCallback(async (req) => {
      let signature = defaultSignature;
      try {
        const body = (await req.body.getJson()) as {
          params?: [string];
        };
        const base64Tx = body?.params?.[0];
        if (base64Tx) {
          signature = await extractSignatureFromBase64Tx(base64Tx);
          console.log('Captured actual swap signature:', signature);
          if (signatureHolder) {
            signatureHolder.value = signature;
          }
        }
      } catch (e) {
        console.log('Failed to extract signature from sendTransaction:', e);
      }
      return {
        statusCode: 200,
        json: {
          result: signature,
          id: '1337',
          jsonrpc: '2.0',
        },
      };
    });
}

/**
 * `getTransaction` response for USDC → SOL swaps. Uses a captured Jupiter-style
 * tx so activity shows the USDC leg (e.g. -1 USDC) instead of a bare SOL send.
 *
 * @param mockServer - Mockttp server.
 * @param signatureHolder - Optional; live signature from `sendTransaction` overrides the mock.
 * @param amounts - Optional swap amounts used to tailor the transaction response.
 */
export async function mockGetUSDCSOLTransaction(
  mockServer: Mockttp,
  signatureHolder?: SignatureHolder,
  amounts?: UsdcToSolSwapAmounts,
) {
  const resp = await readResponseJsonFile('usdcSolTransaction.json');
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getTransaction',
    })
    .thenCallback(() => {
      const json = JSON.parse(
        JSON.stringify(resp),
      ) as UsdcToSolTransactionResponse;
      if (signatureHolder?.value) {
        json.result.transaction.signatures = [signatureHolder.value];
      }
      if (amounts) {
        applyUsdcToSolSwapAmounts(json, amounts);
      }
      return {
        statusCode: 200,
        json,
      };
    });
}

export async function mockGetSOLUSDCTransaction(
  mockServer: Mockttp,
  signatureHolder?: SignatureHolder,
) {
  const resp = await readResponseJsonFile('solUsdcTransaction.json');
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getTransaction',
    })
    .thenCallback(() => {
      const json = JSON.parse(JSON.stringify(resp));
      if (signatureHolder?.value) {
        json.result.transaction.signatures = [signatureHolder.value];
      }
      return {
        statusCode: 200,
        json,
      };
    });
}

export async function mockSendSolanaTransaction(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      result:
        '3AcYfpsSaFYogY4Y4YN77MkhDgVBEgUe1vuEeqKnCMm5udTrFCyw9w17mNM8DUnHnQD2VHRFeipMUb27Q3iqMQJr',
      id: '1337',
      jsonrpc: '2.0',
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'sendTransaction',
    })
    .thenCallback(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000)); // 2 seconds delay
      return response;
    });
}

export async function mockGetFeeForMessage(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      result: { context: { slot: 5068 }, value: 5000 },
      id: '1337',
      jsonrpc: '2.0',
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getFeeForMessage',
    })
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetFeeForMessageDevnet(mockServer: Mockttp) {
  const response = {
    statusCode: 200,
    json: {
      result: { context: { slot: 5068 }, value: 5000 },
      id: '1337',
      jsonrpc: '2.0',
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_DEVNET)
    .withJsonBodyIncluding({
      method: 'getFeeForMessage',
    })
    .thenCallback(() => {
      return response;
    });
}
export async function mockGetTokenAccountsTokenProgramSwaps(
  mockServer: Mockttp,
) {
  const resp = await readResponseJsonFile('tokenAccountTokenProgram.json');
  const response = {
    statusCode: 200,
    json: resp,
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getTokenAccountsByOwner',
      params: [
        '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
        {
          programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        },
        {
          encoding: 'jsonParsed',
          commitment: 'confirmed',
        },
      ],
    })
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetTokenAccountsTokenProgram2022Swaps(
  mockServer: Mockttp,
) {
  const response = {
    statusCode: 200,
    json: {
      result: {
        context: {
          apiVersion: '2.2.14',
          slot: 343229969,
        },
        value: [
          {
            account: {
              data: {
                parsed: {
                  info: {
                    extensions: [
                      {
                        extension: 'immutableOwner',
                      },
                      {
                        extension: 'transferFeeAmount',
                        state: {
                          withheldAmount: 439972989,
                        },
                      },
                    ],
                    isNative: false,
                    mint: '7atgF8KQo4wJrD5ATGX7t1V2zVvykPJbFfNeVf1icFv1',
                    owner: '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
                    state: 'initialized',
                    tokenAmount: {
                      amount: '10559351714',
                      decimals: 2,
                      uiAmount: 105593517.14,
                      uiAmountString: '105593517.14',
                    },
                  },
                  type: 'account',
                },
                program: 'spl-token-2022',
                space: 182,
              },
              executable: false,
              lamports: 2157600,
              owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
              rentEpoch: 18446744073709551615,
              space: 182,
            },
            pubkey: 'Ep1j6MKrqJRr1XiMgaJsAfuAVwrGMJFui4A92mo6uy4P',
          },
          {
            account: {
              data: {
                parsed: {
                  info: {
                    extensions: [
                      {
                        extension: 'immutableOwner',
                      },
                      {
                        extension: 'transferFeeAmount',
                        state: {
                          withheldAmount: 20016866,
                        },
                      },
                    ],
                    isNative: false,
                    mint: 'Ey59PH7Z4BFU4HjyKnyMdWt5GGN76KazTAwQihoUXRnk',
                    owner: '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
                    state: 'initialized',
                    tokenAmount: {
                      amount: '6496613429',
                      decimals: 9,
                      uiAmount: 6.496613429,
                      uiAmountString: '6.496613429',
                    },
                  },
                  type: 'account',
                },
                program: 'spl-token-2022',
                space: 182,
              },
              executable: false,
              lamports: 2157600,
              owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
              rentEpoch: 18446744073709551615,
              space: 182,
            },
            pubkey: 'GAttXjiLSqu7CFbR5ut8qWPqmAzGnnM6eBsQbEPv74fv',
          },
          {
            account: {
              data: {
                parsed: {
                  info: {
                    extensions: [
                      {
                        extension: 'immutableOwner',
                      },
                    ],
                    isNative: false,
                    mint: 'HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC',
                    owner: '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
                    state: 'initialized',
                    tokenAmount: {
                      amount: '40066179490',
                      decimals: 9,
                      uiAmount: 40.06617949,
                      uiAmountString: '40.06617949',
                    },
                  },
                  type: 'account',
                },
                program: 'spl-token-2022',
                space: 170,
              },
              executable: false,
              lamports: 2074080,
              owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
              rentEpoch: 18446744073709551615,
              space: 170,
            },
            pubkey: '5rwKMx2FKuUF4jYUG5584wXU8utAD6Q1JUTvpTf6tyZ4',
          },
          {
            account: {
              data: {
                parsed: {
                  info: {
                    extensions: [
                      {
                        extension: 'immutableOwner',
                      },
                    ],
                    isNative: false,
                    mint: '4EXRq3Pt9qqaoR9iXw6yZYMweoDE5PGSUak5z9jfafmZ',
                    owner: '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
                    state: 'initialized',
                    tokenAmount: {
                      amount: '1',
                      decimals: 0,
                      uiAmount: 1.0,
                      uiAmountString: '1',
                    },
                  },
                  type: 'account',
                },
                program: 'spl-token-2022',
                space: 170,
              },
              executable: false,
              lamports: 2074080,
              owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
              rentEpoch: 18446744073709551615,
              space: 170,
            },
            pubkey: 'D3fMWGBgqoBP4b58H1Hs2cyiYDz7pEANgiE4RsHQBk1T',
          },
        ],
      },
      id: '1337',
      jsonrpc: '2.0',
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getTokenAccountsByOwner',
      params: [
        '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
        {
          programId: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
        },
        {
          encoding: 'jsonParsed',
          commitment: 'confirmed',
        },
      ],
    })
    .thenCallback(() => {
      return response;
    });
}

export async function mockGetTokenAccountsByOwner(
  mockServer: Mockttp,
  account: string = '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer',
  programId: string = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getTokenAccountsByOwner',
      params: [
        account,
        {
          programId,
        },
        {
          encoding: 'jsonParsed',
          commitment: 'confirmed',
        },
      ],
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: {
            context: {
              slot: 137568828,
            },
            value: [
              {
                account: {
                  data: {
                    parsed: {
                      info: {
                        isNative: false,
                        mint: '2RBko3xoz56aH69isQMUpzZd9NYHahhwC23A5F3Spkin',
                        owner: account,
                        state: 'initialized',
                        tokenAmount: {
                          amount: '6000000',
                          decimals: 6,
                          uiAmount: 6,
                          uiAmountString: '6',
                        },
                      },
                      type: 'account',
                    },
                    program: 'spl-token',
                    space: 165,
                  },
                  executable: false,
                  lamports: 2039280,
                  owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                  rentEpoch: 18446744073709552000,
                  space: 165,
                },
                pubkey: 'EzG33TbDzHVaWBqgQgHhtQSY6tcAVsWub6hBRepcsDt4',
              },
            ],
          },
        },
      };
    });
}

export async function mockGetTokenAccountsByOwnerDevnet(mockServer: Mockttp) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getTokenAccountsByOwner',
    })
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: {
            context: {
              slot: 137568828,
            },
            value: [
              {
                account: {
                  data: {
                    parsed: {
                      info: {
                        isNative: false,
                        mint: '2RBko3xoz56aH69isQMUpzZd9NYHahhwC23A5F3Spkin',
                        owner: '14BLn1WLBf3coaPj1fZ5ZqJKQArEjJHvw7rvSktGv2b5',
                        state: 'initialized',
                        tokenAmount: {
                          amount: '6000000',
                          decimals: 6,
                          uiAmount: 6,
                          uiAmountString: '6',
                        },
                      },
                      type: 'account',
                    },
                    program: 'spl-token',
                    space: 165,
                  },
                  executable: false,
                  lamports: 2039280,
                  owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                  rentEpoch: 18446744073709552000,
                  space: 165,
                },
                pubkey: 'EzG33TbDzHVaWBqgQgHhtQSY6tcAVsWub6hBRepcsDt4',
              },
            ],
          },
        },
      };
    });
}

export async function mockGetTokenAccountInfo(mockServer: Mockttp) {
  console.log('mockGetTokenAccountInfo');
  const response = {
    statusCode: 200,
    json: {
      id: '1337',
      jsonrpc: '2.0',
      result: {
        context: {
          apiVersion: '2.0.21',
          slot: 317161313,
        },
        value: {
          data: ['', 'base58'],
          executable: false,
          lamports: 5312114,
          owner: '11111111111111111111111111111111',
          rentEpoch: 18446744073709551615,
          space: 0,
        },
      },
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getAccountInfo',
    })
    .thenCallback(() => {
      return response;
    });
}

/**
 * Mocks getAccountInfo for SPL token mint accounts (USDC and WSOL).
 * Must be registered AFTER mockGetTokenAccountInfo (LIFO priority)
 * so mint queries get the correct SPL token mint layout.
 *
 * @param mockServer - The mockttp server instance.
 */
export async function mockGetMintAccountInfo(mockServer: Mockttp) {
  const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const WSOL_MINT = 'So11111111111111111111111111111111111111112';

  // 82-byte SPL Token Mint layout encoded as base64
  // USDC: decimals=6, isInitialized=true, mintAuthority=Some, freezeAuthority=Some
  const USDC_MINT_DATA =
    'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKByThgJAAAGAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
  // WSOL: decimals=9, isInitialized=true, mintAuthority=None, freezeAuthority=None
  const WSOL_MINT_DATA =
    'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//9jp7O24A0JAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

  const mintDataMap: Record<string, string> = {
    [USDC_MINT]: USDC_MINT_DATA,
    [WSOL_MINT]: WSOL_MINT_DATA,
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getAccountInfo',
    })
    .always()
    .thenCallback(async (req) => {
      const body = (await req.body.getJson()) as {
        params?: [string];
      };
      const address = body?.params?.[0] ?? '';
      const mintData = mintDataMap[address];

      if (mintData) {
        return {
          statusCode: 200,
          json: {
            id: '1337',
            jsonrpc: '2.0',
            result: {
              context: {
                apiVersion: '2.0.21',
                slot: 317161313,
              },
              value: {
                data: [mintData, 'base64'],
                executable: false,
                lamports: 5312114,
                owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                rentEpoch: 18446744073709551615,
                space: 82,
              },
            },
          },
        };
      }

      // Fallback: generic system account (same as mockGetTokenAccountInfo)
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: {
            context: {
              apiVersion: '2.0.21',
              slot: 317161313,
            },
            value: {
              data: ['', 'base58'],
              executable: false,
              lamports: 5312114,
              owner: '11111111111111111111111111111111',
              rentEpoch: 18446744073709551615,
              space: 0,
            },
          },
        },
      };
    });
}

export async function mockGetAccountInfoDevnet(mockServer: Mockttp) {
  console.log('mockGetAccountInfoDevnet');
  const response = {
    statusCode: 200,
    json: {
      id: '1337',
      jsonrpc: '2.0',
      result: {
        context: {
          apiVersion: '2.0.21',
          slot: 317161313,
        },
        value: {
          data: [
            'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==',
            'base64',
          ],
          executable: false,
          lamports: 1124837338893,
          owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
          rentEpoch: 18446744073709551615,
          space: 82,
        },
      },
    },
  };
  return await mockServer
    .forPost(SOLANA_URL_REGEX_DEVNET)
    .withJsonBodyIncluding({
      method: 'getAccountInfo',
    })
    .withBodyIncluding('So11111111111111111111111111111111111111112')
    .thenCallback(() => {
      return response;
    });
}

/**
 * Mocks bridge quote responses for both REST (`getQuote`) and SSE (`getQuoteStream`).
 * Solana swap E2E uses the REST path; other flows may still use SSE.
 *
 * @param mockServer - Mockttp server.
 * @param quotes - Quote payloads returned by both endpoints.
 * @param query - Optional query parameters a request must carry to be served,
 * e.g. `{ destTokenAddress }`. Register narrower rules first: Mockttp serves
 * the first matching `.always()` rule.
 */
export async function mockBridgeQuotes(
  mockServer: Mockttp,
  quotes: unknown[],
  query: Record<string, string> = {},
): Promise<MockedEndpoint[]> {
  const forQuoteRequest = (url: RegExp) => {
    const rule = mockServer.forGet(url);
    return Object.keys(query).length ? rule.withQuery(query) : rule;
  };

  return [
    await forQuoteRequest(BRIDGE_GET_QUOTE_API)
      .always()
      .thenCallback(() => ({
        statusCode: 200,
        json: quotes,
      })),
    await forQuoteRequest(BRIDGE_GET_QUOTE_STREAM_API)
      .always()
      .thenStream(
        200,
        mockSseEventSource(quotes as unknown[]),
        SSE_RESPONSE_HEADER,
      ),
  ];
}

export async function mockNoQuotesAvailable(
  mockServer: Mockttp,
): Promise<MockedEndpoint[]> {
  return mockBridgeQuotes(mockServer, []);
}

/**
 * Mocks the REST and streaming bridge quote responses for a USDC → SOL swap.
 * Optional amounts keep the quote, fee, minimum received amount, and route
 * steps consistent with a customized transaction fixture.
 *
 * @param mockServer - Mockttp server used to register the quote endpoints.
 * @param amounts - Optional raw token amounts for a customized swap response.
 * @param query - Optional query parameters a request must carry to be served.
 * @returns The mocked REST and streaming bridge quote endpoints.
 */
export async function mockQuoteFromUSDCtoSOL(
  mockServer: Mockttp,
  amounts?: UsdcToSolSwapAmounts,
  query: Record<string, string> = {},
): Promise<MockedEndpoint[]> {
  const quoteUsdcToSol = (await readResponseJsonFile(
    'quoteUsdcToSol.json',
  )) as UsdcToSolQuoteResponse;

  if (amounts) {
    quoteUsdcToSol.forEach(({ quote }) => {
      quote.srcTokenAmount = amounts.sourceTokenAmount;
      quote.destTokenAmount = amounts.destinationTokenAmount;
      quote.minDestTokenAmount = amounts.minimumDestinationTokenAmount;
      quote.feeData.metabridge.amount = amounts.feeTokenAmount;
      quote.steps.forEach((step) => {
        step.srcAmount = amounts.sourceTokenAmount;
        step.destAmount = amounts.destinationTokenAmount;
      });
    });
  }

  return mockBridgeQuotes(mockServer, quoteUsdcToSol, query);
}

export async function mockQuoteFromSoltoUSDC(
  mockServer: Mockttp,
  query: Record<string, string> = {},
): Promise<MockedEndpoint[]> {
  const quoteSolToUsdc = await readResponseJsonFile('quoteSolToUsdc.json');
  return mockBridgeQuotes(mockServer, quoteSolToUsdc as unknown[], query);
}

export async function mockGetMultipleAccounts(mockServer: Mockttp) {
  console.log('mockgetMultipleAccounts');

  // The swap V0 transactions reference ALT indices up to 246 (0-based),
  // so we need at least 247 entries.
  const NUM_ALT_ADDRESSES = 247;
  const dummyAddresses: string[] = [];
  for (let i = 0; i < NUM_ALT_ADDRESSES; i++) {
    // Produce deterministic base58-like 32-byte addresses
    const buf = Buffer.alloc(32);
    buf[0] = (i + 1) % 256;
    buf[1] = Math.floor((i + 1) / 256) % 256;
    buf[31] = 1;
    dummyAddresses.push(buf.toString('base64'));
  }

  const altAccountEntry = {
    data: {
      parsed: {
        info: {
          addresses: dummyAddresses,
          authority: '9RAufBfjGQjDfrwxeyKmZWPADHSb8HcoqCdrmpqvCr1g',
          deactivationSlot: '18446744073709551615',
          lastExtendedSlot: '330440295',
          lastExtendedSlotStartIndex: 0,
        },
        type: 'lookupTable',
      },
      program: 'address-lookup-table',
      space: 56 + NUM_ALT_ADDRESSES * 32,
    },
    executable: false,
    lamports: 58296960,
    owner: 'AddressLookupTab1e1111111111111111111111111',
    rentEpoch: 18446744073709551615,
    space: 56 + NUM_ALT_ADDRESSES * 32,
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({
      method: 'getMultipleAccounts',
    })
    .thenCallback(async (req) => {
      const body = (await req.body.getJson()) as {
        params?: [string[]];
      };
      const requestedAccounts = body?.params?.[0] ?? [];
      // Return one ALT entry per requested account
      const value = requestedAccounts.map(() => altAccountEntry);
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: {
            context: { apiVersion: '2.1.21', slot: 341693911 },
            value,
          },
        },
      };
    });
}

export async function mockSecurityAlertSwap(mockServer: Mockttp) {
  console.log('mockSecurityAlertSwap');
  const securityAlertSwapResponse = await readResponseJsonFile(
    'securityAlertSwap.json',
  );
  const response = {
    statusCode: 200,
    json: securityAlertSwapResponse,
  };
  return await mockServer
    .forPost(SECURITY_ALERT_BRIDGE_URL_REGEX)
    .thenCallback(() => {
      return response;
    });
}

/**
 * Answers the Security Alerts scan with a non-retryable 400.
 *
 * The Snap scans through a fetch policy that retries 5xx, 408, 425 and 429
 * responses with exponential backoff, so a transient mock would keep the
 * confirmation waiting for minutes before it renders its error copy. A 400 is
 * not retryable, so the copy shows up straight away.
 *
 * @param mockServer - The mock server.
 * @returns The mocked endpoint.
 */
export async function mockSecurityAlertsScanBadRequest(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockServer
    .forPost(SECURITY_ALERT_BRIDGE_URL_REGEX)
    .always()
    .thenCallback(() => ({ statusCode: 400, json: { error: 'Bad Request' } }));
}

export async function mockPriceApiSpotPriceSwap(mockServer: Mockttp) {
  return await mockServer
    .forGet(SPOT_PRICE_API)
    .always()
    .thenCallback(() => {
      return {
        statusCode: 200,
        json: {
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v':
            {
              id: 'usd-coin',
              price: 0.999761,
              usd: 0.999761,
            },
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501': {
            id: 'solana',
            price: 168.88,
            usd: 168.88,
          },
        },
      };
    });
}

export const SOLANA_BRIDGE_TOKENS = [
  {
    address: '0x0000000000000000000000000000000000000000',
    chainId: 1151111081099710,
    assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
    symbol: 'SOL',
    decimals: 9,
    name: 'SOL',
    aggregators: [],
    occurrences: 100,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44/501.png',
    metadata: {},
  },
  {
    address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    chainId: 1151111081099710,
    assetId:
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    symbol: 'USDC',
    decimals: 6,
    name: 'USD Coin',
    coingeckoId: 'usd-coin',
    aggregators: ['orca', 'jupiter', 'coinGecko', 'lifi'],
    occurrences: 4,
    iconUrl:
      'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v.png',
    metadata: {},
  },
];

export async function mockBridgeGetTokens(mockServer: Mockttp) {
  return await bridgeGetTokensPopular.rule(mockServer).thenCallback(() => {
    return {
      statusCode: 200,
      json: SOLANA_BRIDGE_TOKENS,
    };
  });
}

export async function mockBridgeSearchTokens(mockServer: Mockttp) {
  return await bridgeGetTokensSearch.rule(mockServer).thenCallback(() => {
    return {
      statusCode: 200,
      json: {
        data: SOLANA_BRIDGE_TOKENS,
        pageInfo: {
          hasNextPage: false,
          endCursor: null,
        },
      },
    };
  });
}

const SOL_TOKEN_INFO = {
  address: '0x0000000000000000000000000000000000000000',
  chainId: 1151111081099710,
  symbol: 'SOL',
  decimals: 9,
  name: 'SOL',
  coinKey: 'SOL',
  logoURI: '',
  priceUSD: '168.88',
};

const USDC_TOKEN_INFO = {
  address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  chainId: 1151111081099710,
  symbol: 'USDC',
  decimals: 6,
  name: 'USD Coin',
  coinKey: 'USDC',
  logoURI: '',
  priceUSD: '1.0',
};

/**
 * Mocks the Bridge getTxStatus endpoint to return a COMPLETE status.
 *
 * `srcChain.txHash` must match the signature from `sendTransaction` (see
 * {@link mockSendSwapSolanaTransaction}) or bridge activity will not merge with
 * the snap transaction and the activity list can stay empty.
 *
 * @param mockServer - The mockttp server instance.
 * @param direction - Swap direction (default SOL → USDC).
 * @param signatureHolder - When non-empty after submit, used as `srcChain.txHash`.
 * @param amounts - Optional USDC → SOL amounts returned by the status endpoint.
 */
export async function mockBridgeTxStatus(
  mockServer: Mockttp,
  direction: 'SOL_TO_USDC' | 'USDC_TO_SOL' = 'SOL_TO_USDC',
  signatureHolder?: SignatureHolder,
  amounts?: UsdcToSolSwapAmounts,
) {
  const isSolToUsdc = direction === 'SOL_TO_USDC';
  return await bridgeGetTxStatus.rule(mockServer).thenCallback(() => {
    const fallbackHash = isSolToUsdc
      ? SOL_TO_USDC_SWAP_SIGNATURE
      : USDC_TO_SOL_SWAP_SIGNATURE;
    const srcTxHash =
      signatureHolder?.value && signatureHolder.value.length > 0
        ? signatureHolder.value
        : fallbackHash;
    console.log('mockBridgeTxStatus', direction, { srcTxHash });
    return {
      statusCode: 200,
      json: {
        status: 'COMPLETE',
        isExpectedToken: true,
        bridge: 'lifi',
        srcChain: {
          chainId: 1151111081099710,
          txHash: srcTxHash,
          amount: isSolToUsdc
            ? '1000000000'
            : (amounts?.sourceTokenAmount ?? '991250'),
          token: isSolToUsdc ? SOL_TOKEN_INFO : USDC_TOKEN_INFO,
        },
        destChain: {
          chainId: 1151111081099710,
          txHash: '',
          amount: isSolToUsdc
            ? '136900000'
            : (amounts?.destinationTokenAmount ?? '5836864'),
          token: isSolToUsdc ? USDC_TOKEN_INFO : SOL_TOKEN_INFO,
        },
      },
    };
  });
}

const WALLET_ADDRESS = '4tE76eixEgyJDrdykdWJR1XBkzUk4cLMvqjR2xVJUxer';

const USDC_CAIP19 =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const USDC_TOKEN_ACCOUNT_PUBKEY =
  'F77xG4vz2CJeMxxAmFW8pvPx2c5Uk75pksr6Wwx6HFhV';

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const USDC_BALANCE_AMOUNT = '8908267';

/**
 * Returns the USDC token account for SPL Token program queries.
 * For Token2022 program queries, returns empty.
 *
 * @param mockServer - The mockttp server instance.
 * @param signatureHolder - Optional. When provided, USDC is only returned after swap submission.
 */
export async function mockGetTokenAccountsUSDCOnly(
  mockServer: Mockttp,
  signatureHolder?: SignatureHolder,
) {
  const usdcAccount = {
    account: {
      data: {
        parsed: {
          info: {
            isNative: false,
            mint: USDC_MINT,
            owner: WALLET_ADDRESS,
            state: 'initialized',
            tokenAmount: {
              amount: USDC_BALANCE_AMOUNT,
              decimals: 6,
              uiAmount: 8.908267,
              uiAmountString: '8.908267',
            },
          },
          type: 'account',
        },
        program: 'spl-token',
        space: 165,
      },
      executable: false,
      lamports: 2039280,
      owner: SOLANA_TOKEN_PROGRAM,
      rentEpoch: 18446744073709552000,
      space: 165,
    },
    pubkey: USDC_TOKEN_ACCOUNT_PUBKEY,
  };

  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({ method: 'getTokenAccountsByOwner' })
    .always()
    .thenCallback(async (req) => {
      const body = (await req.body.getText()) ?? '';
      const isSplToken = body.includes(SOLANA_TOKEN_PROGRAM);
      const shouldReturn = !signatureHolder || signatureHolder.value !== '';
      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: {
            context: { apiVersion: '2.2.14', slot: 343229969 },
            value: isSplToken && shouldReturn ? [usdcAccount] : [],
          },
        },
      };
    });
}

/**
 * Mocks getTokenAccountBalance for the USDC token account.
 * The snap calls this to get the exact balance of a discovered SPL token account.
 *
 * @param mockServer - The mockttp server instance.
 */
export async function mockGetTokenAccountBalance(mockServer: Mockttp) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withJsonBodyIncluding({ method: 'getTokenAccountBalance' })
    .always()
    .thenCallback(() => ({
      statusCode: 200,
      json: {
        id: '1337',
        jsonrpc: '2.0',
        result: {
          context: { apiVersion: '2.2.14', slot: 343229969 },
          value: {
            amount: USDC_BALANCE_AMOUNT,
            decimals: 6,
            uiAmount: 8.908267,
            uiAmountString: '8.908267',
          },
        },
      },
    }));
}

/** Tokens API v3/assets: only these CAIP assets are mocked (see btc/mocks/tokens-api). */
const MOCK_TOKEN_API_BTC_CAIP_ASSET_ID =
  'bip122:000000000019d6689c085ae165831e93/slip44:0';
const MOCK_TOKEN_API_SOL_CAIP_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';
const MOCK_TOKEN_API_TRON_NATIVE_ASSET_ID = 'tron:728126428/slip44:195';

/**
 * Mocks GET /v3/assets for the Tokens API. Returns metadata only for Ethereum
 * (chain 1337), Solana native, USD Coin on Solana, Bitcoin, and Tron native —
 * matching requested `assetIds` query params.
 *
 * @param mockServer - The mockttp server instance.
 */
export async function mockTokenApiAssets(mockServer: Mockttp) {
  return await tokensV3Assets
    .rule(mockServer)
    .always()
    .thenCallback((request) => {
      const url = new URL(request.url);
      const assetIds = url.searchParams.getAll('assetIds').join(',');

      const results: {
        assetId: string;
        name: string;
        symbol: string;
        decimals: number;
        iconUrl: string;
        coingeckoId: string;
      }[] = [];

      if (assetIds.includes('eip155:1337')) {
        results.push({
          assetId: 'eip155:1337/slip44:1',
          name: 'Ethereum',
          symbol: 'ETH',
          decimals: 18,
          iconUrl:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1337/slip44/60.png',
          coingeckoId: 'ethereum',
        });
      }

      if (assetIds.includes('bip122:000000000019d6689c085ae165831e93')) {
        results.push({
          assetId: MOCK_TOKEN_API_BTC_CAIP_ASSET_ID,
          name: 'Bitcoin',
          symbol: 'BTC',
          decimals: 8,
          iconUrl:
            'https://static.cx.metamask.io/api/v1/tokenIcons/bip122/000000000019d6689c085ae165831e93/slip44/0.png',
          coingeckoId: 'bitcoin',
        });
      }

      if (assetIds.includes('solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp')) {
        results.push({
          assetId: MOCK_TOKEN_API_SOL_CAIP_ASSET_ID,
          name: 'Solana',
          symbol: 'SOL',
          decimals: 9,
          iconUrl:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44/501.png',
          coingeckoId: 'solana',
        });
      }

      if (assetIds.includes('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')) {
        results.push({
          assetId: USDC_CAIP19,
          name: 'USD Coin',
          symbol: 'USDC',
          decimals: 6,
          iconUrl:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v.png',
          coingeckoId: 'usd-coin',
        });
      }

      if (assetIds.includes('tron:728126428')) {
        results.push({
          assetId: MOCK_TOKEN_API_TRON_NATIVE_ASSET_ID,
          name: 'Tron',
          symbol: 'TRX',
          decimals: 6,
          iconUrl:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/tron/728126428/slip44/195.png',
          coingeckoId: 'tron',
        });
      }

      return { statusCode: 200, json: results };
    });
}

/**
 * Only returns swap signatures for the wallet address and only after the
 * swap has been submitted. Returns empty for token account addresses to
 * prevent the snap from processing redundant transactions during asset discovery.
 *
 * @param mockServer - The mockttp server instance.
 * @param signatureHolder - Shared holder for the dynamic signature.
 */
export async function mockGetSignaturesForWalletOnly(
  mockServer: Mockttp,
  signatureHolder: SignatureHolder,
) {
  return await mockServer
    .forPost(SOLANA_URL_REGEX_MAINNET)
    .withBodyIncluding('getSignaturesForAddress')
    .thenCallback(async (req) => {
      const body = (await req.body.getText()) ?? '';
      const isWalletAddress = body.includes(WALLET_ADDRESS);
      const swapSubmitted = signatureHolder.value !== '';

      if (!isWalletAddress || !swapSubmitted) {
        return {
          statusCode: 200,
          json: { id: '1337', jsonrpc: '2.0', result: [] },
        };
      }

      return {
        statusCode: 200,
        json: {
          id: '1337',
          jsonrpc: '2.0',
          result: [
            {
              blockTime: 1748363309,
              confirmationStatus: 'finalized',
              err: null,
              memo: null,
              signature: signatureHolder.value,
              slot: 342840492,
            },
          ],
        },
      };
    });
}

export const SHOW_SWAP_SNAP_CONFIRMATION = false;

export const SOLANA_DEFAULT_DAPP_OPTIONS = {
  numberOfTestDapps: 1,
  customDappPaths: [DAPP_PATH.TEST_SNAPS],
};

export type SolanaMockOptions = {
  mockGetTransactionSuccess?: boolean;
  mockGetTransactionFailed?: boolean;
  mockTokenAccountAccountInfo?: boolean;
  balance?: number;
  mockSwapUSDtoSOL?: boolean;
  mockSwapSOLtoUSDC?: boolean;
  mockSwapWithNoQuotes?: boolean;
  walletConnect?: boolean;
  mockSecurityAlertsScanError?: boolean;
  withProtocolSnap?: boolean;
  withCustomMocks?: (
    mockServer: Mockttp,
  ) =>
    | Promise<MockedEndpoint[] | MockedEndpoint>
    | MockedEndpoint[]
    | MockedEndpoint;
};

export function buildSolanaTestSpecificMock(options: SolanaMockOptions = {}) {
  const {
    mockGetTransactionSuccess,
    mockGetTransactionFailed,
    mockTokenAccountAccountInfo = true,
    balance,
    mockSwapUSDtoSOL,
    mockSwapSOLtoUSDC,
    mockSwapWithNoQuotes,
    walletConnect = false,
    mockSecurityAlertsScanError = false,
    withProtocolSnap,
    withCustomMocks,
  } = options;

  return async (mockServer: Mockttp): Promise<MockedEndpoint[]> => {
    const mockList: MockedEndpoint[] = [];
    const isExecutedSwapScenario = Boolean(
      mockSwapUSDtoSOL || mockSwapSOLtoUSDC,
    );
    const isSwapScenario = Boolean(
      isExecutedSwapScenario || mockSwapWithNoQuotes,
    );

    mockList.push(await simulateSolanaTransaction(mockServer));
    if (walletConnect) {
      mockList.push(await mockGetTokenAccountsByOwnerDevnet(mockServer));
      mockList.push(await mockGetAccountInfoDevnet(mockServer));
    }
    if (mockSecurityAlertsScanError) {
      mockList.push(await mockSecurityAlertsScanBadRequest(mockServer));
    }
    mockList.push(await mockGetMultipleAccounts(mockServer));
    if (mockGetTransactionSuccess) {
      mockList.push(await mockSendSolanaTransaction(mockServer));
      mockList.push(await mockGetSuccessSignaturesForAddress(mockServer));
      mockList.push(await mockGetSuccessTransaction(mockServer));
    }
    if (mockGetTransactionFailed) {
      mockList.push(await mockSendSolanaFailedTransaction(mockServer));
      mockList.push(await mockGetFailedSignaturesForAddress(mockServer));
      mockList.push(await mockGetFailedTransaction(mockServer));
    }

    if (!isExecutedSwapScenario) {
      mockList.push(await mockGetSuccessSignaturesForAddress(mockServer));
    }
    mockList.push(await mockSolanaBalanceQuote({ mockServer, balance }));

    mockList.push(
      await mockGetMinimumBalanceForRentExemption(mockServer),
      await mockMultiCoinPrice(mockServer),
      await mockGetLatestBlockhash(mockServer),
      await mockGetFeeForMessage(mockServer),
      isSwapScenario
        ? await mockPriceApiSpotPriceSwap(mockServer)
        : await mockPriceApiSpotPrice(mockServer),
      await mockPriceApiExchangeRates(mockServer),
      await mockClientSideDetectionApi(mockServer),
      await mockPhishingDetectionApi(mockServer),
    );

    if (mockTokenAccountAccountInfo) {
      await mockGetTokenAccountInfo(mockServer);
    }

    mockList.push(
      ...(await mockTokensV2SupportedNetworks(mockServer)),
      await mockTokensV3Assets(mockServer),
      await mockAccountsApi(mockServer),
      await mockGetMultipleAccounts(mockServer),
      await mockGetAccountInfoDevnet(mockServer),
    );

    if (mockSwapWithNoQuotes) {
      mockList.push(await mockBridgeGetTokens(mockServer));
      mockList.push(await mockBridgeSearchTokens(mockServer));
      mockList.push(...(await mockNoQuotesAvailable(mockServer)));
    }
    if (mockSwapUSDtoSOL) {
      mockList.push(
        ...(await mockQuoteFromUSDCtoSOL(mockServer)),
        await mockSendSwapSolanaTransaction(mockServer),
        await mockGetUSDCSOLTransaction(mockServer),
        await mockSecurityAlertSwap(mockServer),
        await mockGetSignaturesSuccessSwap(
          mockServer,
          USDC_TO_SOL_SWAP_SIGNATURE,
        ),
        await mockBridgeGetTokens(mockServer),
        await mockBridgeSearchTokens(mockServer),
      );
    }
    if (mockSwapSOLtoUSDC) {
      mockList.push(
        ...(await mockQuoteFromSoltoUSDC(mockServer)),
        await mockSendSwapSolanaTransaction(
          mockServer,
          undefined,
          SOL_TO_USDC_SWAP_SIGNATURE,
        ),
        await mockGetSOLUSDCTransaction(mockServer),
        await mockSecurityAlertSwap(mockServer),
        await mockGetSignaturesSuccessSwap(
          mockServer,
          SOL_TO_USDC_SWAP_SIGNATURE,
        ),
        await mockBridgeGetTokens(mockServer),
        await mockBridgeSearchTokens(mockServer),
      );
    }

    if (withProtocolSnap) {
      mockList.push(await mockProtocolSnap(mockServer));
    }
    if (withCustomMocks) {
      const customMocksResult = await withCustomMocks(mockServer);
      if (customMocksResult) {
        if (Array.isArray(customMocksResult)) {
          mockList.push(...customMocksResult.filter((m) => m));
        } else {
          mockList.push(customMocksResult);
        }
      }
    }
    return mockList;
  };
}

// Static Solana JSON-RPC builders for read-only flows that do not start a
// local `solana-test-validator`. They are composed by
// `mockStaticSolanaBlockchainCalls` in `fixtures/with-solana-fixtures.ts`.

/** Token account as served by the static `getTokenAccountsByOwner` mock. */
export type SolanaStaticTokenAccount = {
  /** UI amount, e.g. `"12.5"`. */
  amount: string;
  decimals: number;
  mint: string;
  owner: string;
  pubkey: string;
};

type SolanaRpcRequest = { id?: number | string; params?: unknown[] };

const SOLANA_RPC_ANY_NETWORK_REGEX =
  /^https:\/\/solana-(mainnet|devnet)\.infura\.io\/v3\/.*/u;
const STATIC_RPC_CONTEXT = { apiVersion: '2.2.14', slot: 343229969 };
const STATIC_BLOCKHASH = '6E9FiVcuvavWyKTfYC7N9ezJWkNgJVQsroDTHvqApncg';
const STATIC_LAST_VALID_BLOCK_HEIGHT = 341034515;
const STATIC_NETWORK_FEE_LAMPORTS = 5000;
/**
 * Swap transactions are versioned (V0) and reference address lookup tables
 * with up to 247 entries. Any account lookup returns a table that large.
 */
const ADDRESS_LOOKUP_TABLE_SIZE = 247;
/** Signature returned for any broadcast transaction. */
const BROADCAST_SIGNATURE =
  '3dcsK2iXLKHqb5v3bboQvvd7LScajnXENhhxeje2tn3cgQ9e4YJZc7h5QFRypTmYwccAzy4DUskt6R9mXib3Tu1D';

/**
 * Registers an `.always()` JSON-RPC rule on the Solana provider URLs, so it
 * keeps answering the Snap's repeated polling.
 *
 * @param mockServer - The mockttp server instance.
 * @param method - JSON-RPC method to answer.
 * @param getResult - Builds the `result` payload from the request.
 * @returns The registered mocked endpoint.
 */
async function mockSolanaRpcMethod(
  mockServer: Mockttp,
  method: string,
  getResult: (body: SolanaRpcRequest, rawBody: string) => unknown,
): Promise<MockedEndpoint> {
  return await mockServer
    .forPost(SOLANA_RPC_ANY_NETWORK_REGEX)
    .withJsonBodyIncluding({ method })
    .always()
    .thenCallback(async (request) => {
      const rawBody = (await request.body.getText()) ?? '{}';
      const body = JSON.parse(rawBody) as SolanaRpcRequest;
      return {
        statusCode: 200,
        json: {
          id: body.id ?? '1337',
          jsonrpc: '2.0',
          result: getResult(body, rawBody),
        },
      };
    });
}

function toTokenAmount({ amount, decimals }: SolanaStaticTokenAccount) {
  return {
    amount: toRawTokenAmount(amount, decimals).toString(),
    decimals,
    uiAmount: Number(amount),
    uiAmountString: amount,
  };
}

/** Builds an address lookup table account holding deterministic dummy addresses. */
function buildAddressLookupTableAccount() {
  const addresses = Array.from(
    { length: ADDRESS_LOOKUP_TABLE_SIZE },
    (_, i) => {
      const buffer = Buffer.alloc(32);
      buffer[0] = (i + 1) % 256;
      buffer[1] = Math.floor((i + 1) / 256) % 256;
      buffer[31] = 1;
      return buffer.toString('base64');
    },
  );
  const space = 56 + ADDRESS_LOOKUP_TABLE_SIZE * 32;

  return {
    data: {
      parsed: {
        info: {
          addresses,
          authority: '9RAufBfjGQjDfrwxeyKmZWPADHSb8HcoqCdrmpqvCr1g',
          deactivationSlot: '18446744073709551615',
          lastExtendedSlot: '330440295',
          lastExtendedSlotStartIndex: 0,
        },
        type: 'lookupTable',
      },
      program: 'address-lookup-table',
      space,
    },
    executable: false,
    lamports: 58296960,
    owner: 'AddressLookupTab1e1111111111111111111111111',
    rentEpoch: 18446744073709551615,
    space,
  };
}

/** `getBalance`, answered from each fixture account's native SOL balance (lamports). */
export async function mockSolanaGetBalance(
  mockServer: Mockttp,
  balanceByAddress: Map<string, number>,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(mockServer, 'getBalance', ({ params }) => ({
    context: STATIC_RPC_CONTEXT,
    value: balanceByAddress.get(String(params?.[0])) ?? 0,
  }));
}

/** `getTokenAccountsByOwner`, answered from the fixture SPL token balances. */
export async function mockSolanaGetTokenAccountsByOwner(
  mockServer: Mockttp,
  tokenAccounts: SolanaStaticTokenAccount[],
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(
    mockServer,
    'getTokenAccountsByOwner',
    ({ params }, rawBody) => ({
      context: STATIC_RPC_CONTEXT,
      // Only the SPL Token program is populated; Token-2022 queries are empty.
      value: rawBody.includes(SOLANA_TOKEN_PROGRAM)
        ? tokenAccounts
            .filter(({ owner }) => owner === params?.[0])
            .map((account) => ({
              pubkey: account.pubkey,
              account: {
                data: {
                  parsed: {
                    info: {
                      isNative: false,
                      mint: account.mint,
                      owner: account.owner,
                      state: 'initialized',
                      tokenAmount: toTokenAmount(account),
                    },
                    type: 'account',
                  },
                  program: 'spl-token',
                  space: TOKEN_ACCOUNT_SIZE,
                },
                executable: false,
                lamports: TOKEN_ACCOUNT_LAMPORTS,
                owner: SOLANA_TOKEN_PROGRAM,
                rentEpoch: 18446744073709552000,
                space: TOKEN_ACCOUNT_SIZE,
              },
            }))
        : [],
    }),
  );
}

/** `getTokenAccountBalance`, answered for a fixture token account by pubkey. */
export async function mockSolanaGetTokenAccountBalance(
  mockServer: Mockttp,
  tokenAccounts: SolanaStaticTokenAccount[],
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(
    mockServer,
    'getTokenAccountBalance',
    ({ params }) => {
      const account = tokenAccounts.find(
        ({ pubkey }) => pubkey === params?.[0],
      );
      return {
        context: STATIC_RPC_CONTEXT,
        value: account ? toTokenAmount(account) : undefined,
      };
    },
  );
}

/** `getSignaturesForAddress`, answered with no transaction history. */
export async function mockSolanaGetSignaturesForAddress(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(
    mockServer,
    'getSignaturesForAddress',
    () => [],
  );
}

/** `getLatestBlockhash`, answered with a fixed blockhash. */
export async function mockSolanaGetLatestBlockhash(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(mockServer, 'getLatestBlockhash', () => ({
    context: STATIC_RPC_CONTEXT,
    value: {
      blockhash: STATIC_BLOCKHASH,
      lastValidBlockHeight: STATIC_LAST_VALID_BLOCK_HEIGHT,
    },
  }));
}

/** `getMinimumBalanceForRentExemption`, answered with the rent-exempt minimum. */
export async function mockSolanaGetMinimumBalanceForRentExemption(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(
    mockServer,
    'getMinimumBalanceForRentExemption',
    () => MINIMUM_BALANCE_FOR_RENT_EXEMPTION,
  );
}

/** `getFeeForMessage`, answered with a flat 5000-lamport fee. */
export async function mockSolanaGetFeeForMessage(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(mockServer, 'getFeeForMessage', () => ({
    context: STATIC_RPC_CONTEXT,
    value: STATIC_NETWORK_FEE_LAMPORTS,
  }));
}

/** `simulateTransaction`, answered with a successful simulation. */
export async function mockSolanaSimulateTransaction(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(mockServer, 'simulateTransaction', () => ({
    context: STATIC_RPC_CONTEXT,
    value: {
      accounts: null,
      err: null,
      innerInstructions: null,
      logs: [],
      replacementBlockhash: {
        blockhash: STATIC_BLOCKHASH,
        lastValidBlockHeight: STATIC_LAST_VALID_BLOCK_HEIGHT,
      },
      returnData: null,
      unitsConsumed: 4794,
    },
  }));
}

/** `getMultipleAccounts`, answered with address lookup tables for each requested account. */
export async function mockSolanaGetMultipleAccounts(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(
    mockServer,
    'getMultipleAccounts',
    ({ params }) => ({
      context: STATIC_RPC_CONTEXT,
      value: ((params?.[0] as string[] | undefined) ?? []).map(() =>
        buildAddressLookupTableAccount(),
      ),
    }),
  );
}

/** `sendTransaction`, answered with a fixed signature so the swap UI submit does not error. */
export async function mockSolanaSendTransaction(
  mockServer: Mockttp,
): Promise<MockedEndpoint> {
  return await mockSolanaRpcMethod(
    mockServer,
    'sendTransaction',
    () => BROADCAST_SIGNATURE,
  );
}

// Solana swap bridge mocks. Used as `testSpecificMock` of
// `withSolanaFixtures({ localNode: false })`, mirroring `mockTronSwapApis`.

const SOLANA_BRIDGE_CHAIN_ID = 1151111081099710;

/** Jupiter (JUP), a second SPL token to swap to. */
const JUP_BRIDGE_TOKEN = {
  address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  chainId: SOLANA_BRIDGE_CHAIN_ID,
  assetId: `${SOLANA_MAINNET_SCOPE}/token:JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`,
  symbol: 'JUP',
  decimals: 6,
  name: 'Jupiter',
  coingeckoId: 'jupiter-exchange-solana',
  aggregators: ['orca', 'jupiter', 'coinGecko', 'lifi'],
  occurrences: 4,
  iconUrl: `https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN.png`,
  metadata: {},
};

const SWAP_TOKENS = [...SOLANA_BRIDGE_TOKENS, JUP_BRIDGE_TOKEN];

/** 1 SOL (net of the 0.875% fee) buys this much JUP, in raw base units. */
const SOL_TO_JUP_DEST_AMOUNT = '556731211';
const SOL_TO_JUP_MIN_DEST_AMOUNT = '553947555';

type SwapQuote = {
  quote: {
    destAsset: unknown;
    destTokenAmount: string;
    minDestTokenAmount: string;
    steps: { destAsset: unknown; destAmount: string }[];
  };
};

/**
 * Serves the Solana bridge token lists (popular and search), now including
 * JUP. The shared `mockBridgeGetTokens` only answers once, which is not enough
 * when the asset picker is opened more than once.
 *
 * @param mockServer - The mockttp server instance.
 * @returns The registered mocked endpoints.
 */
async function mockSolanaSwapTokens(
  mockServer: Mockttp,
): Promise<MockedEndpoint[]> {
  return [
    await bridgeGetTokensSearch
      .rule(mockServer)
      .always()
      .thenCallback(() => ({
        statusCode: 200,
        json: {
          data: SWAP_TOKENS,
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      })),
    await bridgeGetTokensPopular
      .rule(mockServer)
      .always()
      .thenCallback(() => ({ statusCode: 200, json: SWAP_TOKENS })),
  ];
}

/**
 * Serves a quote for each swap direction the specs use, picked by the
 * request's token addresses. Narrower rules come first because Mockttp serves
 * the first matching `.always()` rule.
 *
 * - USDC → SOL
 * - SOL → JUP
 * - SOL → USDC (default)
 *
 * @param mockServer - The mockttp server instance.
 * @returns The registered mocked endpoints.
 */
async function mockSolanaSwapQuotes(
  mockServer: Mockttp,
): Promise<MockedEndpoint[]> {
  const quoteSolToUsdc = (await readResponseJsonFile(
    'quoteSolToUsdc.json',
  )) as SwapQuote[];

  const quoteSolToJup = structuredClone(quoteSolToUsdc).map((entry) => {
    entry.quote.destAsset = JUP_BRIDGE_TOKEN;
    entry.quote.destTokenAmount = SOL_TO_JUP_DEST_AMOUNT;
    entry.quote.minDestTokenAmount = SOL_TO_JUP_MIN_DEST_AMOUNT;
    entry.quote.steps.forEach((step) => {
      step.destAsset = JUP_BRIDGE_TOKEN;
      step.destAmount = SOL_TO_JUP_DEST_AMOUNT;
    });
    return entry;
  });

  return [
    ...(await mockQuoteFromUSDCtoSOL(mockServer, undefined, {
      srcTokenAddress: SOLANA_USDC.mint,
    })),
    ...(await mockBridgeQuotes(mockServer, quoteSolToJup, {
      destTokenAddress: JUP_BRIDGE_TOKEN.address,
    })),
    // Unfiltered, so it must be registered last.
    ...(await mockQuoteFromSoltoUSDC(mockServer)),
  ];
}

/**
 * Bridge APIs for a Solana swap that returns quotes: the token lists and a
 * quote per direction. Mirrors `mockTronSwapApis`. Use it as
 * `testSpecificMock` of `withSolanaFixtures({ localNode: false })`.
 *
 * @param mockServer - The mockttp server instance.
 * @returns The registered mocked endpoints.
 */
export async function mockSolanaSwapApis(
  mockServer: Mockttp,
): Promise<MockedEndpoint[]> {
  return [
    ...(await mockSolanaSwapQuotes(mockServer)),
    ...(await mockSolanaSwapTokens(mockServer)),
  ];
}

/**
 * Like {@link mockSolanaSwapApis}, but the bridge returns no quotes for any
 * pair. Mirrors `mockTronSwapApisNoQuotes`.
 *
 * @param mockServer - The mockttp server instance.
 * @returns The registered mocked endpoints.
 */
export async function mockSolanaSwapApisNoQuotes(
  mockServer: Mockttp,
): Promise<MockedEndpoint[]> {
  return [
    ...(await mockBridgeQuotes(mockServer, [])),
    ...(await mockSolanaSwapTokens(mockServer)),
  ];
}
