import { selectKnownErc20Details } from './known-token-details';

const TOKEN_ADDRESS = '0x581c3C1A2A4EBDE2A0Df29B5cf4c116E42945947';
const USER_ADDRESS = '0x5cfe73b6021e818b776b421b1c4db2474086a7e1';
const ACCOUNT_ID = 'account-1';
const ASSET_ID = `eip155:1337/erc20:${TOKEN_ADDRESS}`;
const CHAIN_ID = '0x539';

type StateOverrides = {
  assetsInfo?: Record<string, unknown>;
  assetsBalance?: Record<string, Record<string, unknown>>;
};

function buildState({
  assetsInfo = {
    [ASSET_ID]: { type: 'erc20', symbol: 'TST', name: 'TST', decimals: 4 },
  },
  assetsBalance = { [ACCOUNT_ID]: { [ASSET_ID]: { amount: '10' } } },
}: StateOverrides = {}) {
  return {
    metamask: {
      internalAccounts: {
        accounts: { [ACCOUNT_ID]: { id: ACCOUNT_ID, address: USER_ADDRESS } },
      },
      accountIdByAddress: { [USER_ADDRESS]: ACCOUNT_ID },
      assetsInfo,
      assetsBalance,
    },
  } as never;
}

describe('selectKnownErc20Details', () => {
  it('returns the metadata and the balance in base units', () => {
    expect(
      selectKnownErc20Details(
        buildState(),
        TOKEN_ADDRESS,
        USER_ADDRESS,
        CHAIN_ID,
      ),
    ).toStrictEqual({ decimals: '4', symbol: 'TST', balance: '100000' });
  });

  it('matches the token address case-insensitively', () => {
    expect(
      selectKnownErc20Details(
        buildState(),
        TOKEN_ADDRESS.toLowerCase(),
        USER_ADDRESS,
        CHAIN_ID,
      ),
    ).toStrictEqual({ decimals: '4', symbol: 'TST', balance: '100000' });
  });

  it('converts fractional amounts using the token decimals', () => {
    const state = buildState({
      assetsInfo: {
        [ASSET_ID]: { type: 'erc20', symbol: 'TST', decimals: 18 },
      },
      assetsBalance: { [ACCOUNT_ID]: { [ASSET_ID]: { amount: '1.5' } } },
    });

    expect(
      selectKnownErc20Details(state, TOKEN_ADDRESS, USER_ADDRESS, CHAIN_ID)
        ?.balance,
    ).toBe('1500000000000000000');
  });

  it('returns undefined when the token is not in state', () => {
    expect(
      selectKnownErc20Details(
        buildState({ assetsInfo: {}, assetsBalance: {} }),
        TOKEN_ADDRESS,
        USER_ADDRESS,
        CHAIN_ID,
      ),
    ).toBeUndefined();
  });

  it('returns undefined when the account has no balance entry for the token', () => {
    expect(
      selectKnownErc20Details(
        buildState({ assetsBalance: { [ACCOUNT_ID]: {} } }),
        TOKEN_ADDRESS,
        USER_ADDRESS,
        CHAIN_ID,
      ),
    ).toBeUndefined();
  });

  it('returns undefined when the token is on another chain', () => {
    expect(
      selectKnownErc20Details(buildState(), TOKEN_ADDRESS, USER_ADDRESS, '0x1'),
    ).toBeUndefined();
  });

  it('returns undefined when the asset is not an ERC-20', () => {
    expect(
      selectKnownErc20Details(
        buildState({
          assetsInfo: {
            [ASSET_ID]: { type: 'erc721', symbol: 'NFT', decimals: 0 },
          },
        }),
        TOKEN_ADDRESS,
        USER_ADDRESS,
        CHAIN_ID,
      ),
    ).toBeUndefined();
  });

  it('returns undefined when the account is unknown', () => {
    expect(
      selectKnownErc20Details(
        buildState(),
        TOKEN_ADDRESS,
        '0x0000000000000000000000000000000000000001',
        CHAIN_ID,
      ),
    ).toBeUndefined();
  });

  const missingArguments: [string, string?, string?, string?][] = [
    ['token address', undefined, USER_ADDRESS, CHAIN_ID],
    ['user address', TOKEN_ADDRESS, undefined, CHAIN_ID],
    ['chain id', TOKEN_ADDRESS, USER_ADDRESS, undefined],
  ];

  missingArguments.forEach(([name, token, user, chain]) => {
    it(`returns undefined without a ${name}`, () => {
      expect(
        selectKnownErc20Details(buildState(), token, user, chain),
      ).toBeUndefined();
    });
  });
});
