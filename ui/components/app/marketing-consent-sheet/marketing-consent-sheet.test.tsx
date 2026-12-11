import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { FontWeight, Text } from '@metamask/design-system-react';
import { enLocale as messages } from '../../../../test/lib/i18n-helpers';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { useI18nContext } from '../../../hooks/useI18nContext';
import * as BackgroundConnection from '../../../store/background-connection';
import {
  MarketingConsentSheet,
  type MarketingConsentSheetProps,
} from './marketing-consent-sheet';

const createDefaultProps = (
  overrides: Partial<MarketingConsentSheetProps> = {},
): MarketingConsentSheetProps => ({
  isOpen: true,
  isSubmitting: false,
  title: messages.notificationsSettingsMarketingConsentSheetTitle.message,
  paragraphs: [
    messages.notificationsSettingsMarketingConsentSheetDescription.message,
  ],
  confirmLabel:
    messages.notificationsSettingsMarketingConsentSheetOptIn.message,
  testId: 'marketing-consent-sheet',
  error: null,
  onClose: jest.fn(),
  onConfirm: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

const SheetWithTranslatedHint = (
  props: Partial<MarketingConsentSheetProps>,
) => {
  const t = useI18nContext();

  return (
    <MarketingConsentSheet
      {...createDefaultProps(props)}
      paragraphs={[
        t('notificationsSettingsMarketingConsentSheetDescription'),
        t('notificationsSettingsMarketingConsentSheetTurnOffHint', [
          <Text asChild key="settings" fontWeight={FontWeight.Bold}>
            <span>{t('settings')}</span>
          </Text>,
          <Text asChild key="security-and-privacy" fontWeight={FontWeight.Bold}>
            <span>{t('securityAndPrivacy')}</span>
          </Text>,
        ]),
      ]}
    />
  );
};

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

  it('renders title, paragraphs, and action buttons when open', () => {
    renderWithProvider(<MarketingConsentSheet {...createDefaultProps()} />);

    expect(screen.getByTestId('marketing-consent-sheet')).toBeInTheDocument();
    expect(
      screen.getByText(
        messages.notificationsSettingsMarketingConsentSheetTitle.message,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        messages.notificationsSettingsMarketingConsentSheetDescription.message,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('marketing-consent-sheet-cancel'),
    ).toHaveTextContent(messages.cancel.message);
    expect(
      screen.getByTestId('marketing-consent-sheet-confirm'),
    ).toHaveTextContent(
      messages.notificationsSettingsMarketingConsentSheetOptIn.message,
    );
  });

  it('renders the turn-off hint paragraph with substituted path values', () => {
    renderWithProvider(<SheetWithTranslatedHint />);

    const expectedHint =
      messages.notificationsSettingsMarketingConsentSheetTurnOffHint.message
        .replace('$1', messages.settings.message)
        .replace('$2', messages.securityAndPrivacy.message);

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent?.trim() === expectedHint,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(messages.settings.message)).toBeInTheDocument();
    expect(
      screen.getByText(messages.securityAndPrivacy.message),
    ).toBeInTheDocument();
  });

  it('renders error message when error is provided', () => {
    renderWithProvider(
      <MarketingConsentSheet
        {...createDefaultProps({ error: 'Something went wrong' })}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('calls onClose when cancel or close button is clicked', () => {
    const onClose = jest.fn();
    renderWithProvider(
      <MarketingConsentSheet {...createDefaultProps({ onClose })} />,
    );

    fireEvent.click(screen.getByTestId('marketing-consent-sheet-cancel'));
    fireEvent.click(screen.getByTestId('marketing-consent-sheet-close'));

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('calls onConfirm without calling OAuth marketing consent background methods', async () => {
    const onConfirm = jest.fn().mockResolvedValue(undefined);
    renderWithProvider(
      <MarketingConsentSheet {...createDefaultProps({ onConfirm })} />,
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

  it('disables buttons and prevents closing while submitting', () => {
    const onClose = jest.fn();
    renderWithProvider(
      <MarketingConsentSheet
        {...createDefaultProps({ isSubmitting: true, onClose })}
      />,
    );

    expect(screen.getByTestId('marketing-consent-sheet-cancel')).toBeDisabled();
    expect(
      screen.getByTestId('marketing-consent-sheet-confirm'),
    ).toBeDisabled();

    fireEvent.click(screen.getByTestId('marketing-consent-sheet-cancel'));
    fireEvent.click(screen.getByTestId('marketing-consent-sheet-close'));

    expect(onClose).not.toHaveBeenCalled();
  });
});
