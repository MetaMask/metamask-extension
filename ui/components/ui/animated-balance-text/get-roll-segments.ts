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
   * position from the right, so the ones digit stays the ones digit when the
   * balance grows from `$99.99` to `$100.00`.
   */
  id: string;
};

const isDigit = (character: string) => character >= '0' && character <= '9';

const toGlyphs = (numeric: string): Glyph[] => {
  const characters = Array.from(numeric);
  const glyphs: Glyph[] = new Array(characters.length);
  const separatorCounts = new Map<string, number>();
  let digitsFromRight = 0;

  for (let index = characters.length - 1; index >= 0; index -= 1) {
    const character = characters[index];

    if (isDigit(character)) {
      glyphs[index] = { character, id: `digit-${digitsFromRight}` };
      digitsFromRight += 1;
    } else {
      const occurrence = separatorCounts.get(character) ?? 0;
      separatorCounts.set(character, occurrence + 1);
      glyphs[index] = { character, id: `separator-${character}-${occurrence}` };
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
 * @returns The segments to render, or `null` when no digit changed and the
 * value should be rendered as a single plain string.
 */
export const getRollSegments = (
  previousValue: string,
  value: string,
): RollSegment[] | null => {
  const previous = splitNumericString(previousValue);
  const next = splitNumericString(value);

  if (!next.numeric) {
    return null;
  }

  const previousGlyphsById = new Map(
    toGlyphs(previous.numeric).map((glyph) => [glyph.id, glyph]),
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

  toGlyphs(next.numeric).forEach((glyph) => {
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
