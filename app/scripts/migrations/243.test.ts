import { it as jestIt } from '@jest/globals';
import {
  BtcAccountType,
  BtcScope,
  EthAccountType,
  EthScope,
  SolAccountType,
  SolScope,
  TrxAccountType,
  TrxScope,
  XlmAccountType,
  XlmScope,
} from '@metamask/keyring-api';
import { cloneDeep } from 'lodash';
import { migrate, version } from './243';

const mockedCaptureException = jest.fn();

jest.mock('../../../shared/lib/sentry', () => ({
  captureException: (...args: unknown[]) => mockedCaptureException(...args),
}));

const OLD_VERSION = version - 1;

const EVM_ADDRESS = '0x6431726EEE67570BF6f0Cf892aE0a3988F03903F';
// Valid addresses, reused from `shared/lib/multichain/accounts.test.ts`.
const BTC_MAINNET_ADDRESS = 'bc1qwl8399fz829uqvqly9tcatgrgtwp3udnhxfq4k';
const BTC_TESTNET_ADDRESS = 'tb1q6rmsq3vlfdhjdhtkxlqtuhhlr6pmj09y6w43g8';

function createAccount(overrides: Record<string, unknown> = {}) {
  return {
    address: EVM_ADDRESS,
    options: {},
    methods: [],
    metadata: { name: 'Account 1' },
    ...overrides,
  };
}

function createState(accounts: Record<string, unknown>) {
  return {
    meta: { version: OLD_VERSION },
    data: {
      AccountsController: {
        internalAccounts: {
          accounts,
          selectedAccount: 'account-1',
        },
      },
      OtherController: { preserved: true },
    },
  };
}

function getAccount(
  state: ReturnType<typeof createState>,
  id: string,
): Record<string, unknown> {
  return state.data.AccountsController.internalAccounts.accounts[id] as Record<
    string,
    unknown
  >;
}

describe(`migration #${version}`, () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  jestIt('adds the missing scopes for an EVM EOA account', async () => {
    const state = createState({
      'account-1': createAccount({ type: EthAccountType.Eoa }),
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.meta.version).toBe(version);
    expect(getAccount(state, 'account-1').scopes).toStrictEqual([EthScope.Eoa]);
    expect(changedKeys).toStrictEqual(new Set(['AccountsController']));
  });

  const scopeCases: [string, string[]][] = [
    [EthAccountType.Eoa, [EthScope.Eoa]],
    [EthAccountType.Erc4337, [EthScope.Testnet]],
    [
      SolAccountType.DataAccount,
      [SolScope.Mainnet, SolScope.Testnet, SolScope.Devnet],
    ],
    [TrxAccountType.Eoa, [TrxScope.Mainnet, TrxScope.Nile, TrxScope.Shasta]],
    [XlmAccountType.Account, [XlmScope.Pubnet, XlmScope.Testnet]],
  ];

  jestIt.each(scopeCases)(
    'derives scopes for account type %s',
    async (type, expectedScopes) => {
      const state = createState({ 'account-1': createAccount({ type }) });
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(getAccount(state, 'account-1').scopes).toStrictEqual(
        expectedScopes,
      );
      expect(changedKeys).toStrictEqual(new Set(['AccountsController']));
    },
  );

  jestIt('derives Bitcoin scopes from the address', async () => {
    const state = createState({
      mainnet: createAccount({
        address: BTC_MAINNET_ADDRESS,
        type: BtcAccountType.P2wpkh,
      }),
      testnet: createAccount({
        address: BTC_TESTNET_ADDRESS,
        type: BtcAccountType.P2wpkh,
      }),
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(getAccount(state, 'mainnet').scopes).toStrictEqual([
      BtcScope.Mainnet,
    ]);
    expect(getAccount(state, 'testnet').scopes).toStrictEqual([
      BtcScope.Testnet,
    ]);
    expect(changedKeys).toStrictEqual(new Set(['AccountsController']));
  });

  jestIt('preserves accounts that already have valid scopes', async () => {
    const state = createState({
      'account-1': createAccount({
        type: EthAccountType.Eoa,
        scopes: [EthScope.Eoa],
      }),
    });
    const before = cloneDeep(state.data);
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.meta.version).toBe(version);
    expect(state.data).toStrictEqual(before);
    expect(changedKeys.size).toBe(0);
  });

  jestIt(
    'preserves valid CAIP-2 scopes that are not in the scope enums',
    async () => {
      const state = createState({
        'account-1': createAccount({
          type: EthAccountType.Erc4337,
          scopes: ['eip155:1', 'eip155:137'],
        }),
      });
      const before = cloneDeep(state.data);
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.data).toStrictEqual(before);
      expect(changedKeys.size).toBe(0);
    },
  );

  const invalidScopesCases: [unknown[], string][] = [
    [[], 'an empty array'],
    [['not-a-scope'], 'an unknown scope'],
  ];

  jestIt.each(invalidScopesCases)('replaces %s', async (scopes) => {
    const state = createState({
      'account-1': createAccount({ type: EthAccountType.Eoa, scopes }),
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(getAccount(state, 'account-1').scopes).toStrictEqual([EthScope.Eoa]);
    expect(changedKeys).toStrictEqual(new Set(['AccountsController']));
  });

  jestIt(
    'defaults to EVM EOA scopes and reports unknown account types',
    async () => {
      const state = createState({
        'account-1': createAccount({ type: 'unknown:account-type' }),
      });
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(getAccount(state, 'account-1').scopes).toStrictEqual([
        EthScope.Eoa,
      ]);
      expect(mockedCaptureException).toHaveBeenCalledTimes(1);
      expect(changedKeys).toStrictEqual(new Set(['AccountsController']));
    },
  );

  jestIt('is idempotent', async () => {
    const state = createState({
      'account-1': createAccount({ type: SolAccountType.DataAccount }),
    });

    await migrate(state, new Set<string>());
    const afterFirstRun = cloneDeep(state.data);

    const changedKeys = new Set<string>();
    await migrate(state, changedKeys);

    expect(state.data).toStrictEqual(afterFirstRun);
    expect(changedKeys.size).toBe(0);
  });

  const invalidStateCases: [string, Record<string, unknown>][] = [
    ['a missing AccountsController', {}],
    ['a non-object AccountsController', { AccountsController: 'invalid' }],
    [
      'a missing internalAccounts',
      { AccountsController: { accountIdByAddress: {} } },
    ],
    [
      'a non-object internalAccounts',
      { AccountsController: { internalAccounts: 'invalid' } },
    ],
    [
      'a missing accounts',
      { AccountsController: { internalAccounts: { selectedAccount: '' } } },
    ],
    [
      'a non-object accounts',
      { AccountsController: { internalAccounts: { accounts: 'invalid' } } },
    ],
  ];

  jestIt.each(invalidStateCases)(
    'leaves state unchanged with %s',
    async (_label, data) => {
      const state = { meta: { version: OLD_VERSION }, data };
      const before = cloneDeep(state.data);
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.meta.version).toBe(version);
      expect(state.data).toStrictEqual(before);
      expect(changedKeys.size).toBe(0);
    },
  );

  jestIt('skips malformed accounts', async () => {
    const state = createState({
      'no-type': { address: '0x1' },
      'not-an-object': 'invalid',
      'account-1': createAccount({ type: EthAccountType.Eoa }),
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(getAccount(state, 'no-type')).toStrictEqual({ address: '0x1' });
    expect(getAccount(state, 'not-an-object')).toBe('invalid');
    expect(changedKeys).toStrictEqual(new Set(['AccountsController']));
  });
});
