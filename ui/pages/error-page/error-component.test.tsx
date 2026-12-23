import React from 'react';
import { useSelector } from 'react-redux';
import '@testing-library/jest-dom';
import { act, fireEvent } from '@testing-library/react';
import thunk from 'redux-thunk';
import configureMockState from 'redux-mock-store';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import { useI18nContext } from '../../hooks/useI18nContext';
import { MetaMetricsContext } from '../../contexts/metametrics';
import { getConsentDecisionMade, getOptedIn } from '../../selectors';
import { getMessage } from '../../helpers/utils/i18n-helper';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import mockState from '../../../test/data/mock-state.json';
import { reloadExtensionFromUi } from '../../helpers/utils/reload-extension-from-ui';
import ErrorPage from './error-page.component';

jest.mock('../../hooks/useI18nContext', () => ({
  useI18nContext: jest.fn(),
}));

jest.mock('../../helpers/utils/reload-extension-from-ui', () => ({
  reloadExtensionFromUi: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../hooks/subscription/useSubscription', () => ({
  useUserSubscriptions: jest.fn(() => ({
    customerId: 'test-shield-customer-id',
    subscriptions: [],
    trialedProducts: [],
    loading: false,
    error: null,
  })),
}));

jest.mock('../../hooks/useAppReview', () => ({
  useAppReview: () => ({
    recordBlocker: jest.fn().mockResolvedValue(undefined),
  }),
}));

describe('ErrorPage', () => {
  const useSelectorMock = useSelector as jest.Mock;
  const mockTrackEvent = jest.fn();
  const mockMetaMetricsContext = {
    trackEvent: mockTrackEvent,
    bufferedTrace: jest.fn(),
    bufferedEndTrace: jest.fn(),
    onboardingParentContext: { current: null },
  };
  const MockError = new Error(
    "Cannot read properties of undefined (reading 'message')",
  ) as Error & { code?: string };
  MockError.code = '500';

  const mockI18nContext = jest
    .fn()
    .mockReturnValue((key: string, variables: string[]) =>
      getMessage('en', messages, key, variables),
    );

  beforeEach(() => {
    useSelectorMock.mockImplementation((selector) => {
      if (selector === getConsentDecisionMade) {
        return true;
      }
      if (selector === getOptedIn) {
        return true;
      }
      return undefined;
    });
    (useI18nContext as jest.Mock).mockImplementation(mockI18nContext);
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should render the error message, code, and name if provided', () => {
    const { getByTestId } = renderWithProvider(
      <MetaMetricsContext.Provider value={mockMetaMetricsContext}>
        <ErrorPage error={MockError} />
      </MetaMetricsContext.Provider>,
      configureMockState([thunk])(mockState),
    );

    expect(
      getByTestId('error-page-error-message').textContent,
    ).toMatchInlineSnapshot(
      `"Message: Cannot read properties of undefined (reading 'message')"`,
    );
    expect(
      getByTestId('error-page-error-code').textContent,
    ).toMatchInlineSnapshot(`"Code: 500"`);
    expect(
      getByTestId('error-page-error-name').textContent,
    ).toMatchInlineSnapshot(`"Code: Error"`);
  });

  it('should not render error details if no error information is provided', () => {
    const error = {};

    const { queryByTestId } = renderWithProvider(
      <MetaMetricsContext.Provider value={mockMetaMetricsContext}>
        <ErrorPage error={error} />
      </MetaMetricsContext.Provider>,
      configureMockState([thunk])(mockState),
    );

    expect(queryByTestId('error-page-error-message')).toBeNull();
    expect(queryByTestId('error-page-error-code')).toBeNull();
    expect(queryByTestId('error-page-error-name')).toBeNull();
    expect(queryByTestId('error-page-error-stack')).toBeNull();
  });

  it('should render sentry user feedback form and submit sentry report successfully when metrics is opted in', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MetaMetricsContext.Provider value={mockMetaMetricsContext}>
        <ErrorPage error={MockError} />
      </MetaMetricsContext.Provider>,
      configureMockState([thunk])(mockState),
    );
    const describeButton = getByTestId(
      'error-page-describe-what-happened-button',
    );
    fireEvent.click(describeButton);
    expect(
      queryByTestId('error-page-sentry-feedback-modal'),
    ).toBeInTheDocument();
    const textarea = getByTestId('error-page-sentry-feedback-textarea');
    fireEvent.change(textarea, {
      target: { value: 'Something went wrong on develop option page' },
    });
    const submitButton = getByTestId(
      'error-page-sentry-feedback-submit-button',
    );
    fireEvent.click(submitButton);
    expect(
      queryByTestId('error-page-sentry-feedback-modal'),
    ).not.toBeInTheDocument();
    expect(
      queryByTestId('error-page-sentry-feedback-success-modal'),
    ).toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(
      queryByTestId('error-page-sentry-feedback-modal'),
    ).not.toBeInTheDocument();
  });

  it('should render not sentry user feedback option when metrics is not opted in', () => {
    useSelectorMock.mockImplementation((selector) => {
      if (selector === getConsentDecisionMade) {
        return true;
      }
      if (selector === getOptedIn) {
        return false;
      }
      return undefined;
    });
    const { queryByTestId } = renderWithProvider(
      <MetaMetricsContext.Provider value={mockMetaMetricsContext}>
        <ErrorPage error={MockError} />
      </MetaMetricsContext.Provider>,
      configureMockState([thunk])(mockState),
    );
    const describeButton = queryByTestId(
      'error-page-describe-what-happened-button',
    );

    expect(describeButton).toBeNull();
  });

  it('reloads the extension when the "Try Again" button is clicked', () => {
    const { getByTestId } = renderWithProvider(
      <MetaMetricsContext.Provider value={mockMetaMetricsContext}>
        <ErrorPage error={MockError} />
      </MetaMetricsContext.Provider>,
      configureMockState([thunk])(mockState),
    );
    const tryAgainButton = getByTestId('error-page-try-again-button');
    fireEvent.click(tryAgainButton);
    expect(reloadExtensionFromUi).toHaveBeenCalledTimes(1);
  });

  it('should open the support consent modal when the "Contact Support" button is clicked', () => {
    window.open = jest.fn();
    const store = configureMockState([thunk])(mockState);

    const { getByTestId } = renderWithProvider(
      <MetaMetricsContext.Provider value={mockMetaMetricsContext}>
        <ErrorPage error={MockError} />
      </MetaMetricsContext.Provider>,
      store,
    );

    const contactSupportButton = getByTestId(
      'error-page-contact-support-button',
    );
    fireEvent.click(contactSupportButton);
    expect(getByTestId('visit-support-data-consent-modal')).toBeInTheDocument();
  });
});
