/**
 * Route state read by the account list page.
 */
export type AccountListLocationState = {
  /** Opens the page directly in "Manage accounts" mode. */
  editMode?: boolean;
  /** The page was reached from a fresh tab, so back goes to the home route. */
  fromFreshTab?: boolean;
};
