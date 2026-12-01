/**
 * @jest-environment jsdom
 */
import React from 'react';
import log from 'loglevel';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ENVIRONMENT_TYPE_NOTIFICATION } from '../../../../shared/constants/app';
import { MetaMetricsEventName } from '../../../../shared/constants/metametrics';
import { getEnvironmentType } from '../../../../shared/lib/environment-type';
import { ExtensionUpdateTakeover } from './extension-update-takeover';

const mockTrackEvent = jest.fn();

jest.mock('../../../hooks/useI18nContext', () => ({
  useI18nContext: () => (key: string) => key,
}));

jest.mock('../../../hooks/useAnalytics', () => ({
  useAnalytics: () => ({
    createEventBuilder: (name: string) => {
      const properties: Record<string, unknown> = {};
      const builder = {
        addCategory: () => builder,
        addProperties: (nextProperties: Record<string, unknown>) => {
          Object.assign(properties, nextProperties);
          return builder;
        },
        build: () => ({ name, properties: { ...properties } }),
      };
      return builder;
    },
    trackEvent: mockTrackEvent,
  }),
}));

jest.mock('../../../../shared/lib/environment-type', () => ({
  getEnvironmentType: jest.fn(() => 'fullscreen'),
}));

jest.mock('../../../store/actions', () => ({
  openUpdateTabAndReload: jest.fn(),
  setUpdateModalLastDismissedAt: jest.fn(),
}));

const { openUpdateTabAndReload, setUpdateModalLastDismissedAt } =
  jest.requireMock('../../../store/actions');

function eventNames(): string[] {
  return mockTrackEvent.mock.calls.map(([event]) => event.name);
}

describe('ExtensionUpdateTakeover', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getEnvironmentType).mockReturnValue('fullscreen');
    openUpdateTabAndReload.mockResolvedValue(undefined);
    setUpdateModalLastDismissedAt.mockResolvedValue(undefined);
    // jsdom's window.close() deletes the document and stops every timer,
    // including Jest's own timeout, so the rest of the file never finishes.
    jest.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the version update without a close button', async () => {
    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);

    expect(screen.getByTestId('extension-update-takeover')).toHaveAttribute(
      'data-variant',
      'versionUpdate',
    );
    expect(
      screen.getByTestId('extension-update-takeover-title'),
    ).toHaveTextContent('extensionUpdateTitle');
    expect(
      screen.getByTestId('extension-update-takeover-update-button'),
    ).toHaveTextContent('extensionUpdatePrimaryAction');
    expect(
      screen.getByTestId('extension-update-takeover-dismiss-button'),
    ).toHaveTextContent('extensionUpdateSecondaryAction');
    expect(
      screen.queryByRole('button', { name: 'close' }),
    ).not.toBeInTheDocument();
    expect(document.querySelector('img')).toHaveAttribute(
      'src',
      '/images/logo/metamask-fox.svg',
    );

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('extension-update-takeover-update-button'),
      );
    });
  });

  it('names the dialog with its title heading', () => {
    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'extensionUpdateTitle' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: 'extensionUpdateTitle' }),
    ).toBeInTheDocument();
  });

  it('renders the unsupported variant', () => {
    render(<ExtensionUpdateTakeover promptType="unsupportedVersion" />);

    expect(
      screen.getByTestId('extension-update-takeover-title'),
    ).toHaveTextContent('extensionUpdateUnsupportedTitle');
    expect(
      screen.getByTestId('extension-update-takeover-update-button'),
    ).toHaveTextContent('extensionUpdateUnsupportedPrimaryAction');
    expect(
      screen.getByTestId('extension-update-takeover-dismiss-button'),
    ).toHaveTextContent('extensionUpdateUnsupportedSecondaryAction');
  });

  it('disables both buttons while updating and allows retry after rejection', async () => {
    let rejectReload: (error: Error) => void = () => undefined;
    openUpdateTabAndReload.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectReload = reject;
        }),
    );
    const logError = jest
      .spyOn(log, 'error')
      .mockImplementation(() => undefined);

    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);
    const updateButton = screen.getByTestId(
      'extension-update-takeover-update-button',
    );
    const dismissButton = screen.getByTestId(
      'extension-update-takeover-dismiss-button',
    );
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(updateButton).toBeDisabled();
      expect(dismissButton).toBeDisabled();
    });
    fireEvent.click(updateButton);
    expect(openUpdateTabAndReload).toHaveBeenCalledTimes(1);

    rejectReload(new Error('reload failed'));

    await waitFor(() => {
      expect(updateButton).toBeEnabled();
      expect(dismissButton).toBeEnabled();
    });

    fireEvent.click(updateButton);
    await waitFor(() => {
      expect(openUpdateTabAndReload).toHaveBeenCalledTimes(2);
    });

    logError.mockRestore();
  });

  it('persists dismissal once and allows retry when persistence rejects', async () => {
    let rejectDismissal: (error: Error) => void = () => undefined;
    setUpdateModalLastDismissedAt.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectDismissal = reject;
        }),
    );

    render(<ExtensionUpdateTakeover promptType="unsupportedVersion" />);
    const dismissButton = screen.getByTestId(
      'extension-update-takeover-dismiss-button',
    );
    const updateButton = screen.getByTestId(
      'extension-update-takeover-update-button',
    );
    fireEvent.click(dismissButton);

    await waitFor(() => {
      expect(dismissButton).toBeDisabled();
      expect(updateButton).toBeDisabled();
    });
    fireEvent.click(dismissButton);
    expect(setUpdateModalLastDismissedAt).toHaveBeenCalledTimes(1);
    rejectDismissal(new Error('persist failed'));

    await waitFor(() => {
      expect(dismissButton).toBeEnabled();
    });
    setUpdateModalLastDismissedAt.mockResolvedValue(undefined);
    fireEvent.click(dismissButton);
    await waitFor(() => {
      expect(setUpdateModalLastDismissedAt).toHaveBeenCalledTimes(2);
    });
  });

  it('tracks one view per variant with the existing force-upgrade events', async () => {
    const { rerender } = render(
      <ExtensionUpdateTakeover promptType="versionUpdate" />,
    );

    await waitFor(() => {
      expect(eventNames()).toContain(
        MetaMetricsEventName.ForceUpgradeUpdateNeededPromptViewed,
      );
    });
    expect(eventNames()).toEqual([
      MetaMetricsEventName.ForceUpgradeUpdateNeededPromptViewed,
    ]);

    rerender(<ExtensionUpdateTakeover promptType="unsupportedVersion" />);
    await waitFor(() => {
      expect(eventNames()).toHaveLength(2);
    });

    fireEvent.click(
      screen.getByTestId('extension-update-takeover-update-button'),
    );
    fireEvent.click(
      screen.getByTestId('extension-update-takeover-dismiss-button'),
    );

    expect(mockTrackEvent.mock.calls.map(([event]) => event)).toEqual([
      {
        name: MetaMetricsEventName.ForceUpgradeUpdateNeededPromptViewed,
        properties: {},
      },
      {
        name: MetaMetricsEventName.ForceUpgradeUpdateNeededPromptViewed,
        properties: {},
      },
      {
        name: MetaMetricsEventName.ForceUpgradeClickedUpdateToLatestVersion,
        properties: {},
      },
    ]);
  });

  it('sends the update click event before requesting the reload', async () => {
    const order: string[] = [];
    mockTrackEvent.mockImplementation(async (event) => {
      await Promise.resolve();
      order.push(`track:${event.name}`);
    });
    openUpdateTabAndReload.mockImplementation(async () => {
      order.push('reload');
    });

    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);
    await waitFor(() => {
      expect(order).toStrictEqual([
        `track:${MetaMetricsEventName.ForceUpgradeUpdateNeededPromptViewed}`,
      ]);
    });
    fireEvent.click(
      screen.getByTestId('extension-update-takeover-update-button'),
    );

    await waitFor(() => {
      expect(order).toStrictEqual([
        `track:${MetaMetricsEventName.ForceUpgradeUpdateNeededPromptViewed}`,
        `track:${MetaMetricsEventName.ForceUpgradeClickedUpdateToLatestVersion}`,
        'reload',
      ]);
    });
    expect(openUpdateTabAndReload).toHaveBeenCalledWith({
      rejectPendingApprovals: false,
    });
  });

  it('asks the background to reject pending approvals in the reload request from a notification window', async () => {
    jest
      .mocked(getEnvironmentType)
      .mockReturnValue(ENVIRONMENT_TYPE_NOTIFICATION);

    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);
    fireEvent.click(
      screen.getByTestId('extension-update-takeover-update-button'),
    );

    await waitFor(() => {
      expect(openUpdateTabAndReload).toHaveBeenCalledTimes(1);
    });
    expect(openUpdateTabAndReload).toHaveBeenCalledWith({
      rejectPendingApprovals: true,
    });
  });

  it('closes a notification window after requesting the reload', async () => {
    const order: string[] = [];
    jest
      .mocked(getEnvironmentType)
      .mockReturnValue(ENVIRONMENT_TYPE_NOTIFICATION);
    openUpdateTabAndReload.mockImplementation(async () => {
      order.push('reload');
    });
    const closeWindow = jest.spyOn(window, 'close').mockImplementation(() => {
      order.push('close');
    });

    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);
    fireEvent.click(
      screen.getByTestId('extension-update-takeover-update-button'),
    );

    await waitFor(() => {
      expect(order).toStrictEqual(['reload', 'close']);
    });
    closeWindow.mockRestore();
  });

  it('keeps a full-screen tab open after requesting the reload', async () => {
    const closeWindow = jest
      .spyOn(window, 'close')
      .mockImplementation(() => undefined);

    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);
    fireEvent.click(
      screen.getByTestId('extension-update-takeover-update-button'),
    );

    await waitFor(() => {
      expect(openUpdateTabAndReload).toHaveBeenCalledTimes(1);
    });
    expect(closeWindow).not.toHaveBeenCalled();
    closeWindow.mockRestore();
  });

  it('keeps a notification window open and re-enables Update when the update request fails', async () => {
    jest
      .mocked(getEnvironmentType)
      .mockReturnValue(ENVIRONMENT_TYPE_NOTIFICATION);
    openUpdateTabAndReload.mockRejectedValueOnce(new Error('update failed'));
    const closeWindow = jest
      .spyOn(window, 'close')
      .mockImplementation(() => undefined);
    const logError = jest
      .spyOn(log, 'error')
      .mockImplementation(() => undefined);

    render(<ExtensionUpdateTakeover promptType="versionUpdate" />);
    const updateButton = screen.getByTestId(
      'extension-update-takeover-update-button',
    );
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(logError).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(updateButton).toBeEnabled();
    });
    expect(closeWindow).not.toHaveBeenCalled();
    closeWindow.mockRestore();
    logError.mockRestore();
  });
});
