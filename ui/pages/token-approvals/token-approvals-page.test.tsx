import React from 'react';
import { fireEvent, within } from '@testing-library/react';
import configureStore from '../../store/store';
import mockState from '../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import { enLocale as messages, tEn } from '../../../test/lib/i18n-helpers';
import type { UseApprovalDashboardResult } from './hooks/useApprovalDashboard';
import { TOKEN_APPROVALS_PAGE_SIZE } from './constants';
import {
  buildChainResult,
  buildExposure,
  buildRecord,
  buildResponse,
  MOCK_ACCOUNT,
} from './test-utils';
import { TokenApprovalsPage } from './token-approvals-page';

const mockRefresh = jest.fn();
const mockUseApprovalDashboard = jest.fn();
jest.mock('./hooks/useApprovalDashboard', () => ({
  useApprovalDashboard: () => mockUseApprovalDashboard(),
}));

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

const verdict = (value: string) => ({
  verdict: value as never,
  features: [],
  source: null,
  assessedAt: null,
});

function mockDashboard(state: Partial<UseApprovalDashboardResult>) {
  mockUseApprovalDashboard.mockReturnValue({
    address: MOCK_ACCOUNT,
    isLoading: false,
    refresh: mockRefresh,
    ...state,
  });
}

function render({ enabled = true } = {}) {
  const store = configureStore({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      remoteFeatureFlags: { tokenApprovalsDashboard: { enabled } },
    },
  });
  return renderWithProvider(<TokenApprovalsPage />, store);
}

describe('TokenApprovalsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('redirects to Permissions without loading anything when disabled', () => {
    const { queryByTestId } = render({ enabled: false });

    expect(queryByTestId('token-approvals-page')).not.toBeInTheDocument();
    expect(mockUseApprovalDashboard).not.toHaveBeenCalled();
  });

  it('shows a loading state', () => {
    mockDashboard({ isLoading: true });

    const { getByTestId } = render();

    expect(getByTestId('token-approvals-loading')).toHaveAttribute(
      'aria-label',
      messages.tokenApprovalsLoading.message,
    );
  });

  it('shows an error, never an empty inventory, when the first load fails', () => {
    mockDashboard({ error: { code: 'timeout', retryable: true } });

    const { getByTestId, getByText, queryByTestId } = render();

    expect(getByTestId('token-approvals-error')).toBeInTheDocument();
    expect(queryByTestId('token-approvals-empty')).not.toBeInTheDocument();
    fireEvent.click(getByText(messages.tokenApprovalsRetry.message));
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('asks to update, without a retry, on an incompatible schema', () => {
    mockDashboard({ error: { code: 'incompatible_schema', retryable: false } });

    const { getByText, queryByText, queryByTestId } = render();

    expect(
      getByText(messages.tokenApprovalsErrorIncompatible.message),
    ).toBeInTheDocument();
    expect(
      queryByText(messages.tokenApprovalsRetry.message),
    ).not.toBeInTheDocument();
    expect(queryByTestId('token-approvals-refresh')).not.toBeInTheDocument();
  });

  it('keeps the header refresh after a retryable first-load error', () => {
    mockDashboard({ error: { code: 'timeout', retryable: true } });

    const { getByTestId } = render();

    expect(getByTestId('token-approvals-refresh')).toBeInTheDocument();
  });

  it('shows the empty state only when every chain is verified', () => {
    mockDashboard({ response: buildResponse() });

    const { getByTestId } = render();

    expect(getByTestId('token-approvals-empty')).toHaveTextContent(
      messages.tokenApprovalsEmpty.message,
    );
  });

  it('never shows a failed chain as having no approvals', () => {
    mockDashboard({
      response: buildResponse({
        chainResults: [
          buildChainResult(1),
          buildChainResult(10, {
            status: 'failed',
            completeness: 'unverified',
            retryable: true,
          }),
          buildChainResult(8453, { completeness: 'unverified' }),
        ],
      }),
    });

    const { getByTestId } = render();

    const partial = getByTestId('token-approvals-partial');
    expect(partial).toHaveTextContent(
      tEn('tokenApprovalsPartialDescription', ['OP, Base']),
    );
    expect(getByTestId('token-approvals-empty')).toHaveTextContent(
      messages.tokenApprovalsEmptyLoadedNetworks.message,
    );
    fireEvent.click(
      within(partial).getByText(messages.tokenApprovalsRetry.message),
    );
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('lists unsupported chains as not checked', () => {
    mockDashboard({
      response: buildResponse({
        chainResults: [
          buildChainResult(1),
          buildChainResult(56, { status: 'unsupported' }),
        ],
      }),
    });

    const { getByTestId, queryByTestId } = render();

    expect(getByTestId('token-approvals-unsupported')).toHaveTextContent(
      tEn('tokenApprovalsUnsupported', ['BNB Chain']),
    );
    expect(queryByTestId('token-approvals-partial')).not.toBeInTheDocument();
  });

  it('groups approvals by risk and labels unknown risk distinctly from benign', () => {
    mockDashboard({
      response: buildResponse({
        records: [
          buildRecord({ id: 'b', risk: verdict('benign') }),
          buildRecord({ id: 'm', risk: verdict('malicious') }),
          buildRecord({ id: 'u', risk: verdict('unknown') }),
          buildRecord({ id: 'w', risk: verdict('warning') }),
        ],
      }),
    });

    const { getByTestId } = render();

    const tags = (group: string) =>
      within(getByTestId(`token-approvals-group-${group}`))
        .getAllByTestId('token-approvals-risk-tag')
        .map((tag) => tag.textContent);
    expect(tags('malicious')).toStrictEqual([
      messages.tokenApprovalsRiskMalicious.message,
    ]);
    expect(tags('warning')).toStrictEqual([
      messages.tokenApprovalsRiskWarning.message,
    ]);
    expect(tags('open')).toStrictEqual([
      messages.tokenApprovalsRiskBenign.message,
      messages.tokenApprovalsRiskUnknown.message,
    ]);
  });

  it('keeps approvals with null exposure and never shows them as $0', () => {
    mockDashboard({
      response: buildResponse({
        records: [
          buildRecord({ id: 'unpriced', exposure: null }),
          buildRecord({
            id: 'priced',
            exposure: buildExposure('12.5'),
          }),
          buildRecord({
            id: 'zero',
            exposure: buildExposure('0'),
          }),
        ],
      }),
    });

    const { getAllByTestId, getByTestId } = render();

    expect(
      getAllByTestId('token-approvals-exposure').map((el) => el.textContent),
    ).toStrictEqual([
      messages.tokenApprovalsExposureUnavailable.message,
      tEn('tokenApprovalsExposure', ['$12.50']),
      tEn('tokenApprovalsExposure', ['$0.00']),
    ]);
    expect(getByTestId('token-approvals-valuation-partial')).toHaveTextContent(
      tEn('tokenApprovalsValuationPartial', ['1', '3']),
    );
  });

  it('formats allowances, including unlimited and unknown decimals', () => {
    mockDashboard({
      response: buildResponse({
        records: [
          buildRecord({ id: 'amount' }),
          buildRecord({
            id: 'unlimited',
            allowance: { raw: '1', isUnlimited: true },
          }),
          buildRecord({
            id: 'no-decimals',
            token: { ...buildRecord().token, decimals: null },
          }),
        ],
      }),
    });

    const { getByText } = render();

    expect(
      getByText(tEn('tokenApprovalsAllowance', ['1.5 USDC'])),
    ).toBeInTheDocument();
    expect(
      getByText(tEn('tokenApprovalsAllowance', [messages.unlimited.message])),
    ).toBeInTheDocument();
    expect(
      getByText(
        tEn('tokenApprovalsAllowance', [
          messages.tokenApprovalsAllowanceUnavailable.message,
        ]),
      ),
    ).toBeInTheDocument();
  });

  it('shows previous results as stale when a refresh fails', () => {
    mockDashboard({
      response: buildResponse({ records: [buildRecord()] }),
      error: { code: 'network_error', retryable: true },
    });

    const { getByTestId, getAllByTestId } = render();

    expect(getByTestId('token-approvals-stale')).toBeInTheDocument();
    expect(getAllByTestId('token-approvals-list-item')).toHaveLength(1);
  });

  it('pages high-volume accounts', () => {
    const records = Array.from(
      { length: TOKEN_APPROVALS_PAGE_SIZE + 5 },
      (_, index) => buildRecord({ id: `r${index}` }),
    );
    mockDashboard({ response: buildResponse({ records }) });

    const { getAllByTestId, getByText } = render();

    expect(getAllByTestId('token-approvals-list-item')).toHaveLength(
      TOKEN_APPROVALS_PAGE_SIZE,
    );
    fireEvent.click(getByText(tEn('tokenApprovalsShowMore', ['5'])));
    expect(getAllByTestId('token-approvals-list-item')).toHaveLength(
      TOKEN_APPROVALS_PAGE_SIZE + 5,
    );
  });

  it('refreshes with forceFresh from the header', () => {
    mockDashboard({ response: buildResponse() });

    const { getByTestId } = render();
    fireEvent.click(getByTestId('token-approvals-refresh'));

    expect(mockRefresh).toHaveBeenCalledWith({ forceFresh: true });
  });

  it('explains when the account has no EVM address', () => {
    mockDashboard({ address: undefined });

    const { getByTestId } = render();

    expect(getByTestId('token-approvals-no-evm-account')).toBeInTheDocument();
  });
});
