import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { CONTACTS_ROUTE } from '../../helpers/constants/routes';
import { contactsRoutes } from './contacts-router';

jest.mock('./contacts-list-page', () => ({
  ContactsListPage: () => <div data-testid="contacts-list" />,
}));
jest.mock('./contact-details-page', () => ({
  ContactDetailsPage: () => null,
}));
jest.mock('./add-contact-page', () => ({ AddContactPage: () => null }));
jest.mock('./edit-contact-page', () => ({ EditContactPage: () => null }));

describe('contactsRoutes', () => {
  it('redirects an unknown contacts path to the contacts list', async () => {
    const router = createMemoryRouter(
      [{ path: CONTACTS_ROUTE, children: contactsRoutes }],
      { initialEntries: [`${CONTACTS_ROUTE}/unknown/path`] },
    );

    const { getByTestId } = render(<RouterProvider router={router} />);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(CONTACTS_ROUTE),
    );
    expect(getByTestId('contacts-list')).toBeInTheDocument();
  });
});
