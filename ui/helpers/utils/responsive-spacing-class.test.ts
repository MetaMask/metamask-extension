import {
  responsiveSpacingClass,
  spacingClass,
} from './responsive-spacing-class';

describe('spacingClass', () => {
  it('returns undefined for nullish values', () => {
    expect(spacingClass('p', undefined)).toBeUndefined();
    expect(spacingClass('p', null)).toBeUndefined();
  });

  it('returns an auto utility for auto', () => {
    expect(spacingClass('m', 'auto')).toBe('m-auto');
  });

  it('returns a numbered utility for numeric sizes', () => {
    expect(spacingClass('pt', 4)).toBe('pt-4');
  });
});

describe('responsiveSpacingClass', () => {
  it('returns undefined for nullish values', () => {
    expect(responsiveSpacingClass('p', undefined)).toBeUndefined();
    expect(responsiveSpacingClass('p', null)).toBeUndefined();
  });

  it('delegates scalar values to spacingClass', () => {
    expect(responsiveSpacingClass('p', 2)).toBe('p-2');
    expect(responsiveSpacingClass('m', 'auto')).toBe('m-auto');
  });

  it('maps array values to breakpoint prefixes', () => {
    expect(responsiveSpacingClass('p', [0, 4, 0, 4])).toBe(
      'p-0 sm:p-4 md:p-0 lg:p-4',
    );
  });

  it('skips nullish entries in responsive arrays', () => {
    expect(responsiveSpacingClass('m', [2, null, 4])).toBe('m-2 md:m-4');
  });
});
