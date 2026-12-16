import React from 'react';
import { it } from '@jest/globals';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { BigNumber } from 'bignumber.js';
import { renderWithLocalization } from '../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import {
  MONEY_ACTIVITY_ROUTE,
  MONEY_EARN_ROUTE,
  MONEY_HOW_IT_WORKS_ROUTE,
} from '../../helpers/constants/routes';
import { selectMoneyEarningSectionEnabled } from '../../selectors/money/money-account-feature-flags';
import { getPrivacyMode } from '../../selectors/selectors';
import { AppLayoutProvider } from '../../contexts/app-layout';
import { useMoneyAnalytics } from '../../hooks/money/useMoneyAnalytics';
import { createMoneyAnalyticsMock } from '../../hooks/money/useMoneyAnalytics.mock';
import {
  MONEY_URLS,
  MoneyBottomSheetName,
  MoneyButtonIntent,
  MoneyButtonType,
  MoneyComponentName,
  MoneyOnboardingStepAction,
  MoneyScreenName,
  MoneyTooltipName,
  MoneyTooltipType,
  type MoneyRedirectTarget,
} from './constants/money-events';
import { MoneyHomePage } from './money-home-page';
import MOCK_MONEY_TRANSACTIONS from './constants/mock-activity-data';
import { onchainItem } from './types/money-activity';

const mockUseMoneyAccountAvailability = jest.fn();
const mockUseMoneyAccountLifecycle = jest.fn();
const mockUseMoneyAccountBalance = jest.fn();
const mockUseMoneyAccountInterest = jest.fn();
const mockUseMoneyDepositTokens = jest.fn();
const mockUseMoneyActivityItems = jest.fn();
const mockUseMoneyActivityItemClick = jest.fn();
const mockUseMoneyAccountDeposit = jest.fn();
const mockInitiateDeposit = jest.fn();
const mockUseMoneyAccountWithdrawal = jest.fn();
const mockInitiateWithdrawal = jest.fn();
const mockUseUpgradeMoneyAccount = jest.fn();
const mockUseOpenMoneyFtueOnFirstVisit = jest.fn();
const mockNavigate = jest.fn();
const mockSelectMoneyEarningSectionEnabled = jest.mocked(
  selectMoneyEarningSectionEnabled,
);
const mockGetPrivacyMode = jest.mocked(getPrivacyMode);

const DEPOSIT_TOKEN = {
  address: '0x0000000000000000000000000000000000000001',
  chainId: '0x1',
  decimals: 6,
  image: 'usdc.png',
  moneyFiatAmountUsd: 12,
  secondary: '$12.00',
  symbol: 'USDC',
  title: 'USD Coin',
  tokenFiatAmount: 12,
};

const interestResponse = (value: string) => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  interest_earned_usd: value,
});

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) =>
    selector({ metamask: {} }),
}));

jest.mock(
  '../../components/app/modals/visit-support-data-consent-modal',
  () => ({
    // eslint-disable-next-line @typescript-eslint/naming-convention
    __esModule: true,
    default: () => null,
    useOpenSupport: () => jest.fn(),
  }),
);

jest.mock('../../selectors/money/money-account-feature-flags', () => ({
  ...jest.requireActual('../../selectors/money/money-account-feature-flags'),
  selectMoneyEarningSectionEnabled: jest.fn(),
}));
jest.mock('../../selectors/selectors', () => ({
  ...jest.requireActual('../../selectors/selectors'),
  getPrivacyMode: jest.fn(),
}));
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  Navigate: ({ to }: { to: string }) => (
    <div data-testid="navigate" data-to={to} />
  ),
  useNavigate: () => mockNavigate,
  // Keep Link as a plain anchor so it does not depend on router context
  // from a second react-router-dom instance created by requireActual.
  Link: ({
    to,
    children,
    onClick,
    ...props
  }: {
    to: string;
    children?: React.ReactNode;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      href={to}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
      {...props}
    >
      {children}
    </a>
  ),
}));
jest.mock('../../hooks/money/use-money-account-availability', () => ({
  useMoneyAccountAvailability: () => mockUseMoneyAccountAvailability(),
}));
jest.mock('../../hooks/money/use-money-account-lifecycle', () => ({
  useMoneyAccountLifecycle: () => mockUseMoneyAccountLifecycle(),
}));
jest.mock('../../hooks/money/useMoneyAccountBalance', () => ({
  useMoneyAccountBalance: () => mockUseMoneyAccountBalance(),
}));
const mockUseMoneyDepositApy = jest.fn();
jest.mock('../../hooks/money/useMoneyDepositApy', () => ({
  useMoneyDepositApy: () => mockUseMoneyDepositApy(),
}));
const mockUseMoneyVaultApy = jest.fn();
jest.mock('../../hooks/money/useMoneyVaultApy', () => ({
  useMoneyVaultApy: (options: unknown) => mockUseMoneyVaultApy(options),
}));
const mockUseMoneyVaultMigration = jest.fn();
jest.mock('../../hooks/money/useMoneyVaultMigration', () => ({
  useMoneyVaultMigration: () => mockUseMoneyVaultMigration(),
}));
jest.mock('../../hooks/money/useMoneyAccountInterest', () => ({
  useMoneyAccountInterest: (options: unknown) =>
    mockUseMoneyAccountInterest(options),
}));
jest.mock('../../hooks/money/use-money-deposit-tokens', () => ({
  useMoneyDepositTokens: () => mockUseMoneyDepositTokens(),
}));
jest.mock('../../hooks/money/use-money-activity-items', () => ({
  useMoneyActivityItems: () => mockUseMoneyActivityItems(),
}));
jest.mock('../../hooks/money/useMoneyAccountDeposit', () => ({
  useMoneyAccountDeposit: () => mockUseMoneyAccountDeposit(),
}));
jest.mock('../../hooks/money/useMoneyAccountWithdrawal', () => ({
  useMoneyAccountWithdrawal: () => mockUseMoneyAccountWithdrawal(),
}));
jest.mock('../../hooks/money/use-upgrade-money-account', () => ({
  useUpgradeMoneyAccount: () => mockUseUpgradeMoneyAccount(),
}));
jest.mock('../../hooks/money/use-open-money-ftue-on-first-visit', () => ({
  useOpenMoneyFtueOnFirstVisit: (options: unknown) =>
    mockUseOpenMoneyFtueOnFirstVisit(options),
}));

jest.mock('../../hooks/money/use-money-activity-item-click', () => ({
  useMoneyActivityItemClick: (options: unknown) =>
    mockUseMoneyActivityItemClick(options),
}));
const mockMoneyAnalytics = createMoneyAnalyticsMock();
jest.mock('../../hooks/money/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));
const mockUseMoneyAnalytics = jest.mocked(useMoneyAnalytics);
jest.mock('./components/money-transfer-sheet', () => ({
  MoneyTransferSheet: ({
    isOpen,
    onClose,
  }: {
    isOpen: boolean;
    onClose: () => void;
  }) =>
    isOpen ? (
      <div data-testid="money-transfer-sheet">
        <button type="button" onClick={onClose}>
          Close transfer sheet
        </button>
      </div>
    ) : null,
}));

jest.mock('../../helpers/money/report-money-error', () => ({
  reportMoneyError: jest.fn(),
}));

describe('MoneyHomePage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMoneyAnalytics.mockReturnValue(mockMoneyAnalytics);
    mockSelectMoneyEarningSectionEnabled.mockReturnValue(true);
    mockGetPrivacyMode.mockReturnValue(false);
    mockUseMoneyActivityItemClick.mockReturnValue(undefined);
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: {
        isAvailable: true,
        address: '0x0000000000000000000000000000000000000001',
      },
      isLoading: false,
    });
    mockUseMoneyAccountLifecycle.mockReturnValue({
      lifecycle: undefined,
      isLifecycleUnavailable: false,
      isReadOnly: false,
      isLoading: false,
    });
    mockUseMoneyDepositApy.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
    });
    mockUseMoneyVaultMigration.mockReturnValue({
      currentVault: 'base',
      status: 'base',
      isLoading: false,
      isPositionsError: false,
      refetchPositions: jest.fn(),
    });
    mockUseMoneyVaultApy.mockImplementation(() => {
      const balance = mockUseMoneyAccountBalance() ?? {};
      return {
        apyDecimal: balance.apyDecimal,
        apyPercent: balance.apyPercent,
        apyPercentFormatted: balance.apyPercentFormatted,
        isApyLoading: Boolean(balance.isApyLoading),
      };
    });
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      lastKnownTotalFiatFormatted: undefined,
      refetchBalance: jest.fn().mockResolvedValue(undefined),
      tokenTotal: new BigNumber(0),
      totalFiatFormatted: '$0.00',
      totalFiatRaw: '0',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('12.34'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: interestResponse('56.78'),
        isLoading: false,
      },
    });
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [],
      isNoFeeToken: () => false,
    });
    mockUseMoneyActivityItems.mockReturnValue({ items: [] });
    mockInitiateDeposit.mockResolvedValue(undefined);
    mockUseMoneyAccountDeposit.mockReturnValue({
      initiateDeposit: mockInitiateDeposit,
      isLoading: false,
    });
    mockInitiateWithdrawal.mockResolvedValue(undefined);
    mockUseMoneyAccountWithdrawal.mockReturnValue({
      initiateWithdrawal: mockInitiateWithdrawal,
      isLoading: false,
    });
  });

  it('renders the full empty-state composition with a live zero balance', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-home-page')).toBeInTheDocument();
    expect(screen.getByTestId('money-balance')).toHaveTextContent('$0.00');
    expect(screen.getByText('Earn up to 4.2% APY')).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyHowItWorks.message),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-how-it-works-description'),
    ).toHaveTextContent(
      messages.moneyHowItWorksDescriptionWithApy.message.replace(
        '$1',
        '4.2% APY',
      ),
    );
    expect(
      within(screen.getByTestId('money-how-it-works-description')).getByText(
        '4.2% APY',
      ),
    ).toHaveClass('text-success-default');
    expect(screen.getByTestId('money-potential-earnings')).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyEarnOnCrypto.message),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyBenefits.message),
    ).toBeInTheDocument();
    expect(screen.getByTestId('money-benefit-auto-earn')).toHaveTextContent(
      'Auto-earn up to ~4.2% APY',
    );
    expect(
      within(screen.getByTestId('money-benefit-auto-earn')).getByText(
        '~4.2% APY',
      ),
    ).toHaveClass('text-success-default');
    expect(
      screen.getByText(messages.moneyBenefitStablecoin.message),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyBenefitLiquidity.message),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.moneyLearnMore.message }),
    ).toBeInTheDocument();
    expect(
      screen
        .getByTestId('money-benefit-auto-earn')
        .closest('li')
        ?.querySelector('svg'),
    ).toHaveClass('shrink-0');
    expect(screen.queryByTestId('money-activity-list')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId(/money-activity-row-/u),
    ).not.toBeInTheDocument();
  });

  it('upgrades the Money account while mounted', () => {
    renderWithLocalization(<MoneyHomePage />);

    expect(mockUseUpgradeMoneyAccount).toHaveBeenCalled();
  });

  it('passes availability to the FTUE auto-open hook', () => {
    renderWithLocalization(<MoneyHomePage />);

    expect(mockUseOpenMoneyFtueOnFirstVisit).toHaveBeenCalledWith({
      isAvailable: true,
      isLoading: false,
    });
  });

  it('does not auto-open the FTUE for a read-only account', () => {
    mockUseMoneyAccountLifecycle.mockReturnValue({
      lifecycle: { type: 'mfa' },
      isLifecycleUnavailable: false,
      isReadOnly: true,
      isLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(mockUseOpenMoneyFtueOnFirstVisit).toHaveBeenCalledWith({
      isAvailable: false,
      isLoading: false,
    });
  });

  it('waits for the lifecycle read before auto-opening the FTUE', () => {
    mockUseMoneyAccountLifecycle.mockReturnValue({
      lifecycle: undefined,
      isLifecycleUnavailable: false,
      isReadOnly: false,
      isLoading: true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(mockUseOpenMoneyFtueOnFirstVisit).toHaveBeenCalledWith({
      isAvailable: true,
      isLoading: true,
    });
  });

  it('keeps groundwork actions other than the transfer entry points inert', () => {
    renderWithLocalization(<MoneyHomePage />);

    const activeLabels = [
      messages.moneyAdd.message,
      messages.addFunds.message,
      messages.moneySend.message,
      messages.moneyLearnMore.message,
      messages.moneyMoreOptions.message,
    ];
    screen.getAllByRole('button').forEach((button) => {
      if (
        activeLabels.includes(
          button.textContent || (button.getAttribute('aria-label') ?? ''),
        )
      ) {
        expect(button).toBeEnabled();
      } else {
        expect(button).toBeDisabled();
      }
    });
    expect(
      screen.getByRole('link', { name: messages.moneyHowItWorks.message }),
    ).toHaveAttribute('href', MONEY_HOW_IT_WORKS_ROUTE);
  });

  it('links to How it works from the empty-state section header', () => {
    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-how-it-works-header')).toHaveAttribute(
      'href',
      MONEY_HOW_IT_WORKS_ROUTE,
    );
  });

  it('tracks the empty-state How it works section header click', () => {
    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-how-it-works-header'));

    expect(mockMoneyAnalytics.trackSurfaceClicked).toHaveBeenCalledWith({
      componentName: MoneyComponentName.HowItWorksSectionHeader,
      redirectTarget: MoneyScreenName.MoneyHowItWorks,
    });
  });

  it('opens the Money landing page from Learn more', () => {
    global.platform.openTab = jest.fn();

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-learn-more'));

    expect(mockMoneyAnalytics.trackButtonClicked).toHaveBeenCalledWith({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.LearnMore,
      componentName: MoneyComponentName.WhatYouGetSection,
      labelKey: 'moneyLearnMore',
      redirectTarget: MONEY_URLS.MONEY_LANDING,
    });

    expect(global.platform.openTab).toHaveBeenCalledWith({
      url: 'https://metamask.com/money?utm_source=extension',
    });
  });

  it('initiates a withdrawal from Send without opening the transfer sheet', () => {
    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-send-button'));

    expect(mockMoneyAnalytics.trackButtonClicked).toHaveBeenCalledWith({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.TransferMoney,
      componentName: MoneyComponentName.ActionButtonRow,
      labelKey: 'moneySend',
      redirectTarget: MoneyScreenName.MoneyTransfer,
      buttonPosition: 2,
      buttonRowButtonCount: 2,
    });

    expect(mockInitiateWithdrawal).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId('money-transfer-sheet'),
    ).not.toBeInTheDocument();
  });

  it('disables Send while a withdrawal is being set up', () => {
    mockUseMoneyAccountWithdrawal.mockReturnValue({
      initiateWithdrawal: mockInitiateWithdrawal,
      isLoading: true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-send-button')).toBeDisabled();
  });

  it('initiates a deposit from the Add action card', () => {
    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(
      screen.getByRole('button', { name: messages.moneyAdd.message }),
    );

    expect(mockInitiateDeposit).toHaveBeenCalledTimes(1);
    expect(mockInitiateDeposit).toHaveBeenCalledWith({
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.MoneyHome,
        componentName: MoneyComponentName.ActionButtonRow,
      },
    });
    expect(mockMoneyAnalytics.trackButtonClicked).toHaveBeenCalledWith({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.AddMoney,
      componentName: MoneyComponentName.ActionButtonRow,
      labelKey: 'moneyAdd',
      redirectTarget: MoneyScreenName.MoneyDeposit,
      buttonPosition: 1,
      buttonRowButtonCount: 2,
    });
  });

  it('initiates a deposit from the unfunded Add funds CTA', () => {
    const onboardingCardAnalytics = createMoneyAnalyticsMock();
    mockUseMoneyAnalytics.mockImplementation((location) =>
      location?.componentName === MoneyComponentName.OnboardingCard
        ? onboardingCardAnalytics
        : mockMoneyAnalytics,
    );

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(
      screen.getByRole('button', { name: messages.addFunds.message }),
    );

    expect(mockInitiateDeposit).toHaveBeenCalledTimes(1);
    expect(mockInitiateDeposit).toHaveBeenCalledWith({
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.MoneyHome,
        componentName: MoneyComponentName.OnboardingCard,
      },
    });
    expect(mockUseMoneyAnalytics).toHaveBeenCalledWith({
      screenName: MoneyScreenName.MoneyHome,
      componentName: MoneyComponentName.OnboardingCard,
    });
    expect(onboardingCardAnalytics.trackOnboardingEvent).toHaveBeenCalledWith({
      step: 1,
      stepTitleKey: 'moneyOnboardingFundTitle',
      totalSteps: 2,
      stepAction: MoneyOnboardingStepAction.DepositInitiated,
      redirectTarget: MoneyScreenName.MoneyDeposit,
    });
    expect(mockMoneyAnalytics.trackButtonClicked).not.toHaveBeenCalled();
  });

  it('tracks the screen as viewed once after the balance has loaded', () => {
    const loaded = mockUseMoneyAccountBalance();
    mockUseMoneyAccountBalance.mockReturnValue({
      ...loaded,
      isBalanceLoading: true,
      totalFiatFormatted: undefined,
    });

    const { rerender } = renderWithLocalization(<MoneyHomePage />);
    expect(mockMoneyAnalytics.trackScreenViewed).not.toHaveBeenCalled();

    mockUseMoneyAccountBalance.mockReturnValue(loaded);
    rerender(<MoneyHomePage />);
    rerender(<MoneyHomePage />);

    expect(mockUseMoneyAnalytics).toHaveBeenCalledWith({
      screenName: MoneyScreenName.MoneyHome,
    });
    expect(mockMoneyAnalytics.trackScreenViewed).toHaveBeenCalledTimes(1);
  });

  it('passes the home screen to the activity item click hook', () => {
    renderWithLocalization(<MoneyHomePage />);

    expect(mockUseMoneyActivityItemClick).toHaveBeenCalledWith({
      screenName: MoneyScreenName.MoneyHome,
    });
  });

  it('initiates a deposit prefilled with the row token from Earn on your crypto', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-potential-earnings-token-add'));

    expect(mockInitiateDeposit).toHaveBeenCalledTimes(1);
    expect(mockInitiateDeposit).toHaveBeenCalledWith({
      preferredPaymentToken: {
        address: DEPOSIT_TOKEN.address,
        chainId: DEPOSIT_TOKEN.chainId,
      },
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.MoneyHome,
        componentName: MoneyComponentName.PotentialEarningsSectionTokenRow,
      },
    });
  });

  it('tracks the Earn on your crypto Add button with token row properties', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-potential-earnings-token-add'));

    expect(mockMoneyAnalytics.trackTokenButtonClicked).toHaveBeenCalledWith({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.AddMoney,
      componentName: MoneyComponentName.PotentialEarningsSectionTokenRow,
      labelKey: 'moneyAdd',
      redirectTarget: MoneyScreenName.MoneyDeposit,
      tokenSymbol: 'USDC',
      tokenChainId: '0x1',
      tokenPositionInList: 1,
      tokensInList: 1,
      tokenHasBalance: true,
    });
  });

  it('navigates to the Earn on your crypto page from View all', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: Array.from({ length: 6 }, (_, index) => ({
        ...DEPOSIT_TOKEN,
        address: `0x${(index + 1).toString().padStart(40, '0')}`,
        symbol: `TOK${index + 1}`,
        title: `Token ${index + 1}`,
      })),
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-potential-earnings-view-all'));

    expect(mockNavigate).toHaveBeenCalledWith(MONEY_EARN_ROUTE);
    expect(mockMoneyAnalytics.trackSurfaceClicked).toHaveBeenCalledWith({
      componentName: MoneyComponentName.PotentialEarningsSectionHeader,
      redirectTarget: MoneyScreenName.MoneyPotentialEarnings,
    });
  });

  it('tracks the Earn on your crypto projected amount tooltip', async () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    await act(async () => {
      fireEvent.mouseEnter(
        screen.getByTestId('money-potential-earnings-projection-trigger'),
      );
    });

    expect(mockMoneyAnalytics.trackTooltipClicked).toHaveBeenCalledWith({
      tooltipName: MoneyTooltipName.EarnOnYourCrypto,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.PotentialEarningsProjectedAmount,
    });
  });

  it('disables the deposit entry points while a deposit is initiating', () => {
    mockUseMoneyAccountDeposit.mockReturnValue({
      initiateDeposit: mockInitiateDeposit,
      isLoading: true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByRole('button', { name: messages.moneyAdd.message }),
    ).toBeDisabled();
  });

  it('hides the balance and earnings when privacy mode is on', () => {
    mockGetPrivacyMode.mockReturnValue(true);
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('3475.45'),
      totalFiatFormatted: '$3,475.45',
      totalFiatRaw: '3475.45',
      isApyLoading: false,
    });
    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-balance')).not.toHaveTextContent(
      '$3,475.45',
    );
    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).not.toHaveTextContent('+$12.34');
    expect(
      screen.getByTestId('money-earnings-lifetime-value'),
    ).not.toHaveTextContent('+$56.78');
  });

  it('renders the filled-state composition for a funded Money account', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('3475.45'),
      totalFiatFormatted: '$3,475.45',
      totalFiatRaw: '3475.45',
      isApyLoading: false,
    });
    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-balance')).toHaveTextContent('$3,475.45');
    expect(screen.getByTestId('money-earnings')).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyEarnings.message),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('+$12.34');
    expect(
      screen.getByTestId('money-earnings-lifetime-value'),
    ).toHaveTextContent('+$56.78');
    expect(screen.queryByTestId('money-activity-list')).not.toBeInTheDocument();
    expect(
      screen.getByTestId('money-condensed-info-cards'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyHowYourMoneyGrows.message),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyMeetMusd.message),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyExploreBenefits.message),
    ).toBeInTheDocument();
    ['growth', 'musd', 'benefits'].forEach((card) => {
      expect(
        screen.getByTestId(`money-condensed-info-card-${card}-image`),
      ).toHaveClass('rounded-xl');
    });
    expect(screen.queryByText('Earn up to 4.2% APY')).not.toBeInTheDocument();
    expect(
      screen.queryByText(messages.moneyHowItWorks.message),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(messages.moneyBenefits.message),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('money-send-button')).toBeEnabled();
    expect(screen.getByTestId('money-add-button')).toBeEnabled();
    expect(
      screen.getByRole('link', { name: messages.moneyMeetMusd.message }),
    ).toHaveAttribute(
      'href',
      'https://metamask.com/price/metamask-usd?utm_source=extension',
    );
    expect(
      screen.getByRole('link', {
        name: messages.moneyExploreBenefits.message,
      }),
    ).toHaveAttribute(
      'href',
      'https://metamask.com/money?utm_source=extension',
    );
    expect(
      screen.getByRole('link', {
        name: messages.moneyHowYourMoneyGrows.message,
      }),
    ).toHaveAttribute('href', MONEY_HOW_IT_WORKS_ROUTE);
    screen.getAllByRole('button').forEach((button) => {
      if (
        [
          messages.moneyAdd.message,
          messages.moneySend.message,
          messages.moneyMoreOptions.message,
        ].includes(
          button.textContent || (button.getAttribute('aria-label') ?? ''),
        )
      ) {
        expect(button).toBeEnabled();
      } else {
        expect(button).toBeDisabled();
      }
    });
  });

  it('links How your money grows to How it works', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('100'),
      totalFiatFormatted: '$100.00',
      totalFiatRaw: '100',
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-condensed-info-card-growth'),
    ).toHaveAttribute('href', MONEY_HOW_IT_WORKS_ROUTE);
  });

  it.each<[string, MoneyComponentName, MoneyRedirectTarget]>([
    [
      'growth',
      MoneyComponentName.CondensedInfoCardsHowItWorks,
      MoneyScreenName.MoneyHowItWorks,
    ],
    ['musd', MoneyComponentName.CondensedInfoCardsMusd, MONEY_URLS.MUSD_PRICE],
    [
      'benefits',
      MoneyComponentName.CondensedInfoCardsWhatYouGet,
      MONEY_URLS.MONEY_LANDING,
    ],
  ])(
    'tracks the %s condensed info card click',
    (key, componentName, redirectTarget) => {
      mockUseMoneyAccountBalance.mockReturnValue({
        apyDecimal: 0.042,
        apyPercent: 4.2,
        apyPercentFormatted: '4.2%',
        isBalanceFetchError: false,
        isBalanceLoading: false,
        tokenTotal: new BigNumber('100'),
        totalFiatFormatted: '$100.00',
        totalFiatRaw: '100',
        isApyLoading: false,
      });
      global.platform.openTab = jest.fn();

      renderWithLocalization(<MoneyHomePage />);

      fireEvent.click(screen.getByTestId(`money-condensed-info-card-${key}`));

      expect(mockMoneyAnalytics.trackSurfaceClicked).toHaveBeenCalledWith({
        componentName,
        redirectTarget,
      });
    },
  );

  it.each<[keyof typeof messages, MoneyTooltipName]>([
    ['monthly', MoneyTooltipName.MonthlyEarnings],
    ['moneyLifetime', MoneyTooltipName.LifetimeEarnings],
  ])('tracks the %s earnings tooltip', async (labelKey, tooltipName) => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('100'),
      totalFiatFormatted: '$100.00',
      totalFiatRaw: '100',
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    await act(async () => {
      fireEvent.mouseEnter(screen.getByText(messages[labelKey].message));
    });

    expect(mockMoneyAnalytics.trackTooltipClicked).toHaveBeenCalledWith({
      tooltipName,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.EarningsSection,
    });
  });

  it('opens the mUSD price page from Meet mUSD', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('100'),
      totalFiatFormatted: '$100.00',
      totalFiatRaw: '100',
      isApyLoading: false,
    });
    global.platform.openTab = jest.fn();

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-condensed-info-card-musd'));

    expect(global.platform.openTab).toHaveBeenCalledWith({
      url: 'https://metamask.com/price/metamask-usd?utm_source=extension',
    });
  });

  it('opens the Money landing page from Explore your benefits', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('100'),
      totalFiatFormatted: '$100.00',
      totalFiatRaw: '100',
      isApyLoading: false,
    });
    global.platform.openTab = jest.fn();

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId('money-condensed-info-card-benefits'));

    expect(global.platform.openTab).toHaveBeenCalledWith({
      url: 'https://metamask.com/money?utm_source=extension',
    });
  });

  it('renders mock activity rows instead of the empty copy', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('3475.45'),
      totalFiatFormatted: '$3,475.45',
      totalFiatRaw: '3475.45',
      isApyLoading: false,
    });
    mockUseMoneyActivityItems.mockReturnValue({
      items: MOCK_MONEY_TRANSACTIONS.map(onchainItem),
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-activity-list')).toBeInTheDocument();
    expect(screen.getAllByTestId(/money-activity-row-money-tx-/u)).toHaveLength(
      5,
    );
    expect(screen.getByTestId('money-activity-view-all')).toBeEnabled();
    fireEvent.click(screen.getByTestId('money-activity-view-all'));
    expect(mockNavigate).toHaveBeenCalledWith(MONEY_ACTIVITY_ROUTE);
    expect(mockMoneyAnalytics.trackSurfaceClicked).toHaveBeenCalledWith({
      componentName: MoneyComponentName.ActivitySectionHeader,
      redirectTarget: MoneyScreenName.MoneyActivity,
    });
    expect(
      screen.getByText(messages.moneyActivityDeposited.message),
    ).toBeInTheDocument();
  });

  it('invokes the item click handler when details navigation is enabled', () => {
    const onItemClick = jest.fn();
    const items = MOCK_MONEY_TRANSACTIONS.map(onchainItem);
    mockUseMoneyActivityItemClick.mockReturnValue(onItemClick);
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('3475.45'),
      totalFiatFormatted: '$3,475.45',
      totalFiatRaw: '3475.45',
      isApyLoading: false,
    });
    mockUseMoneyActivityItems.mockReturnValue({ items });

    renderWithLocalization(<MoneyHomePage />);

    fireEvent.click(screen.getByTestId(`money-activity-row-${items[0].id}`));
    expect(onItemClick).toHaveBeenCalledWith(items[0]);
  });

  it('hides lifetime earnings when the lifetime interest query errors', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('1.23'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: undefined,
        isError: true,
        isLoading: false,
      },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('+$1.23');
    expect(
      screen.queryByTestId('money-earnings-lifetime'),
    ).not.toBeInTheDocument();
  });

  it('hides lifetime earnings when a refetch fails with cached data', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('1.23'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: interestResponse('56.78'),
        isError: true,
        isLoading: false,
      },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('+$1.23');
    expect(
      screen.queryByTestId('money-earnings-lifetime'),
    ).not.toBeInTheDocument();
  });

  it('shows earnings skeletons during the initial interest load', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: { data: undefined, isLoading: true },
      sinceInceptionQuery: { data: undefined, isLoading: true },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-skeleton'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-earnings-lifetime-skeleton'),
    ).toBeInTheDocument();
  });

  it.each<[string | undefined, number | undefined, string]>([
    ['120', undefined, '—'],
    [undefined, 0.04, '—'],
    ['Infinity', 0.04, '—'],
    ['120', 0, '$0.00'],
  ])(
    'shows monthly earnings for balance %s at rate %s as %s',
    (totalFiatRaw, apyDecimal, expected) => {
      mockUseMoneyAccountBalance.mockReturnValue({
        tokenTotal:
          totalFiatRaw === undefined ? undefined : new BigNumber(totalFiatRaw),
        totalFiatFormatted: totalFiatRaw === undefined ? undefined : '$120.00',
        lastKnownTotalFiatFormatted: '$120.00',
      });
      mockUseMoneyVaultApy.mockReturnValue({
        apyDecimal,
        isApyLoading: false,
      });
      mockUseMoneyAccountInterest.mockReturnValue({
        last30DaysQuery: { data: undefined, isLoading: false },
        sinceInceptionQuery: { data: undefined, isLoading: false },
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(
        screen.getByTestId('money-earnings-monthly-value'),
      ).toHaveTextContent(expected);
    },
  );

  it('uses the monthly fallback and hides lifetime earnings when lifetime data is invalid', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.06917567309149253,
      apyPercent: 6.9,
      apyPercentFormatted: '6.9%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('120'),
      totalFiatFormatted: '$120.00',
      totalFiatRaw: '120',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('invalid'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: interestResponse('Infinity'),
        isLoading: false,
      },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('+$0.69');
    expect(
      screen.queryByTestId('money-earnings-lifetime'),
    ).not.toBeInTheDocument();
  });

  it('hides lifetime earnings when the lifetime amount is missing after loading', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.06917567309149253,
      apyPercent: 6.9,
      apyPercentFormatted: '6.9%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('120'),
      totalFiatFormatted: '$120.00',
      totalFiatRaw: '120',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('1'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: undefined,
        isLoading: false,
      },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('+$1.00');
    expect(
      screen.queryByTestId('money-earnings-lifetime'),
    ).not.toBeInTheDocument();
  });

  it('formats zero interest without a positive prefix', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('1.23'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: interestResponse('0'),
        isLoading: false,
      },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('+$1.23');
    expect(
      screen.getByTestId('money-earnings-lifetime-value'),
    ).toHaveTextContent('$0.00');
  });

  it('restores lifetime earnings after an error recovers', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('1.23'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: undefined,
        isError: true,
        isLoading: false,
      },
    });

    const { rerender } = renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.queryByTestId('money-earnings-lifetime'),
    ).not.toBeInTheDocument();

    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('1.23'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: interestResponse('56.78'),
        isError: false,
        isLoading: false,
      },
    });
    rerender(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-lifetime-value'),
    ).toHaveTextContent('+$56.78');
  });

  it('formats negative interest with a minus sign', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyAccountInterest.mockReturnValue({
      last30DaysQuery: {
        data: interestResponse('-12.34'),
        isLoading: false,
      },
      sinceInceptionQuery: {
        data: interestResponse('-0.001'),
        isLoading: false,
      },
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByTestId('money-earnings-monthly-value'),
    ).toHaveTextContent('-$12.34');
    expect(
      screen.getByTestId('money-earnings-lifetime-value'),
    ).toHaveTextContent('$0.00');
  });

  it('hides earnings and disables interest requests when the flag is off', () => {
    mockSelectMoneyEarningSectionEnabled.mockReturnValue(false);
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.042,
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('10'),
      totalFiatFormatted: '$10.00',
      totalFiatRaw: '10',
      isApyLoading: false,
    });
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.queryByTestId('money-earnings')).not.toBeInTheDocument();
    expect(mockUseMoneyAccountInterest).toHaveBeenCalledWith({
      enabled: false,
    });
    expect(screen.queryByTestId('money-activity-list')).not.toBeInTheDocument();
    expect(screen.getByTestId('money-potential-earnings')).toBeInTheDocument();
  });

  it('keeps a balance below the funded threshold in the empty state', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('0.009'),
      totalFiatFormatted: '$0.01',
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      screen.getByText(messages.moneyHowItWorks.message),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('money-earnings')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('money-condensed-info-cards'),
    ).not.toBeInTheDocument();
  });

  it('renders a loading composition while availability is resolving', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-home-loading')).toBeInTheDocument();
  });

  it('keeps state-specific content hidden while the balance is loading', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: false,
      isBalanceLoading: true,
      tokenTotal: undefined,
      totalFiatFormatted: undefined,
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-home-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('money-home-page')).not.toBeInTheDocument();
    expect(
      screen.queryByText(messages.moneyHowItWorks.message),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('money-earnings')).not.toBeInTheDocument();
  });

  it('redirects unavailable users to Home', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute('data-to', '/');
  });

  it('does not fabricate a balance when the balance service fails', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: true,
      isBalanceLoading: false,
      lastKnownTotalFiatFormatted: undefined,
      refetchBalance: jest.fn().mockResolvedValue(undefined),
      tokenTotal: undefined,
      totalFiatFormatted: undefined,
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-balance')).toHaveTextContent(
      messages.moneyBalanceUnavailable.message,
    );
    expect(
      screen.getByTestId('money-balance-unavailable-banner'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        messages.moneyBalanceUnavailableBannerDescription.message,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('money-home-last-known'),
    ).not.toBeInTheDocument();
  });

  it('shows the last-known balance and a retry banner when the live fetch fails', () => {
    const refetchBalance = jest.fn().mockResolvedValue(undefined);
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: true,
      isBalanceLoading: false,
      lastKnownTotalFiatFormatted: '$1,234.56',
      refetchBalance,
      tokenTotal: undefined,
      totalFiatFormatted: undefined,
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-balance')).toHaveTextContent('$1,234.56');
    expect(screen.getByTestId('money-home-last-known')).toHaveTextContent(
      messages.moneyBalanceLastKnown.message,
    );
    expect(
      screen.queryByText(messages.moneyHowItWorks.message),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(messages.moneyFundDescription.message),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: messages.moneyBalanceRetry.message }),
    );
    expect(refetchBalance).toHaveBeenCalledTimes(1);
  });

  it('reports a failed balance retry without leaving an unhandled rejection', async () => {
    const refetchBalance = jest
      .fn()
      .mockRejectedValue(new Error('retry failed'));
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercent: 4.2,
      apyPercentFormatted: '4.2%',
      isBalanceFetchError: true,
      isBalanceLoading: false,
      lastKnownTotalFiatFormatted: undefined,
      refetchBalance,
      tokenTotal: undefined,
      totalFiatFormatted: undefined,
      isApyLoading: false,
    });

    renderWithLocalization(<MoneyHomePage />);
    fireEvent.click(
      screen.getByRole('button', { name: messages.moneyBalanceRetry.message }),
    );

    expect(refetchBalance).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });

  it('shows a configured APY override while the service query is loading', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyPercent: 5,
      apyPercentFormatted: '5%',
      apyDecimal: 0.05,
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber(0),
      totalFiatFormatted: '$0.00',
      isApyLoading: true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(
      within(screen.getByTestId('money-how-it-works-description')).getByText(
        '5% APY',
      ),
    ).toBeInTheDocument();
  });

  it('shows the APY tooltip when the APY is hovered', async () => {
    renderWithLocalization(<MoneyHomePage />);

    const trigger = screen.getByTestId('money-home-apy-trigger');
    expect(trigger).toHaveTextContent('4.2% APY');
    expect(trigger).toHaveClass('text-success-default');

    await act(async () => {
      fireEvent.mouseEnter(trigger);
    });

    expect(
      screen.getByText(
        messages.moneyHomeApyTooltipEarning.message.replace('$1', '4.2%'),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyHomeApyTooltip.message),
    ).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyHomeApyTooltipPoweredBy.message),
    ).toBeInTheDocument();
    expect(mockMoneyAnalytics.trackTooltipClicked).toHaveBeenCalledWith({
      tooltipName: MoneyTooltipName.Apy,
      tooltipType: MoneyTooltipType.Info,
      componentName: MoneyComponentName.BalanceSummaryApy,
    });
  });

  it('hides the earn-on-your-crypto section when no assets are eligible', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [],
      isNoFeeToken: () => false,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.queryByTestId('money-potential-earnings')).toBeNull();
    expect(
      screen.queryByText(messages.moneyEarnOnCrypto.message),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyBenefits.message),
    ).toBeInTheDocument();
  });

  it('previews eligible wallet assets using their existing balances', () => {
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-potential-earnings')).toBeInTheDocument();
    expect(screen.getByText('USD Coin')).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyEarnOnCryptoNoFee.message),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-potential-earnings-projection-trigger'),
    ).toHaveTextContent('+$0.50');
  });

  it('previews deposits at the destination rate rather than the funded account rate', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      apyDecimal: 0.09,
      apyPercent: 9,
      apyPercentFormatted: '9%',
      isBalanceFetchError: false,
      isBalanceLoading: false,
      tokenTotal: new BigNumber('3475.45'),
      totalFiatFormatted: '$3,475.45',
      totalFiatRaw: '3475.45',
      isApyLoading: false,
    });
    mockUseMoneyDepositTokens.mockReturnValue({
      tokens: [DEPOSIT_TOKEN],
      isNoFeeToken: () => true,
    });

    renderWithLocalization(<MoneyHomePage />);

    expect(screen.getByTestId('money-potential-earnings')).toBeInTheDocument();
    expect(screen.getByText('USD Coin')).toBeInTheDocument();
    expect(
      screen.getByText(messages.moneyEarnOnCryptoNoFee.message),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-potential-earnings-projection-trigger'),
    ).toHaveTextContent('+$0.50');
    expect(screen.getByTestId('money-home-apy-trigger')).toHaveTextContent(
      '9% APY',
    );
  });

  describe('fullscreen design', () => {
    it('keeps the centred, stacked layout, with wide-layout overrides', () => {
      renderWithLocalization(<MoneyHomePage />);

      expect(screen.getByTestId('money-balance').parentElement).toHaveClass(
        'max-w-[784px]',
        'sm:items-center',
        'wide-layout:max-w-none',
        'wide-layout:items-start',
      );
      expect(screen.getByTestId('money-add-button')).toHaveClass(
        'h-[76px]',
        'flex-col',
      );
      expect(screen.getByTestId('money-send-button')).toHaveClass(
        'h-[76px]',
        'flex-col',
      );
      expect(screen.getByTestId('money-fund-card')).toHaveClass(
        'flex-col',
        'max-w-[389px]',
        'wide-layout:flex-row',
        'wide-layout:max-w-none',
      );
    });

    it('uses the button defaults in the wide layout', () => {
      renderWithLocalization(
        <AppLayoutProvider isWideLayout>
          <MoneyHomePage />
        </AppLayoutProvider>,
      );

      expect(screen.getByTestId('money-add-button')).not.toHaveClass(
        'h-[76px]',
      );
      expect(screen.getByTestId('money-send-button')).not.toHaveClass(
        'h-[76px]',
      );
    });
  });

  describe('read-only Money Account', () => {
    it.each(['mfa', 'migrating'] as const)(
      'disables the money actions and shows the banner for %s',
      (type) => {
        mockUseMoneyAccountLifecycle.mockReturnValue({
          lifecycle: { type },
          isReadOnly: true,
          isLoading: false,
        });

        renderWithLocalization(<MoneyHomePage />);

        expect(
          screen.getByTestId('money-mfa-read-only-banner'),
        ).toBeInTheDocument();
        expect(screen.getByTestId('money-add-button')).toBeDisabled();
        expect(screen.getByTestId('money-send-button')).toBeDisabled();
        expect(
          screen.getByRole('button', { name: messages.addFunds.message }),
        ).toBeDisabled();
      },
    );

    it.each(['sfa', 'notInIdentity'] as const)(
      'hides the banner and keeps the actions enabled for %s',
      (type) => {
        mockUseMoneyAccountLifecycle.mockReturnValue({
          lifecycle: { type },
          isReadOnly: false,
          isLoading: false,
        });

        renderWithLocalization(<MoneyHomePage />);

        expect(
          screen.queryByTestId('money-mfa-read-only-banner'),
        ).not.toBeInTheDocument();
        expect(screen.getByTestId('money-add-button')).toBeEnabled();
        expect(screen.getByTestId('money-send-button')).toBeEnabled();
      },
    );

    it('keeps the page loading until the lifecycle read settles', () => {
      mockUseMoneyAccountLifecycle.mockReturnValue({
        lifecycle: undefined,
        isReadOnly: false,
        isLoading: true,
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(screen.getByTestId('money-home-loading')).toBeInTheDocument();
    });

    it('shows the unavailable banner and disables the actions when the lifecycle is unavailable', () => {
      mockUseMoneyAccountLifecycle.mockReturnValue({
        lifecycle: undefined,
        isLifecycleUnavailable: true,
        isReadOnly: false,
        isLoading: false,
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(
        screen.getByTestId('money-lifecycle-unavailable-banner'),
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('money-mfa-read-only-banner'),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('money-add-button')).toBeDisabled();
      expect(screen.getByTestId('money-send-button')).toBeDisabled();
      expect(
        screen.getByRole('button', { name: messages.addFunds.message }),
      ).toBeDisabled();
    });

    it('shows the balance-error banner alongside the read-only banner', () => {
      mockUseMoneyAccountLifecycle.mockReturnValue({
        lifecycle: { type: 'mfa' },
        isReadOnly: true,
        isLoading: false,
      });
      mockUseMoneyAccountBalance.mockReturnValue({
        isBalanceFetchError: true,
        isBalanceLoading: false,
        refetchBalance: jest.fn().mockResolvedValue(undefined),
        tokenTotal: undefined,
        totalFiatFormatted: undefined,
        vaultApyQuery: { isLoading: false },
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(
        screen.getByTestId('money-mfa-read-only-banner'),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('money-balance-unavailable-banner'),
      ).toBeInTheDocument();
    });
  });

  describe('vault status display', () => {
    it('renders the Member badge when vault status is Premium', () => {
      mockUseMoneyVaultMigration.mockReturnValue({
        currentVault: 'premium',
        status: 'premium',
        isLoading: false,
        isPositionsError: false,
        refetchPositions: jest.fn(),
      });
      mockUseMoneyVaultApy.mockReturnValue({
        apyDecimal: 0.09,
        apyPercent: 9,
        apyPercentFormatted: '9%',
        isApyLoading: false,
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(screen.getByTestId('money-home-premium-tag')).toHaveTextContent(
        'Member',
      );
      expect(
        screen.queryByTestId('money-home-vault-transition-pill'),
      ).not.toBeInTheDocument();
      expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
        enabled: true,
        vault: 'premium',
      });
    });

    it('renders the Upgrading pill when vault status is Upgrading', () => {
      mockUseMoneyVaultMigration.mockReturnValue({
        currentVault: 'base',
        status: 'upgrading',
        isLoading: false,
        isPositionsError: false,
        refetchPositions: jest.fn(),
      });
      mockUseMoneyVaultApy.mockReturnValue({
        apyDecimal: 0.042,
        apyPercent: 4.2,
        apyPercentFormatted: '4.2%',
        isApyLoading: false,
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(
        screen.getByTestId('money-home-vault-transition-pill'),
      ).toHaveTextContent('Upgrading to Premium APY');
      expect(
        screen.queryByTestId('money-home-premium-tag'),
      ).not.toBeInTheDocument();
    });

    it('renders the Downgrading pill when vault status is Downgrading', () => {
      mockUseMoneyVaultMigration.mockReturnValue({
        currentVault: 'premium',
        status: 'downgrading',
        isLoading: false,
        isPositionsError: false,
        refetchPositions: jest.fn(),
      });
      mockUseMoneyVaultApy.mockReturnValue({
        apyDecimal: 0.09,
        apyPercent: 9,
        apyPercentFormatted: '9%',
        isApyLoading: false,
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(
        screen.getByTestId('money-home-vault-transition-pill'),
      ).toHaveTextContent('Moving to standard APY');
    });

    it('hides APY behind a skeleton until vault positions load', () => {
      mockUseMoneyVaultMigration.mockReturnValue({
        currentVault: 'premium',
        status: 'premium',
        isLoading: true,
        isPositionsError: false,
        refetchPositions: jest.fn(),
      });
      mockUseMoneyVaultApy.mockReturnValue({
        apyDecimal: 0.09,
        apyPercent: 9,
        apyPercentFormatted: '9%',
        isApyLoading: false,
      });

      renderWithLocalization(<MoneyHomePage />);

      expect(screen.queryByTestId('money-home-apy-trigger')).toBeNull();
    });
  });
});
