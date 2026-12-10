import { describe, expect, it } from '@jest/globals';
import { getRollSegments, type RollSegment } from './get-roll-segments';

const rolledDigits = (segments: RollSegment[] | null) =>
  (segments ?? [])
    .filter((segment) => segment.type === 'digit')
    .map((segment) => segment.character);

const renderedText = (segments: RollSegment[] | null) =>
  (segments ?? [])
    .map((segment) =>
      segment.type === 'digit' ? segment.character : segment.text,
    )
    .join('');

describe('getRollSegments', () => {
  it('returns null when no digit changed', () => {
    expect(getRollSegments('$1,234.56', '$1,234.56')).toBeNull();
  });

  it('returns null when the value has no digits', () => {
    expect(getRollSegments('$1.00', '--')).toBeNull();
  });

  it('only rolls the digits that changed', () => {
    const segments = getRollSegments('$1,234.56', '$1,234.58');

    expect(rolledDigits(segments)).toStrictEqual(['8']);
    expect(renderedText(segments)).toBe('$1,234.58');
  });

  it('keeps the ones digit stable when the balance gains a digit', () => {
    const segments = getRollSegments('$99.99', '$100.00');

    const ones = segments?.find(
      (segment) => segment.type === 'digit' && segment.key.startsWith('int-0-'),
    );

    expect(rolledDigits(segments)).toStrictEqual(['1', '0', '0', '0', '0']);
    expect(ones).toMatchObject({ character: '0', previousCharacter: '9' });
    expect(renderedText(segments)).toBe('$100.00');
  });

  it('rolls down when a digit decreases and up when it increases', () => {
    const down = getRollSegments('$1.50', '$1.40');
    const up = getRollSegments('$1.40', '$1.50');

    expect(down?.find((segment) => segment.type === 'digit')).toMatchObject({
      direction: 'down',
      previousCharacter: '5',
    });
    expect(up?.find((segment) => segment.type === 'digit')).toMatchObject({
      direction: 'up',
      previousCharacter: '4',
    });
  });

  describe('when the number of decimals differs', () => {
    it('does not pair the integer digit with a fractional digit', () => {
      const segments = getRollSegments('0 ETH', '0.0104 ETH');

      expect(rolledDigits(segments)).toStrictEqual(['0', '1', '0', '4']);
      expect(segments?.[0]).toMatchObject({ type: 'text', text: '0.' });
      expect(renderedText(segments)).toBe('0.0104 ETH');
    });

    it('rolls new fractional digits in from below', () => {
      const segments = getRollSegments('0 ETH', '0.0104 ETH');
      const digits = (segments ?? []).filter(
        (segment) => segment.type === 'digit',
      );

      expect(digits.map((digit) => digit.previousCharacter)).toStrictEqual([
        '',
        '',
        '',
        '',
      ]);
    });

    it('keeps the integer digits stable when decimals are dropped', () => {
      const segments = getRollSegments('12.50 ETH', '12 ETH');

      expect(segments).toBeNull();
    });

    it('anchors the integer digits when the decimals grow', () => {
      const segments = getRollSegments('5 ETH', '5.25 ETH');

      expect(rolledDigits(segments)).toStrictEqual(['2', '5']);
      expect(renderedText(segments)).toBe('5.25 ETH');
    });
  });

  describe('when the decimal separator is a comma', () => {
    it('anchors to the decimal comma', () => {
      const segments = getRollSegments('1,5', '1,57', ',');

      expect(rolledDigits(segments)).toStrictEqual(['7']);
    });

    it('treats a comma followed by three digits as a group separator when decimal is dot', () => {
      const segments = getRollSegments('1,234', '2,234', '.');

      expect(rolledDigits(segments)).toStrictEqual(['2']);
      expect(renderedText(segments)).toBe('2,234');
    });
  });

  it('anchors 1.000 ETH as a decimal when decimal separator is dot', () => {
    const segments = getRollSegments('1.000 ETH', '1.0104 ETH', '.');

    expect(rolledDigits(segments)).toStrictEqual(['1', '4']);
    expect(renderedText(segments)).toBe('1.0104 ETH');
  });

  it('handles a leading zero followed by three decimals as a decimal', () => {
    const segments = getRollSegments('0', '0.123');

    expect(rolledDigits(segments)).toStrictEqual(['1', '2', '3']);
  });

  it('keeps the ticker and currency symbol as plain text', () => {
    const segments = getRollSegments('$0.00', '$0.01');

    expect(rolledDigits(segments)).toStrictEqual(['1']);
    expect(renderedText(segments)).toBe('$0.01');
  });
});
