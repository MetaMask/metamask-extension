export type SplitNumericString = {
  /** Everything before the first numeric run (currency symbol, sign, ...). */
  prefix: string;
  /** The first numeric run, including separators and a magnitude letter. */
  numeric: string;
  /** Everything after the numeric run (ticker, percent sign, label, ...). */
  suffix: string;
};

/**
 * Matches the first numeric run in a formatted value:
 * - digits
 * - decimal / group separators (`.`, `,`, space, apostrophe, NBSP, narrow
 *   NBSP) followed by digits or subscript digits (`0.0₅614`)
 * - an optional magnitude letter (K, M, B, T) that is not the start of a word,
 *   so `5METH` or `5 1INCH` keep their ticker in the suffix.
 */
const NUMERIC_RUN_PATTERN =
  /\d+(?:(?:[.,](?:\d|[\u2080-\u2089])*)|(?:[ '\u00A0\u2019\u202F]\d{3}))*(?:[KMBT](?![A-Za-z]))?/u;

/**
 * Splits a formatted string into the text before the first numeric run, the
 * numeric run itself, and the text after it. Ported from MetaMask Mobile's
 * `splitNumericString` so both clients agree on what rolls.
 *
 * @param value - The formatted value, e.g. `$1,234.56`.
 * @returns The prefix, numeric run and suffix. When the value has no digits the
 * whole string is returned as the prefix.
 */
export const splitNumericString = (value: string): SplitNumericString => {
  const match = NUMERIC_RUN_PATTERN.exec(value);

  if (!match) {
    return { prefix: value, numeric: '', suffix: '' };
  }

  const start = match.index;
  const end = start + match[0].length;

  return {
    prefix: value.slice(0, start),
    numeric: match[0],
    suffix: value.slice(end),
  };
};
