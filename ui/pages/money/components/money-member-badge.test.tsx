import * as React from 'react';
import { screen } from '@testing-library/react';
import { renderWithLocalization } from '../../../../test/lib/render-helpers';
import { MoneyMemberBadge } from './money-member-badge';

describe('MoneyMemberBadge', () => {
  it('renders the Member badge with default testId', () => {
    renderWithLocalization(<MoneyMemberBadge />);

    const badge = screen.getByTestId('money-home-premium-tag');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Member');
  });

  it('supports a custom testId', () => {
    renderWithLocalization(<MoneyMemberBadge testId="custom-member-badge" />);

    expect(screen.getByTestId('custom-member-badge')).toHaveTextContent(
      'Member',
    );
  });
});
