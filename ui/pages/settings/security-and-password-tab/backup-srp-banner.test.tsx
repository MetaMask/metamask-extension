import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { KeyringTypes } from '@metamask/keyring-controller';
import mockState from '../../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import {
  ONBOARDING_REVIEW_SRP_ROUTE,
  SECURITY_AND_PASSWORD_ROUTE,
} from '../../../helpers/constants/routes';
import BackupSrpBanner from './backup-srp-banner';

const mockUseNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockUseNavigate,
}));

const PRIMARY_KEYRING_ID = mockState.metamask.keyrings[0].metadata.id;
const SECONDARY_KEYRING_ID = '01SECONDARYKEYRING0000000002';

const buildStore = ({
  firstTimeFlowType = 'create',
  seedPhraseBackedUp = true,
  srpBackupStatus = {},
  includeSecondary = true,
}: {
  firstTimeFlowType?: string;
  seedPhraseBackedUp?: boolean;
  srpBackupStatus?: Record<string, boolean>;
  includeSecondary?: boolean;
} = {}) =>
  configureMockStore([thunk])({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      firstTimeFlowType,
      seedPhraseBackedUp,
      srpBackupStatus,
      keyrings: [
        mockState.metamask.keyrings[0],
        ...(includeSecondary
          ? [
              {
                type: KeyringTypes.hd,
                accounts: ['0x1111111111111111111111111111111111111111'],
                metadata: { id: SECONDARY_KEYRING_ID, name: '' },
              },
            ]
          : []),
      ],
      accountTree: {
        wallets: {
          [`entropy:${PRIMARY_KEYRING_ID}`]: {
            id: `entropy:${PRIMARY_KEYRING_ID}`,
            type: 'entropy',
            groups: {},
            metadata: {
              name: 'Wallet 1',
              entropy: { id: PRIMARY_KEYRING_ID },
            },
          },
          ...(includeSecondary
            ? {
                [`entropy:${SECONDARY_KEYRING_ID}`]: {
                  id: `entropy:${SECONDARY_KEYRING_ID}`,
                  type: 'entropy',
                  groups: {},
                  metadata: {
                    name: 'Wallet 2',
                    entropy: { id: SECONDARY_KEYRING_ID },
                  },
                },
              }
            : []),
        },
      },
    },
  });

describe('BackupSrpBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not render when all wallets are backed up', () => {
    renderWithProvider(<BackupSrpBanner />, buildStore());

    expect(
      screen.queryByTestId('security-backup-srp-banner'),
    ).not.toBeInTheDocument();
  });

  it('shows single-wallet title and navigates to that wallet backup flow when 1 wallet is not backed up', () => {
    renderWithProvider(
      <BackupSrpBanner />,
      buildStore({
        seedPhraseBackedUp: true,
        srpBackupStatus: { [SECONDARY_KEYRING_ID]: false },
      }),
    );

    expect(
      screen.getByText("Important! Wallet 2 isn't backed up"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('Back up now'));

    const expectedParams = new URLSearchParams({
      isFromReminder: 'true',
      isFromSettingsSecurity: 'true',
      keyringId: SECONDARY_KEYRING_ID,
      previousPage: SECURITY_AND_PASSWORD_ROUTE,
    });
    expect(mockUseNavigate).toHaveBeenCalledWith(
      `${ONBOARDING_REVIEW_SRP_ROUTE}/?${expectedParams.toString()}`,
    );
  });

  it('shows multi-wallet count title and prioritizes primary wallet when 2 or more wallets are not backed up', () => {
    renderWithProvider(
      <BackupSrpBanner />,
      buildStore({
        seedPhraseBackedUp: false,
        srpBackupStatus: {
          [PRIMARY_KEYRING_ID]: false,
          [SECONDARY_KEYRING_ID]: false,
        },
      }),
    );

    expect(
      screen.getByText("Important! 2 wallets aren't backed up"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('Back up now'));

    const expectedParams = new URLSearchParams({
      isFromReminder: 'true',
      isFromSettingsSecurity: 'true',
      keyringId: PRIMARY_KEYRING_ID,
      previousPage: SECURITY_AND_PASSWORD_ROUTE,
    });
    expect(mockUseNavigate).toHaveBeenCalledWith(
      `${ONBOARDING_REVIEW_SRP_ROUTE}/?${expectedParams.toString()}`,
    );
  });
});
