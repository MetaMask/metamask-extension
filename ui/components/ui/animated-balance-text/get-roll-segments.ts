import { splitNumericString } from './split-numeric-string';

export type RollDirection = 'up' | 'down';

export type TextSegment = {
  type: 'text';
  key: string;
  text: string;
};

export type DigitSegment = {
  type: 'digit';
  /** Changes whenever the digit changes, so React remounts the slot and the CSS animation restarts. */
  key: string;
  character: string;
  /** The digit that rolls out. Empty when the digit position is new. */
  previousCharacter: string;
  direction: RollDirection;
};

export type RollSegment = TextSegment | DigitSegment;

type Glyph = {
  character: string;
  /**
   * Identity that survives value changes. Digits are identified by their
   * position relative to the decimal point (see `toGlyphs`), so the ones digit
   * stays the ones digit when the balance grows from `$99.99` to `$100.00`, or
   * when trailing zeros are omitted (`0 ETH` to `0.0104 ETH`).
   */
  id: string;
};

const isDigit = (character: string) => character >= '0' && character <= '9';

/**
 * Returns the decimal separator for `locale` (for example `.` in `en-US` or
 * `,` in `de-DE`).
 *
 * @param locale - BCP 47 locale tag.
 * @returns The locale's decimal separator character.
 */
export const getDecimalSeparator = (locale: string): string =>
  new Intl.NumberFormat(locale)
    .formatToParts(1.1)
    .find((part) => part.type === 'decimal')?.value ?? '.';

/**
 * Digits left of the decimal point are numbered from the point outwards
 * (`int-0` is the ones digit) and digits right of it from the point outwards
 * as well (`frac-0` is the first decimal), so integer and fractional digits
 * are never paired with each other when the number of decimals changes.
 *
 * @param numeric - The numeric run to convert.
 * @param decimalSeparator - The locale's decimal separator.
 * @returns One glyph per character with a stable id.
 */
const toGlyphs = (numeric: string, decimalSeparator: string): Glyph[] => {
  const characters = Array.from(numeric);
  const decimalIndex = characters.indexOf(decimalSeparator);
  const separatorCounts = new Map<string, number>();
  const glyphs: Glyph[] = new Array(characters.length);
  const integerEnd = decimalIndex === -1 ? characters.length : decimalIndex;

  let integerDigits = 0;
  for (let index = integerEnd - 1; index >= 0; index -= 1) {
    const character = characters[index];

    if (isDigit(character)) {
      glyphs[index] = { character, id: `int-${integerDigits}` };
      integerDigits += 1;
    } else {
      const occurrence = separatorCounts.get(character) ?? 0;
      separatorCounts.set(character, occurrence + 1);
      glyphs[index] = { character, id: `separator-${character}-${occurrence}` };
    }
  }

  if (decimalIndex !== -1) {
    glyphs[decimalIndex] = { character: characters[decimalIndex], id: 'point' };

    let fractionDigits = 0;
    for (let index = decimalIndex + 1; index < characters.length; index += 1) {
      const character = characters[index];

      if (isDigit(character)) {
        glyphs[index] = { character, id: `frac-${fractionDigits}` };
        fractionDigits += 1;
      } else {
        glyphs[index] = { character, id: `fraction-${character}-${index}` };
      }
    }
  }

  return glyphs;
};

/**
 * Works out which digits of `value` changed relative to `previousValue`.
 *
 * Only the first numeric run rolls (see `splitNumericString`). The currency
 * symbol, separators, ticker and every unchanged digit are returned as plain
 * text so the rendered text content always equals `value`.
 *
 * @param previousValue - The value that was displayed before.
 * @param value - The value to display now.
 * @param decimalSeparator - The locale's decimal separator (defaults to `.`).
 * @returns The segments to render, or `null` when no digit changed and the
 * value should be rendered as a single plain string.
 */
export const getRollSegments = (
  previousValue: string,
  value: string,
  decimalSeparator = '.',
): RollSegment[] | null => {
  const previous = splitNumericString(previousValue);
  const next = splitNumericString(value);

  if (!next.numeric) {
    return null;
  }

  const previousGlyphsById = new Map(
    toGlyphs(previous.numeric, decimalSeparator).map((glyph) => [
      glyph.id,
      glyph,
    ]),
  );

  const segments: RollSegment[] = [];
  let pendingText = next.prefix;
  let hasRoll = false;

  const flushText = () => {
    if (pendingText) {
      segments.push({
        type: 'text',
        key: `text-${segments.length}`,
        text: pendingText,
      });
      pendingText = '';
    }
  };

  toGlyphs(next.numeric, decimalSeparator).forEach((glyph) => {
    const previousGlyph = previousGlyphsById.get(glyph.id);

    if (
      !isDigit(glyph.character) ||
      previousGlyph?.character === glyph.character
    ) {
      pendingText += glyph.character;
      return;
    }

    // A brand new digit position always rolls in from below.
    const isDecreasing =
      previousGlyph !== undefined &&
      Number(glyph.character) < Number(previousGlyph.character);

    hasRoll = true;
    flushText();
    segments.push({
      type: 'digit',
      key: `${glyph.id}-${glyph.character}`,
      character: glyph.character,
      previousCharacter: previousGlyph?.character ?? '',
      direction: isDecreasing ? 'down' : 'up',
    });
  });

  if (!hasRoll) {
    return null;
  }

  pendingText += next.suffix;
  flushText();

  return segments;
};
