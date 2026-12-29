import type { Hex } from '@metamask/utils';
import { createSeededRandom } from '../../../../test/helpers/seeded-random';
import { AssetStandard, type Asset } from '../types/send';
import { prepareEVMTransaction } from './send';

const random = createSeededRandom(2410);

const MAX_UINT256 = 2n ** 256n - 1n;

const randomAddress = (): Hex => `0x${random.hex(40)}`;

// Parameters of a transfer call start after the 4-byte selector ("0x" + 8).
const SELECTOR_LENGTH = 10;
const WORD_LENGTH = 64;

const getWord = (data: string, index: number) =>
  data.slice(
    SELECTOR_LENGTH + WORD_LENGTH * index,
    SELECTOR_LENGTH + WORD_LENGTH * (index + 1),
  );

const getNumberWord = (data: string, index: number) =>
  BigInt(`0x${getWord(data, index)}`);

const getAddressWord = (data: string, index: number) =>
  `0x${getWord(data, index).slice(24)}`;

// The decimal string a user would type for an amount in base units.
function toEnteredAmount(baseUnits: bigint, decimals: number): string {
  if (decimals === 0) {
    return baseUnits.toString();
  }
  const digits = baseUnits.toString().padStart(decimals + 1, '0');
  const integerPart = digits.slice(0, -decimals);
  const fractionPart = digits.slice(-decimals).replace(/0+$/u, '');
  return fractionPart ? `${integerPart}.${fractionPart}` : integerPart;
}

function getOrdinaryAmounts(decimals: number): bigint[] {
  const unit = 10n ** BigInt(decimals);
  return [
    0n,
    1n,
    unit,
    10n * unit,
    99n * unit,
    12345n,
    ...Array.from({ length: 30 }, () => BigInt(random.int(0, 1e9))),
    ...Array.from({ length: 10 }, () => BigInt(random.int(0, 1e6)) * unit),
  ];
}

const LARGE_AMOUNTS = [
  MAX_UINT256,
  MAX_UINT256 - 1n,
  10n ** 30n + 7n,
  2n ** 64n + 1n,
];

// Returns what the prepared transaction transfers beside what it should.
function prepareTransfer(
  standard: AssetStandard,
  baseUnits: bigint,
  decimals: number,
) {
  const from = randomAddress();
  const to = randomAddress();
  const tokenAddress = randomAddress();
  const tokenId = String(random.int(1, 1e9));
  const isNft =
    standard === AssetStandard.ERC721 || standard === AssetStandard.ERC1155;
  const asset: Asset = {
    isNative: standard === AssetStandard.Native,
    standard: standard === AssetStandard.Native ? undefined : standard,
    address: standard === AssetStandard.Native ? undefined : tokenAddress,
    tokenId: isNft ? tokenId : undefined,
    decimals: isNft ? 0 : decimals,
  };

  const transaction = prepareEVMTransaction(asset, {
    from,
    to,
    value: toEnteredAmount(baseUnits, asset.decimals ?? 0),
  });
  const data = transaction.data as string;

  const expected: Record<string, string> = {};
  const actual: Record<string, string> = {};
  const compare = (
    name: string,
    actualValue: unknown,
    expectedValue: unknown,
  ) => {
    actual[name] = String(actualValue);
    expected[name] = String(expectedValue);
  };

  if (standard === AssetStandard.Native) {
    compare('to', transaction.to, to);
    compare('amount', BigInt(transaction.value as string), baseUnits);
  } else if (standard === AssetStandard.ERC20) {
    compare('to', transaction.to, tokenAddress);
    compare('recipient', getAddressWord(data, 0), to);
    compare('amount', getNumberWord(data, 1), baseUnits);
  } else {
    compare('to', transaction.to, tokenAddress);
    compare('sender', getAddressWord(data, 0), from);
    compare('recipient', getAddressWord(data, 1), to);
    compare('tokenId', getNumberWord(data, 2), BigInt(tokenId));
    if (standard === AssetStandard.ERC1155) {
      compare('amount', getNumberWord(data, 3), baseUnits);
    }
  }

  return { actual, expected };
}

function expectEncodedAmountsToMatch(
  standard: AssetStandard,
  amounts: bigint[],
  decimals: number,
) {
  for (const baseUnits of amounts) {
    const { actual, expected } = prepareTransfer(standard, baseUnits, decimals);
    // Compared as strings with a label so that a failure names the amount.
    expect({ standard, baseUnits: String(baseUnits), ...actual }).toStrictEqual(
      { standard, baseUnits: String(baseUnits), ...expected },
    );
  }
}

describe('prepareEVMTransaction encoded amount', () => {
  it('encodes the entered native amount as the transaction value', () => {
    expectEncodedAmountsToMatch(
      AssetStandard.Native,
      getOrdinaryAmounts(18),
      18,
    );
  });

  for (const decimals of [0, 6, 18]) {
    it(`encodes the entered ERC-20 amount as the transfer amount for a token with ${decimals} decimals`, () => {
      expectEncodedAmountsToMatch(
        AssetStandard.ERC20,
        getOrdinaryAmounts(decimals),
        decimals,
      );
    });
  }

  it('encodes the entered ERC-1155 amount as the transfer amount', () => {
    expectEncodedAmountsToMatch(
      AssetStandard.ERC1155,
      getOrdinaryAmounts(0),
      0,
    );
  });

  it('encodes the token id of an ERC-721 transfer', () => {
    expectEncodedAmountsToMatch(
      AssetStandard.ERC721,
      getOrdinaryAmounts(0).slice(0, 10),
      0,
    );
  });

  it('encodes the largest native amounts, up to the maximum uint256', () => {
    expectEncodedAmountsToMatch(AssetStandard.Native, LARGE_AMOUNTS, 18);
  });

  it('encodes the largest ERC-20 amounts, up to the maximum uint256', () => {
    expectEncodedAmountsToMatch(AssetStandard.ERC20, LARGE_AMOUNTS, 18);
  });

  it('encodes the largest ERC-1155 amounts, up to the maximum uint256', () => {
    expectEncodedAmountsToMatch(AssetStandard.ERC1155, LARGE_AMOUNTS, 0);
  });
});
