import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import mockState from '../../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import * as BackgroundConnection from '../../../store/background-connection';
import { MarketingConsentSheet } from './marketing-consent-sheet';

const mockStore = configureMockStore();

const flattenArgs = (value: unknown): unknown[] =>
  Array.isArray(value) ? value.flatMap(flattenArgs) : [value];

describe('MarketingConsentSheet', () => {
  let submitRequestToBackgroundSpy: jest.SpyInstance;

  beforeEach(() => {
    submitRequestToBackgroundSpy = jest
      .spyOn(BackgroundConnection, 'submitRequestToBackground')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    submitRequestToBackgroundSpy.mockRestore();
    jest.clearAllMocks();
  });

  it('invokes onConfirm without calling OAuth marketing consent background methods', async () => {
    const onConfirm = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();

    renderWithProvider(
      <MarketingConsentSheet
        isOpen
        isSubmitting={false}
        title="Marketing consent"
        description="Confirm marketing preference"
        confirmLabel="Confirm"
        testId="marketing-consent-sheet"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
      mockStore(mockState),
    );

    fireEvent.click(screen.getByTestId('marketing-consent-sheet-confirm'));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    const backgroundArgs = submitRequestToBackgroundSpy.mock.calls.flatMap(
      (call) => flattenArgs(call),
    );
    expect(backgroundArgs).not.toContain('OAuthService:setMarketingConsent');
    expect(backgroundArgs).not.toContain('OAuthService:getMarketingConsent');
  });

  it('renders an alert error and blocks closing while submitting', () => {
    const onConfirm = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();

    renderWithProvider(
      <MarketingConsentSheet
        isOpen
        isSubmitting
        title="Marketing consent"
        description="Confirm marketing preference"
        confirmLabel="Confirm"
        testId="marketing-consent-sheet"
        error="Something went wrong"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
      mockStore(mockState),
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(
      screen.getByTestId('marketing-consent-sheet-confirm'),
    ).toBeDisabled();

    fireEvent.click(screen.getByTestId('marketing-consent-sheet-cancel'));
    fireEvent.click(screen.getByTestId('marketing-consent-sheet-close'));

    expect(onClose).not.toHaveBeenCalled();
  });
});
