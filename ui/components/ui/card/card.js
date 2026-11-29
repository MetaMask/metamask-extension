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

const Card = ({
  border = true,
  backgroundColor = BackgroundColor.backgroundDefault,
  children,
  className,
  ...props
}) => (
  <Box
    // Default padding as a prop so caller paddingTop/paddingBottom can override
    // via twMerge inside MMDS Box (className `p-4` would win over those props).
    padding={4}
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
   * The content of the Card
   */
  children: PropTypes.node,
  /**
   * Additional className to assign the Card component
   */
  className: PropTypes.string,
};

export default Card;
