import type { Mockttp } from 'mockttp';
import { pad, toHex } from 'viem';
import {
  ERC20_BALANCE_OF_SELECTOR,
  MONEY_ACCOUNT_ADDRESS,
  MONAD_CHAIN_ID_DECIMAL,
  MUSD_MONAD_ADDRESS,
} from '../confirmations/metamask-pay/constants';
import { getMoneyAccountDepositConfig } from '../confirmations/metamask-pay/helpers';
import { moneyPositions } from '../../mock-response-data/api-responses';

/**
 * Vault withdrawable balance, matching the mobile Money Account withdraw
 * specs ($500, so 25% is $125 and Max is $500). Raw mUSD base units (6dp).
 */
export const WITHDRAWABLE_MUSD_BASE_UNITS = '500000000';
export const WITHDRAWABLE_USD = 500;

/** `boringVault` of the base vault in the Money vault config flag. */
const BORING_VAULT_ADDRESS = '0x1c8a336051d2024e318a229d01f9f6cf96efd316';

/**
 * Serves the Money API positions response the withdrawable balance is read
 * from. The whole balance sits in the vault (`vmusd_value_in_musd`); the
 * loose mUSD balance is zero, and the two must sum to `total_balance`.
 * `by_asset`, `total_balance_usd`, and the position identity fields are
 * required by the Money API schema; a response missing them fails validation
 * and leaves the percentage buttons disabled.
 *
 * @param server - Mockttp server.
 */
async function mockMoneyAccountPositions(server: Mockttp): Promise<void> {
  const funded = WITHDRAWABLE_MUSD_BASE_UNITS;
  // The Money API speaks snake_case; the names are the response contract.
  /* eslint-disable @typescript-eslint/naming-convention */
  const body = {
    address: MONEY_ACCOUNT_ADDRESS,
    as_of_block: 1234568,
    as_of_timestamp: new Date().toISOString(),
    data_freshness: 'live',
    indexer_lag_seconds: 0,
    balance: {
      musd_balance: '0',
      vmusd_value_in_musd: funded,
      total_balance: funded,
      by_asset: [
        {
          asset_contract_address: MUSD_MONAD_ADDRESS,
          asset_symbol: 'mUSD',
          asset_decimals: 6,
          wallet_balance: '0',
          vault_value: funded,
          total: funded,
          total_usd: String(WITHDRAWABLE_USD),
        },
      ],
      total_balance_usd: String(WITHDRAWABLE_USD),
    },
    positions: [
      {
        chain_id: MONAD_CHAIN_ID_DECIMAL,
        vault_key: 'musd',
        name: 'MetaMask USD',
        asset_symbol: 'mUSD',
        asset_decimals: 6,
        vault_address: '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae',
        shares_held: funded,
        current_rate: '1000000000000000000',
        current_value_assets: funded,
        current_value_usd: String(WITHDRAWABLE_USD),
        cost_basis_assets: funded,
        cost_basis_usd: String(WITHDRAWABLE_USD),
        realized_interest_usd: '0',
        unrealised_interest_usd: '0',
        lifetime_interest_usd: '0',
        current_apy: '0.05',
        effective_apy: '0.05',
      },
    ],
  };
  /* eslint-enable @typescript-eslint/naming-convention */

  await moneyPositions.mockRaw(server, body);
}

/**
 * Serves the vault share balance the withdraw batch builder reads on Monad to
 * pick a vault. It has no default, so without it every amount is refused as
 * insufficient. The accountant rate is mocked 1:1, so shares equal mUSD.
 *
 * @param server - Mockttp server.
 */
async function mockMoneyAccountVaultShares(server: Mockttp): Promise<void> {
  await server
    .forPost(/monad-mainnet\.infura\.io/u)
    .matching(async (request) => {
      const body = (await request.body.getJson()) as {
        method?: string;
        params?: { to?: string; data?: string }[];
      };
      const call = body?.params?.[0];
      return (
        body?.method === 'eth_call' &&
        call?.to?.toLowerCase() === BORING_VAULT_ADDRESS &&
        Boolean(call.data?.startsWith(ERC20_BALANCE_OF_SELECTOR))
      );
    })
    .always()
    .thenCallback(async (request) => {
      const body = (await request.body.getJson()) as { id?: number };
      return {
        statusCode: 200,
        json: {
          id: body.id ?? 1,
          jsonrpc: '2.0',
          result: pad(toHex(BigInt(WITHDRAWABLE_MUSD_BASE_UNITS)), {
            size: 32,
          }),
        },
      };
    });
}

/**
 * `withFixtures` options for the Money Account withdraw specs.
 *
 * Builds on the deposit fixture (Anvil Mainnet, Money flags, Relay / Monad /
 * tx-sentinel mocks) and adds the vault balance the withdraw amount is taken
 * from, plus post-quote enabled so the receive token can be chosen.
 *
 * @param options - Config options.
 * @param options.title - Test title for debugging.
 * @returns Partial `withFixtures` config.
 */
export function getMoneyAccountWithdrawConfig({ title }: { title?: string }) {
  const base = getMoneyAccountDepositConfig({
    title,
    remoteFlagOverrides: {
      // API-only keeps the amount buttons on the $500 vault balance from the
      // positions mock.
      moneyAccountBalanceSource: 'api-only',
      // eslint-disable-next-line @typescript-eslint/naming-convention
      confirmations_pay_post_quote: {
        default: {
          enabled: true,
          tokens: {
            '0x1': [
              '0x0000000000000000000000000000000000000000',
              '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            ],
          },
        },
      },
    },
  });

  return {
    ...base,
    testSpecificMock: async (server: Mockttp) => {
      await mockMoneyAccountPositions(server);
      // Before the shared Monad mock, so this rule wins for the vault read.
      await mockMoneyAccountVaultShares(server);
      await base.testSpecificMock(server);
    },
  };
}
