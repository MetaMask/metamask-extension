import type { GasFeeToken } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { NATIVE_TOKEN_ADDRESS } from '../../../../shared/constants/transaction';
import { getAutomaticGasFeeTokenAddress } from './gas-fee-token';

const TOKEN = '0x0000000000000000000000000000000000000001' as Hex;

function tokens(...addresses: Hex[]) {
  return addresses.map((tokenAddress) => ({ tokenAddress }) as GasFeeToken);
}

describe('getAutomaticGasFeeTokenAddress', () => {
  // @ts-expect-error This is missing from the Mocha type definitions
  it.each([
    ['no tokens', undefined, true, false, undefined],
    ['the first token', tokens(TOKEN), false, false, TOKEN],
    [
      'native with smart transactions',
      tokens(NATIVE_TOKEN_ADDRESS, TOKEN),
      true,
      false,
      NATIVE_TOKEN_ADDRESS,
    ],
    [
      'the next token when native needs smart transactions',
      tokens(NATIVE_TOKEN_ADDRESS, TOKEN),
      false,
      false,
      TOKEN,
    ],
    [
      'the next token when native is excluded',
      tokens(NATIVE_TOKEN_ADDRESS, TOKEN),
      true,
      true,
      TOKEN,
    ],
    [
      'nothing when only native is offered and skipped',
      tokens(NATIVE_TOKEN_ADDRESS),
      false,
      false,
      undefined,
    ],
  ])(
    'returns %s',
    (
      _: string,
      gasFeeTokens: GasFeeToken[] | undefined,
      isSmartTransaction: boolean,
      excludeNativeTokenForFee: boolean,
      expected: Hex | undefined,
    ) => {
      expect(
        getAutomaticGasFeeTokenAddress({
          gasFeeTokens,
          isSmartTransaction,
          excludeNativeTokenForFee,
        }),
      ).toBe(expected);
    },
  );
});
