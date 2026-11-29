import React from 'react';
import PropTypes from 'prop-types';
import classnames from 'clsx';

import { Box } from '@metamask/design-system-react';
import { BackgroundColor } from '../../../helpers/constants/design-system';

/**
 * Maps legacy BackgroundColor enum values (or Tailwind bg classes) to a
 * Tailwind background utility class for MMDS Box.
 *
 * @param {string} value - Legacy enum value or Tailwind class
 * @returns {string|undefined} Tailwind bg-* class
 */
function mapBackgroundColorToClass(value) {
  if (value === undefined || value === null) {
    return undefined;
  }

  const backgroundColorMap = {
    'background-default': 'bg-default',
    'background-alternative': 'bg-alternative',
    'background-muted': 'bg-muted',
    'background-section': 'bg-section',
    'background-subsection': 'bg-subsection',
  };

  if (backgroundColorMap[value]) {
    return backgroundColorMap[value];
  }

  if (String(value).startsWith('bg-')) {
    return value;
  }

  return `bg-${value}`;
}

/**
 * @param {object} props - Card props
 * @param {boolean} [props.border] - Whether to show a border
 * @param {string} [props.backgroundColor] - Legacy BackgroundColor value
 * @param {number|string} [props.padding] - Default padding token
 * @param {React.ReactNode} props.children - Card content
 * @param {string} [props.className] - Optional extra class names
 * @returns {React.ReactElement} Card
 */
const Card = ({
  border = true,
  backgroundColor = BackgroundColor.backgroundDefault,
  padding = 4,
  children,
  className,
  ...props
}) => (
  <Box
    // Default padding must be a Box prop, not a `p-4` class: Box twMerges
    // prop-generated classes before className, so a `p-4` class would override
    // caller-provided directional padding props.
    padding={padding}
    className={classnames(
      border && 'border border-solid border-muted rounded-md',
      mapBackgroundColorToClass(backgroundColor),
      className,
    )}
    {...props}
  >
    {children}
  </Box>
);

Card.propTypes = {
  /**
   * Whether the Card has a border or not.
   * Defaults to true
   */
  border: PropTypes.bool,
  /**
   * The background color of the card
   * Defaults to Color.backgroundDefault
   */
  backgroundColor: PropTypes.oneOf(Object.values(BackgroundColor)),
  /**
   * Default padding applied via Box prop so directional padding props can override
   */
  padding: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  /**
   * The content of the Card
   */
  children: PropTypes.node.isRequired,
  /**
   * Additional className to assign the Card component
   */
  className: PropTypes.string,
};

export default Card;
