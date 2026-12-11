import React from 'react';
import { Navigate } from 'react-router-dom';
import type { RouteObject } from 'react-router-dom';
import { mmLazy, type MMLazyComponent } from '../../helpers/utils/mm-lazy';

/**
 * Every contacts page, each loaded from its own chunk. Add a new one here as
 * `mmLazy(() => import('<path>'))` and render it as `<CONTACTS_PAGES.Name />`.
 */
export const CONTACTS_PAGES = {
  ContactsListPage: mmLazy(() => import('./contacts-list-page')),
  AddContactPage: mmLazy(() => import('./add-contact-page')),
  ContactDetailsPage: mmLazy(() => import('./contact-details-page')),
  EditContactPage: mmLazy(() => import('./edit-contact-page')),
} as const satisfies Record<string, MMLazyComponent>;

export const contactsRoutes: RouteObject[] = [
  { index: true, element: <CONTACTS_PAGES.ContactsListPage /> },
  { path: 'add', element: <CONTACTS_PAGES.AddContactPage /> },
  {
    path: 'view/:chainId/:address',
    element: <CONTACTS_PAGES.ContactDetailsPage />,
  },
  {
    path: 'edit/:chainId/:address',
    element: <CONTACTS_PAGES.EditContactPage />,
  },
  { path: '*', element: <Navigate to="." replace /> },
];
