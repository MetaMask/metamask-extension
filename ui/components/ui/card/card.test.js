import * as React from 'react';
import { render } from '@testing-library/react';
import { BackgroundColor } from '../../../helpers/constants/design-system';
import Card from '.';

describe('Card', () => {
  it('should render the Card without crashing', () => {
    const { getByText } = render(<Card>Card content</Card>);

    expect(getByText('Card content')).toBeDefined();
  });

  it('should apply the default padding as a class', () => {
    const { getByText } = render(<Card>Card content</Card>);

    expect(getByText('Card content')).toHaveClass('p-4');
  });

  it('should let directional padding props override the default padding', () => {
    const { getByText } = render(
      <Card paddingTop={1} paddingBottom={1}>
        Card content
      </Card>,
    );

    expect(getByText('Card content')).toHaveClass('p-4', 'pt-1', 'pb-1');
  });

  it('should omit the border classes when border is false', () => {
    const { getByText } = render(<Card border={false}>Card content</Card>);

    expect(getByText('Card content')).not.toHaveClass('border');
  });

  it('should map legacy background colors and fall back for unmapped values', () => {
    const { getByText, rerender } = render(
      <Card backgroundColor={BackgroundColor.backgroundAlternative}>
        Card content
      </Card>,
    );

    expect(getByText('Card content')).toHaveClass('bg-alternative');

    rerender(
      <Card backgroundColor={BackgroundColor.iconDefault}>Card content</Card>,
    );
    expect(getByText('Card content')).toHaveClass('bg-icon-default');
  });
});
