import { act, renderHook, waitFor } from '@testing-library/react';
import { createDeferredPromise } from '@metamask/utils';
import { TOKEN_APPROVALS_CHAIN_IDS } from '../constants';
import { buildResponse, MOCK_ACCOUNT } from '../test-utils';
import { useApprovalDashboard } from './useApprovalDashboard';

const OTHER_ACCOUNT = '0x1111111111111111111111111111111111111111';

const mockCall = jest.fn();
// The real hook returns a stable messenger; a new object per render would
// re-run the fetch effect forever.
const mockMessenger = { call: mockCall };
let mockSelectedAddress: string | undefined = MOCK_ACCOUNT;

jest.mock('../../../hooks/useMessenger', () => ({
  useMessenger: () => mockMessenger,
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: () => unknown) => selector(),
}));

jest.mock('../../../selectors/activity', () => ({
  selectEvmAddress: () => mockSelectedAddress,
}));

describe('useApprovalDashboard', () => {
  beforeEach(() => {
    mockCall.mockReset();
    mockSelectedAddress = MOCK_ACCOUNT;
  });

  it('requests the V1 chains for the selected EVM account', async () => {
    const response = buildResponse();
    mockCall.mockResolvedValue(response);

    const { result } = renderHook(() => useApprovalDashboard());

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockCall).toHaveBeenCalledWith(
      'SecurityAlertsApiService:getApprovalDashboard',
      {
        address: MOCK_ACCOUNT,
        chainIds: TOKEN_APPROVALS_CHAIN_IDS,
        forceFresh: false,
      },
    );
    expect(result.current.response).toBe(response);
    expect(result.current.error).toBeUndefined();
  });

  it('reports a failed first load as an error with no response', async () => {
    mockCall.mockRejectedValue({
      code: -32603,
      data: { cause: { code: 'timeout', retryable: true } },
    });

    const { result } = renderHook(() => useApprovalDashboard());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.response).toBeUndefined();
    expect(result.current.error).toStrictEqual({
      code: 'timeout',
      retryable: true,
    });
  });

  it('keeps the previous result when a refresh fails', async () => {
    const response = buildResponse();
    mockCall.mockResolvedValueOnce(response);
    const { result } = renderHook(() => useApprovalDashboard());
    await waitFor(() => expect(result.current.response).toBe(response));

    mockCall.mockRejectedValueOnce({ code: 'network_error', retryable: true });
    act(() => {
      result.current.refresh({ forceFresh: true });
    });

    await waitFor(() => expect(result.current.error).toBeDefined());
    expect(mockCall).toHaveBeenLastCalledWith(
      'SecurityAlertsApiService:getApprovalDashboard',
      expect.objectContaining({ forceFresh: true }),
    );
    expect(result.current.response).toBe(response);
    expect(result.current.error).toStrictEqual({
      code: 'network_error',
      retryable: true,
    });
  });

  it('clears a stale error after a successful refresh', async () => {
    mockCall.mockResolvedValueOnce(buildResponse());
    const { result } = renderHook(() => useApprovalDashboard());
    await waitFor(() => expect(result.current.response).toBeDefined());
    mockCall.mockRejectedValueOnce(new Error('boom'));
    act(() => {
      result.current.refresh();
    });
    await waitFor(() => expect(result.current.error).toBeDefined());

    const fresh = buildResponse({ generatedAt: '2026-11-18T13:00:00.000Z' });
    mockCall.mockResolvedValueOnce(fresh);
    act(() => {
      result.current.refresh();
    });

    await waitFor(() => expect(result.current.response).toBe(fresh));
    expect(result.current.error).toBeUndefined();
  });

  it('discards a late result for an account that is no longer selected', async () => {
    const first = createDeferredPromise<unknown>();
    const second = createDeferredPromise<unknown>();
    mockCall
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result, rerender } = renderHook(() => useApprovalDashboard());

    mockSelectedAddress = OTHER_ACCOUNT;
    rerender();
    expect(result.current.address).toBe(OTHER_ACCOUNT);
    expect(result.current.response).toBeUndefined();

    const otherResponse = buildResponse({ account: OTHER_ACCOUNT });
    await act(async () => {
      second.resolve(otherResponse);
      first.resolve(buildResponse());
    });

    expect(result.current.response).toBe(otherResponse);
  });

  it('discards a late failure for an account that is no longer selected', async () => {
    const first = createDeferredPromise<unknown>();
    mockCall
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(buildResponse({ account: OTHER_ACCOUNT }));

    const { result, rerender } = renderHook(() => useApprovalDashboard());
    mockSelectedAddress = OTHER_ACCOUNT;
    rerender();
    await waitFor(() => expect(result.current.response).toBeDefined());

    await act(async () => first.reject(new Error('late')));

    expect(result.current.error).toBeUndefined();
  });

  it('does not request anything without an EVM account', () => {
    mockSelectedAddress = undefined;

    const { result } = renderHook(() => useApprovalDashboard());

    expect(mockCall).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.address).toBeUndefined();
  });
});
