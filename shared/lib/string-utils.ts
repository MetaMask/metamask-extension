/**
 * Compare 2 given strings and return boolean
 * eg: "foo" and "FOO" => true
 * eg: "foo" and "bar" => false
 * eg: "foo" and 123 => false
 *
 * @param value1 - first string to compare
 * @param value2 - second string to compare
 * @returns true if 2 strings are identical when they are lowercase
 */
export function isEqualCaseInsensitive(
  value1: string,
  value2: string,
): boolean {
  if (typeof value1 !== 'string' || typeof value2 !== 'string') {
    return false;
  }
  return value1.toLowerCase() === value2.toLowerCase();
}

/**
 * Takes a number with max length until the resulting string reaches the given length
 *
 * @param num
 * @param maxLength
 */
export function prependZero(num: number, maxLength: number): string {
  return num.toString().padStart(maxLength, '0');
}

/**
 * Converts a kebab-case string to camelCase.
 * Used to convert filenames (e.g., 'onboarding-import-wallet')
 * to benchmark names (e.g., 'onboardingImportWallet').
 *
 * @param str - Kebab-case string (e.g., 'load-new-account')
 * @returns camelCase string (e.g., 'loadNewAccount')
 */
export function toCamelCase(str: string): string {
  return str.replaceAll(/-([a-z])/gu, (_, letter) => letter.toUpperCase());
}

/**
 * Converts a camelCase string to snake_case.
 *
 * @param value - CamelCase string (e.g., 'walletAddress')
 * @returns snake_case string (e.g., 'wallet_address')
 */
export function toSnakeCase(value: string): string {
  return value.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Matches Unicode bidirectional embedding, override, and isolate control
 * characters (U+202A–U+202E, U+2066–U+2069) that can spoof visual text order.
 * Non-global so `.test()` is stateless.
 */
const BIDI_CONTROL_CHARACTERS_PATTERN = /[\u202A-\u202E\u2066-\u2069]/u;

/**
 * Global variant derived from the same source, used only for stripping.
 */
const BIDI_CONTROL_CHARACTERS_GLOBAL_REGEX = new RegExp(
  BIDI_CONTROL_CHARACTERS_PATTERN.source,
  'gu',
);

/**
 * Returns true if `value` contains any Unicode bidirectional override,
 * embedding, or isolate control characters (U+202A–U+202E, U+2066–U+2069).
 *
 * @param value - The string to inspect.
 * @returns Whether `value` contains disallowed BiDi control characters.
 */
export function containsBidiControlCharacters(value: string): boolean {
  return BIDI_CONTROL_CHARACTERS_PATTERN.test(value);
}

/**
 * Strips Unicode bidirectional override, embedding, and isolate control
 * characters (U+202A–U+202E, U+2066–U+2069) from `value`.
 *
 * @param value - The string to sanitize.
 * @returns The string with BiDi control characters removed.
 */
export function stripBidiControlCharacters(value: string): string {
  return value.replace(BIDI_CONTROL_CHARACTERS_GLOBAL_REGEX, '');
}
