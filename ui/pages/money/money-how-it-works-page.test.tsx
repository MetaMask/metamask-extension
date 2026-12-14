import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithLocalization } from '../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import {
  DEFAULT_ROUTE,
  MONEY_HOME_ROUTE,
  PREVIOUS_ROUTE,
} from '../../helpers/constants/routes';
import { useMoneyAnalytics } from '../../hooks/money/useMoneyAnalytics';
import { createMoneyAnalyticsMock } from '../../hooks/money/useMoneyAnalytics.mock';
import { MoneyScreenName } from './constants/money-events';
import { MoneyHowItWorksPage } from './money-how-it-works-page';

const mockUseMoneyAccountAvailability = jest.fn();
const mockUseMoneyAccountBalance = jest.fn();
const mockNavigate = jest.fn();
const mockUseLocation = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  Navigate: ({ to }: { to: string }) => (
    <div data-testid="navigate" data-to={to} />
  ),
  useNavigate: () => mockNavigate,
  useLocation: () => mockUseLocation(),
}));

jest.mock('../../hooks/money/use-money-account-availability', () => ({
  useMoneyAccountAvailability: () => mockUseMoneyAccountAvailability(),
}));

jest.mock('../../hooks/money/useMoneyAccountBalance', () => ({
  useMoneyAccountBalance: () => mockUseMoneyAccountBalance(),
}));

const mockMoneyAnalytics = createMoneyAnalyticsMock();
jest.mock('../../hooks/money/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));
const mockUseMoneyAnalytics = jest.mocked(useMoneyAnalytics);

describe('MoneyHowItWorksPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLocation.mockReturnValue({ key: 'ci9s3nlq' });
    mockUseMoneyAnalytics.mockReturnValue(mockMoneyAnalytics);
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: {
        isAvailable: true,
        address: '0x0000000000000000000000000000000000000001',
      },
      isLoading: false,
    });
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercentFormatted: '4.2%',
    });
  });

  it('tracks the screen view once Money Account is available', () => {
    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(mockUseMoneyAnalytics).toHaveBeenCalledWith({
      screenName: MoneyScreenName.MoneyHowItWorks,
    });
    expect(mockMoneyAnalytics.trackScreenViewed).toHaveBeenCalledTimes(1);
  });

  it('does not track the screen view while availability is resolving', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: true,
    });

    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(mockMoneyAnalytics.trackScreenViewed).not.toHaveBeenCalled();
  });

  it('redirects home when Money Account is unavailable', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: false,
    });

    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute(
      'data-to',
      DEFAULT_ROUTE,
    );
  });

  it('shows a loading state while availability is resolving', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: true,
    });

    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(
      screen.getByTestId('money-how-it-works-loading'),
    ).toBeInTheDocument();
  });

  it('renders the intro, FAQ questions, and disclosures', () => {
    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(screen.getByTestId('money-how-it-works-title')).toHaveTextContent(
      messages.moneyHowItWorks.message,
    );
    expect(
      screen.getByTestId('money-how-it-works-description-1'),
    ).toHaveTextContent('earn up to 4.2% APY');
    expect(
      screen.getByTestId('money-how-it-works-faq-title'),
    ).toHaveTextContent(messages.moneyHowItWorksFaqTitle.message);
    [
      messages.moneyHowItWorksFaqMoneyAccountQuestion.message,
      messages.moneyHowItWorksFaqSafeQuestion.message,
      messages.moneyHowItWorksFaqControlsQuestion.message,
      messages.moneyHowItWorksFaqPrimarySrpQuestion.message,
      messages.moneyHowItWorksFaqReinstallQuestion.message,
      messages.moneyHowItWorksFaqFeesQuestion.message,
      messages.moneyHowItWorksFaqApyQuestion.message,
      messages.moneyHowItWorksFaqYieldQuestion.message,
      messages.moneyHowItWorksFaqTokensQuestion.message,
      messages.moneyHowItWorksFaqLockedQuestion.message,
      messages.moneyHowItWorksFaqIdentityQuestion.message,
      messages.moneyHowItWorksFaqCountriesQuestion.message,
    ].forEach((question) => {
      expect(screen.getByText(question)).toBeInTheDocument();
    });
    expect(
      screen.getAllByTestId(/^money-how-it-works-faq-.+-details$/u),
    ).toHaveLength(12);
    expect(
      screen.getByTestId('money-how-it-works-disclosures-title'),
    ).toHaveTextContent(messages.moneyHowItWorksDisclosuresTitle.message);
    expect(
      screen.getByTestId('money-how-it-works-disclosures-body'),
    ).toHaveTextContent(messages.moneyHowItWorksDisclosuresBody.message);
  });

  it('expands and collapses a FAQ answer', () => {
    renderWithLocalization(<MoneyHowItWorksPage />);

    const question = screen.getByTestId('money-how-it-works-faq-fees');
    const details = screen.getByTestId('money-how-it-works-faq-fees-details');
    expect(details).not.toHaveAttribute('open');
    expect(
      screen.getByTestId('money-how-it-works-faq-fees-answer'),
    ).toHaveTextContent(messages.moneyHowItWorksFaqFeesAnswer.message);

    fireEvent.click(question);

    expect(details).toHaveAttribute('open');

    fireEvent.click(question);

    expect(details).not.toHaveAttribute('open');
  });

  it('substitutes the max deposit into the tokens FAQ answer', () => {
    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(
      screen.getByTestId('money-how-it-works-faq-tokens-answer'),
    ).toHaveTextContent(
      "Note: There's an initial max deposit of $100,000 per token to ensure liquidity.",
    );
  });

  it('substitutes the APY into the Money account FAQ answer', () => {
    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(
      screen.getByTestId('money-how-it-works-faq-money-account-answer'),
    ).toHaveTextContent(
      'An account that earns up to 4.2% variable APY. You deposit funds, which are held in the account as mUSD, and earn up to 4.2% APY.',
    );
  });

  it('navigates back from the header button', () => {
    renderWithLocalization(<MoneyHowItWorksPage />);

    fireEvent.click(screen.getByTestId('money-how-it-works-back-button'));

    expect(mockNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);
  });

  it('back button navigates to Money home when the page was opened directly by URL', () => {
    mockUseLocation.mockReturnValue({ key: 'default' });

    renderWithLocalization(<MoneyHowItWorksPage />);

    fireEvent.click(screen.getByTestId('money-how-it-works-back-button'));

    expect(mockNavigate).toHaveBeenCalledWith(MONEY_HOME_ROUTE, {
      replace: true,
      state: { fromFreshTab: true },
    });
  });

  it('falls back to an em dash when APY is unavailable', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercentFormatted: undefined,
    });

    renderWithLocalization(<MoneyHowItWorksPage />);

    expect(
      screen.getByTestId('money-how-it-works-description-1'),
    ).toHaveTextContent('earn up to — APY');
  });
});
