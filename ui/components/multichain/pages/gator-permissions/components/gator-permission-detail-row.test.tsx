import React from 'react';
import { render, screen } from '@testing-library/react';
import { GatorPermissionDetailRow } from './gator-permission-detail-row';

describe('GatorPermissionDetailRow', () => {
  it('renders a string value as styled text', () => {
    render(<GatorPermissionDetailRow label="Label" value="Value" testId="v" />);

    const value = screen.getByTestId('v');
    expect(value.tagName).toBe('P');
    expect(value).toHaveClass('text-alternative');
  });

  it('renders a non-string value in a styled div instead of a paragraph', () => {
    render(
      <GatorPermissionDetailRow
        label="Label"
        value={
          <ul>
            <li>One</li>
          </ul>
        }
        testId="v"
      />,
    );

    const value = screen.getByTestId('v');
    expect(value.tagName).toBe('DIV');
    expect(value).toHaveClass('text-alternative');
    expect(value.querySelector('ul')).not.toBeNull();
  });
});
