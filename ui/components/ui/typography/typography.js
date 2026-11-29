import React from 'react';
import classnames from 'clsx';
import PropTypes from 'prop-types';
import { Box, twMerge } from '@metamask/design-system-react';
import {
  Color,
  FONT_WEIGHT,
  FONT_STYLE,
  TextAlign,
  TypographyVariant,
  OVERFLOW_WRAP,
} from '../../../helpers/constants/design-system';

const { H6, H7, H8, H9 } = TypographyVariant;

const SizesAndAuto = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 'auto'];
const MultipleSizesAndAuto = PropTypes.oneOfType([
  PropTypes.oneOf(SizesAndAuto),
  PropTypes.arrayOf(PropTypes.oneOf(SizesAndAuto)),
]);

export const ValidColors = [
  Color.textDefault,
  Color.textAlternative,
  Color.textMuted,
  Color.overlayInverse,
  Color.primaryDefault,
  Color.primaryInverse,
  Color.errorDefault,
  Color.errorInverse,
  Color.successDefault,
  Color.successInverse,
  Color.sepoliaInverse,
  Color.warningDefault,
  Color.warningInverse,
  Color.infoDefault,
  Color.infoInverse,
  Color.goerli,
  Color.sepolia,
  Color.goerliInverse,
  Color.sepoliaInverse,
  Color.lineaGoerli,
  Color.lineaGoerliInverse,
  Color.lineaSepolia,
  Color.lineaSepoliaInverse,
  Color.lineaMainnet,
  Color.lineaMainnetInverse,
];

export const ValidTags = [
  'dd',
  'div',
  'dt',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'p',
  'span',
  'strong',
  'ul',
  'label',
];

/**
 * Builds a Tailwind spacing utility class from a legacy size / 'auto' value.
 *
 * @param {string} prefix - Tailwind prefix (e.g. 'm', 'mt', 'mb')
 * @param {number|'auto'|undefined|null} value - Spacing value
 * @returns {string|undefined} Tailwind class
 */
function spacingClass(prefix, value) {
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
 * @param {string} prefix - Tailwind prefix (e.g. 'p', 'm')
 * @param {number|string|Array<number|string>|undefined|null} value - Spacing value
 * @returns {string|undefined} Tailwind class string
 */
function responsiveSpacingClass(prefix, value) {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value)) {
    const breakpointPrefixes = [null, 'sm', 'md', 'lg'];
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

/**
 * @deprecated `<Typography />` has been deprecated in favor of the `<Text />` component in ./ui/components/component-library/text/text.js
 *
 * See storybook documentation for Text here https://metamask.github.io/metamask-storybook/?path=/docs/components-componentlibrary-text--default-story#text
 *
 * Help to replace `Typography` with `Text` by submitting PRs against https://github.com/MetaMask/metamask-extension/issues/17670
 */

export default function Typography({
  variant = TypographyVariant.paragraph,
  color = Color.textDefault,
  fontWeight = 'normal',
  fontStyle = 'normal',
  align,
  overflowWrap,
  title,
  as,
  margin,
  marginTop = 1,
  marginRight,
  marginBottom = 1,
  marginLeft,
  boxProps = {},
  className,
  testId,
  children,
}) {
  let Tag = as ?? variant;
  let strongTagFontWeight;

  if (Tag === 'strong') {
    strongTagFontWeight = FONT_WEIGHT.BOLD;
  }

  const computedClassName = classnames(
    'typography',
    className,
    `typography--${variant}`,
    `typography--weight-${strongTagFontWeight || fontWeight}`,
    `typography--style-${fontStyle}`,
    {
      [`typography--align-${align}`]: Boolean(align),
      [`typography--color-${color}`]: Boolean(color),
      [`typography--overflowwrap-${overflowWrap}`]: Boolean(overflowWrap),
    },
  );

  if (Tag === TypographyVariant.paragraph) {
    Tag = 'p';
  } else if ([H7, H8, H9].includes(Tag)) {
    Tag = H6;
  }

  const {
    className: boxPropsClassName,
    margin: boxMargin,
    marginTop: boxMarginTop,
    marginRight: boxMarginRight,
    marginBottom: boxMarginBottom,
    marginLeft: boxMarginLeft,
    padding: boxPadding,
    paddingTop: boxPaddingTop,
    paddingRight: boxPaddingRight,
    paddingBottom: boxPaddingBottom,
    paddingLeft: boxPaddingLeft,
    ...restBoxProps
  } = boxProps;

  // Match legacy Box spread order: Typography margins first, then boxProps
  // (including responsive arrays) so boxProps can override via twMerge.
  return (
    <Box
      asChild
      className={twMerge(
        responsiveSpacingClass('m', margin),
        responsiveSpacingClass('mt', marginTop),
        responsiveSpacingClass('mr', marginRight),
        responsiveSpacingClass('mb', marginBottom),
        responsiveSpacingClass('ml', marginLeft),
        responsiveSpacingClass('m', boxMargin),
        responsiveSpacingClass('mt', boxMarginTop),
        responsiveSpacingClass('mr', boxMarginRight),
        responsiveSpacingClass('mb', boxMarginBottom),
        responsiveSpacingClass('ml', boxMarginLeft),
        responsiveSpacingClass('p', boxPadding),
        responsiveSpacingClass('pt', boxPaddingTop),
        responsiveSpacingClass('pr', boxPaddingRight),
        responsiveSpacingClass('pb', boxPaddingBottom),
        responsiveSpacingClass('pl', boxPaddingLeft),
        boxPropsClassName,
      )}
      {...restBoxProps}
    >
      <Tag className={computedClassName} title={title} data-testid={testId}>
        {children}
      </Tag>
    </Box>
  );
}

Typography.propTypes = {
  /**
   * The variation of font sizes of the Typography component
   */
  variant: PropTypes.oneOf(Object.values(TypographyVariant)),
  /**
   * The color of the Typography component Should use the COLOR object from
   * ./ui/helpers/constants/design-system.js
   */
  color: PropTypes.oneOf(ValidColors),
  /**
   * The font-weight of the Typography component. Should use the FONT_WEIGHT object from
   * ./ui/helpers/constants/design-system.js
   */
  fontWeight: PropTypes.oneOf(Object.values(FONT_WEIGHT)),
  /**
   * The font-style of the Typography component. Should use the FONT_STYLE object from
   * ./ui/helpers/constants/design-system.js
   */
  fontStyle: PropTypes.oneOf(Object.values(FONT_STYLE)),
  /**
   * The text-align of the Typography component. Should use the TextAlign enum from
   * ./ui/helpers/constants/design-system.js
   */
  align: PropTypes.oneOf(Object.values(TextAlign)),
  /**
   * The overflow-wrap of the Typography component. Should use the OVERFLOW_WRAP object from
   * ./ui/helpers/constants/design-system.js
   */
  overflowWrap: PropTypes.oneOf(Object.values(OVERFLOW_WRAP)),
  /**
   * Changes the root html element of the Typography component.
   */
  as: PropTypes.oneOf(ValidTags),
  /**
   * Adds margin to the Typography component should use valid size
   */
  margin: MultipleSizesAndAuto,
  marginTop: MultipleSizesAndAuto,
  marginBottom: MultipleSizesAndAuto,
  marginRight: MultipleSizesAndAuto,
  marginLeft: MultipleSizesAndAuto,
  /**
   * Used to pass any valid Box component props such as margin or padding
   * to the Typography component
   */
  boxProps: PropTypes.object,
  /**
   * Additional className to assign the Typography component
   */
  className: PropTypes.string,
  /**
   * Title attribute to include on the element. Will show as tooltip on hover.
   */
  title: PropTypes.string,
  /**
   * Data test ID for the Tag component
   */
  testId: PropTypes.string,
  /**
   * The text content of the Typography component
   */
  children: PropTypes.node.isRequired,
};
