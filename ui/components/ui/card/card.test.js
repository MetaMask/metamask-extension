import * as React from 'react';
import { render } from '@testing-library/react';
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
});
