import { BoxElement, JSXElement, BoxProps } from '@metamask/snaps-sdk/jsx';
import { getJsxChildren } from '@metamask/snaps-utils';
import { NonEmptyArray } from '@metamask/utils';
import {
  AlignItems,
  Display,
  FlexDirection,
  JustifyContent,
  TextColor,
} from '../../../../../helpers/constants/design-system';
import { mapToTemplate } from '../utils';
import { UIComponent, UIComponentFactory } from './types';

// Adjacent fields inside a horizontal panel split the available width evenly
// (equivalent to the previous `flex: 1 1 50%` rule for `.snap-ui-renderer__field`).
// The underscores in the BEM class name must be escaped with a backslash,
// otherwise Tailwind turns them into spaces inside the arbitrary variant.
// String.raw keeps those single backslashes intact in the emitted class name.
const HORIZONTAL_PANEL_CLASS_NAME = String.raw`snap-ui-renderer__panel [&_.snap-ui-renderer\_\_field]:flex-[1_1_50%]`;

function generateJustifyContent(alignment?: BoxProps['alignment']) {
  switch (alignment) {
    default:
    case 'start':
      return JustifyContent.flexStart;

    case 'center':
      return JustifyContent.center;

    case 'end':
      return JustifyContent.flexEnd;

    case 'space-between':
      return JustifyContent.spaceBetween;

    case 'space-around':
      return JustifyContent.spaceAround;
  }
}

function generateAlignItems(
  crossAlignment: BoxProps['crossAlignment'],
  center?: BoxProps['center'],
) {
  if (center) {
    return AlignItems.center;
  }

  switch (crossAlignment) {
    default:
      // align-items defaults to stretch but it's not available in the JustifyContent enum
      return undefined;
    case 'start':
      return AlignItems.flexStart;

    case 'center':
      return AlignItems.center;

    case 'end':
      return AlignItems.flexEnd;
  }
}

export const box: UIComponentFactory<BoxElement> = ({ element, ...params }) => {
  const isHorizontal = element.props.direction === 'horizontal';

  const scrollBehavior = params.isScrollableContainer
    ? {
        ref: params.scrollableContainerRef,
        onScroll: params.setScroll,
      }
    : {};

  return {
    element: 'Box',
    children: getJsxChildren(element).map((children) =>
      mapToTemplate({
        ...params,
        isScrollableContainer: false,
        isInHorizontalPanel: params.isInHorizontalPanel || isHorizontal,
        element: children as JSXElement,
      }),
    ) as NonEmptyArray<UIComponent>,
    props: {
      display: Display.Flex,
      flexDirection: isHorizontal ? FlexDirection.Row : FlexDirection.Column,
      justifyContent: generateJustifyContent(element.props.alignment),
      alignItems: generateAlignItems(
        element.props.crossAlignment,
        element.props.center,
      ),
      ...scrollBehavior,
      className: isHorizontal
        ? HORIZONTAL_PANEL_CLASS_NAME
        : 'snap-ui-renderer__panel',
      color: TextColor.textDefault,
    },
  };
};
