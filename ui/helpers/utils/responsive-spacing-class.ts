type SpacingValue = number | string | null | undefined;
type ResponsiveSpacingValue = SpacingValue | SpacingValue[];

/**
 * Builds a Tailwind spacing utility class from a legacy size / 'auto' value.
 *
 * @param prefix - Tailwind prefix (e.g. 'p', 'm', 'mt')
 * @param value - Spacing value
 * @returns Tailwind class, or undefined when value is empty
 */
export function spacingClass(
  prefix: string,
  value: SpacingValue,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (value === 'auto') {
    return `${prefix}-auto`;
  }
  return `${prefix}-${value}`;
}

/**
 * Converts a legacy Box responsive spacing value (number or array) to Tailwind
 * classes. Array index maps to breakpoints: 0=base, 1=sm, 2=md, 3=lg.
 *
 * @param prefix - Tailwind prefix (e.g. 'p', 'm')
 * @param value - Spacing value or responsive array
 * @returns Tailwind class string, or undefined when value is empty
 */
export function responsiveSpacingClass(
  prefix: string,
  value: ResponsiveSpacingValue,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value)) {
    const breakpointPrefixes = [null, 'sm', 'md', 'lg'] as const;
    return value
      .map((entry, index) => {
        const cls = spacingClass(prefix, entry);
        if (!cls) {
          return undefined;
        }
        const breakpoint = breakpointPrefixes[index];
        return breakpoint ? `${breakpoint}:${cls}` : cls;
      })
      .filter(Boolean)
      .join(' ');
  }

  return spacingClass(prefix, value);
}
