import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { PermissionsHubSection } from './permissions-hub-section';

describe('PermissionsHubSection', () => {
  const rows = [
    { label: 'Connections', total: 3, route: '/permissions' },
    { label: 'Token approvals', route: '/gator-permissions/token-approvals' },
  ];

  it('renders the title and each row, with a count only when given', () => {
    const { getByText, getAllByTestId } = render(
      <PermissionsHubSection title="dApps" rows={rows} onSelect={jest.fn()} />,
    );

    expect(getByText('dApps')).toBeInTheDocument();
    const items = getAllByTestId('permission-list-item');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Connections3');
    expect(items[1]).toHaveTextContent(/^Token approvals$/u);
  });

  it("calls onSelect with the clicked row's route", () => {
    const onSelect = jest.fn();
    const { getByText } = render(
      <PermissionsHubSection title="dApps" rows={rows} onSelect={onSelect} />,
    );

    fireEvent.click(getByText('Token approvals'));

    expect(onSelect).toHaveBeenCalledWith('/gator-permissions/token-approvals');
  });
});
