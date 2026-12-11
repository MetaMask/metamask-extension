import {
  containsBidiControlCharacters,
  isEqualCaseInsensitive,
  prependZero,
  stripBidiControlCharacters,
  toCamelCase,
  toSnakeCase,
} from './string-utils';

describe('string-utils', () => {
  describe('isEqualCaseInsensitive', () => {
    it('should return true for FOO and foo', () => {
      expect(isEqualCaseInsensitive('FOO', 'foo')).toBeTruthy();
    });

    it('should return false for foo and Bar', () => {
      expect(isEqualCaseInsensitive('foo', 'Bar')).toBeFalsy();
    });

    it('should return false for number and string comparision', () => {
      expect(isEqualCaseInsensitive('foo', 123)).toBeFalsy();
    });
  });

  describe('prependZero', () => {
    it('should return number to given max length string when digit is smaller than maxLength', () => {
      expect(prependZero(123, 4)).toStrictEqual('0123');
    });

    it('should return number to given max length string when digit is large than maxLength', () => {
      expect(prependZero(123, 2)).toStrictEqual('123');
    });
  });

  describe('toCamelCase', () => {
    it('converts kebab-case to camelCase', () => {
      expect(toCamelCase('onboarding-import-wallet')).toBe(
        'onboardingImportWallet',
      );
      expect(toCamelCase('load-new-account')).toBe('loadNewAccount');
    });

    it('converts multi-segment kebab-case to camelCase', () => {
      expect(toCamelCase('my-variable-name')).toBe('myVariableName');
    });
  });

  describe('toSnakeCase', () => {
    it('converts camelCase to snake_case', () => {
      expect(toSnakeCase('walletAddress')).toBe('wallet_address');
      expect(toSnakeCase('traceId')).toBe('trace_id');
    });
  });

  describe('containsBidiControlCharacters', () => {
    it.each([
      ['LRE', '\u202A'],
      ['RLE', '\u202B'],
      ['PDF', '\u202C'],
      ['LRO', '\u202D'],
      ['RLO', '\u202E'],
      ['LRI', '\u2066'],
      ['RLI', '\u2067'],
      ['FSI', '\u2068'],
      ['PDI', '\u2069'],
    ])('detects %s control character', (_label, char) => {
      expect(containsBidiControlCharacters(`${char}Ethereum Mainnet`)).toBe(
        true,
      );
    });

    it('detects the same control character on repeated calls', () => {
      const value = '\u202EtenniaM muerehtE';

      expect(containsBidiControlCharacters(value)).toBe(true);
      expect(containsBidiControlCharacters(value)).toBe(true);
    });

    it('returns false for plain ASCII and legitimate non-ASCII strings', () => {
      expect(containsBidiControlCharacters('Ethereum Mainnet')).toBe(false);
      expect(containsBidiControlCharacters('Réseau Français 日本語')).toBe(
        false,
      );
    });
  });

  describe('stripBidiControlCharacters', () => {
    it('strips BiDi control characters without altering legitimate text', () => {
      expect(stripBidiControlCharacters('\u202EtenniaM muerehtE\u202C')).toBe(
        'tenniaM muerehtE',
      );
      expect(stripBidiControlCharacters('\u2067spoof\u2069')).toBe('spoof');
      expect(stripBidiControlCharacters('Ethereum Mainnet')).toBe(
        'Ethereum Mainnet',
      );
    });
  });
});
