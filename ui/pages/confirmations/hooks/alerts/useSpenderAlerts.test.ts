import { renderHook } from '@testing-library/react';
import { TransactionType } from '@metamask/transaction-controller';
import { NameType } from '@metamask/name-controller';

import { useI18nContext } from '../../../../hooks/useI18nContext';
import { useConfirmContext } from '../../context/confirm';
import { Severity } from '../../../../helpers/constants/design-system';
import { RowAlertKey } from '../../../../components/app/confirm/info/row/constants';
import {
  useTrustSignals,
  TrustSignalDisplayState,
} from '../../../../hooks/useTrustSignals';
import { useIsNFT } from '../../components/confirm/info/approve/hooks/use-is-nft';
import { useAsyncResult } from '../../../../hooks/useAsync';
import { DAI_CONTRACT_ADDRESS } from '../../components/confirm/info/shared/constants';
import {
  buildApproveTransactionData,
  buildIncreaseApprovalTransactionData,
  buildPermit2ApproveTransactionData,
} from '../../../../../test/data/confirmations/token-approve';
import { buildSetApproveForAllTransactionData } from '../../../../../test/data/confirmations/set-approval-for-all';
import { permitSignatureMsgWithUnsignedFields } from '../../../../../test/data/confirmations/typed_sign';
import { useSpenderAlerts } from './useSpenderAlerts';

jest.mock('../../../../hooks/useI18nContext', () => ({
  useI18nContext: jest.fn(),
}));

jest.mock('../../context/confirm', () => ({
  useConfirmContext: jest.fn(),
}));

jest.mock('../../../../hooks/useTrustSignals', () => ({
  useTrustSignals: jest.fn(),
  TrustSignalDisplayState: {
    Loading: 'Loading',
    Malicious: 'malicious',
    Petname: 'petname',
    Verified: 'verified',
    Warning: 'warning',
    Recognized: 'recognized',
    Unknown: 'unknown',
  },
}));

jest.mock('../../components/confirm/info/approve/hooks/use-is-nft', () => ({
  useIsNFT: jest.fn(),
}));

jest.mock('../../../../hooks/useAsync', () => ({
  useAsyncResult: jest.fn(),
}));

jest.mock('../../../../store/actions', () => ({
  getTokenStandardAndDetailsByChain: jest.fn(),
}));

const mockUseIsNFT = useIsNFT as jest.MockedFunction<typeof useIsNFT>;
const mockUseAsyncResult = useAsyncResult as jest.MockedFunction<
  typeof useAsyncResult
>;
const mockUseTrustSignals = useTrustSignals as jest.MockedFunction<
  typeof useTrustSignals
>;
const mockUseI18nContext = useI18nContext as jest.MockedFunction<
  typeof useI18nContext
>;
const mockUseConfirmContext = useConfirmContext as jest.MockedFunction<
  typeof useConfirmContext
>;

const MOCK_SPENDER_ADDRESS = '0x1234567890123456789012345678901234567890';
const MOCK_TRANSACTION_ID = 'test-tx-id';

function setupDefaultMocks() {
  jest.clearAllMocks();
  mockUseI18nContext.mockReturnValue((key: string) => key);
  mockUseTrustSignals.mockReturnValue([
    {
      state: TrustSignalDisplayState.Unknown,
      label: null,
    },
  ]);
  mockUseIsNFT.mockReturnValue({ isNFT: false, pending: false });
  mockUseAsyncResult.mockReturnValue({
    value: null,
    pending: false,
    error: undefined,
  } as ReturnType<typeof useAsyncResult>);
}

function setupConfirmContext(confirmation: unknown) {
  mockUseConfirmContext.mockReturnValue({
    currentConfirmation: confirmation,
    isScrollToBottomCompleted: false,
    setIsScrollToBottomCompleted: jest.fn(),
  } as unknown as ReturnType<typeof useConfirmContext>);
}

function setupTrustSignal(
  state: TrustSignalDisplayState,
  label: string | null = null,
) {
  mockUseTrustSignals.mockReturnValue([{ state, label }]);
}

const expectedWarningAlert = {
  actions: [],
  field: RowAlertKey.Spender,
  isBlocking: false,
  key: 'spenderTrustSignalWarning',
  message: 'alertMessageAddressTrustSignalWarningWithAddress',
  reason: 'alertReasonAddressTrustSignalWarning',
  severity: Severity.Warning,
};

const expectedMaliciousAlert = {
  actions: [],
  field: RowAlertKey.Spender,
  isBlocking: false,
  key: 'spenderTrustSignalMalicious',
  message: 'alertMessageAddressTrustSignalMaliciousWithAddress',
  reason: 'alertReasonAddressTrustSignalMalicious',
  severity: Severity.Danger,
};

function buildApproveTransaction({
  spender = MOCK_SPENDER_ADDRESS,
  amount = 1000,
  to,
  chainId = '0x1',
}: {
  spender?: string;
  amount?: number;
  to?: string;
  chainId?: string;
} = {}) {
  return {
    id: MOCK_TRANSACTION_ID,
    type: TransactionType.tokenMethodApprove,
    chainId,
    txParams: {
      ...(to && { to }),
      data: buildApproveTransactionData(spender, amount),
    },
  };
}

function buildPermitSignatureRequest({
  spender = MOCK_SPENDER_ADDRESS,
  value = '1000',
  domain = { name: 'TestToken', version: '1' },
}: {
  spender?: string;
  value?: string;
  domain?: Record<string, unknown>;
} = {}) {
  const permitData = JSON.stringify({
    primaryType: 'Permit',
    domain,
    message: { spender, value },
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'verifyingContract', type: 'address' },
      ],
      Permit: [
        { name: 'spender', type: 'address' },
        { name: 'value', type: 'uint256' },
      ],
    },
  });

  return {
    id: MOCK_TRANSACTION_ID,
    type: 'eth_signTypedData',
    msgParams: { data: permitData },
  };
}

function buildPermit2Transaction({
  tokenAddress,
  spender = MOCK_SPENDER_ADDRESS,
  amount = 0,
  expiration = 9999999999,
  from = '0x1111111111111111111111111111111111111111',
  to = '0x2222222222222222222222222222222222222222',
  chainId = '0x1',
}: {
  tokenAddress: string;
  spender?: string;
  amount?: number;
  expiration?: number;
  from?: string;
  to?: string;
  chainId?: string;
}) {
  return {
    id: MOCK_TRANSACTION_ID,
    type: TransactionType.tokenMethodApprove,
    chainId,
    txParams: {
      from,
      to,
      data: buildPermit2ApproveTransactionData(
        tokenAddress,
        spender,
        amount,
        expiration,
      ),
    },
  };
}

// #endregion

describe('useSpenderAlerts', () => {
  describe('approval transactions', () => {
    it('returns alert for malicious spender in tokenMethodApprove', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction();
      setupConfirmContext(mockTransaction);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(mockUseTrustSignals).toHaveBeenCalledWith([
        {
          value: MOCK_SPENDER_ADDRESS,
          type: NameType.ETHEREUM_ADDRESS,
          chainId: '0x1',
        },
      ]);
      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('returns alert for warning spender in tokenMethodApprove', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction();
      setupConfirmContext(mockTransaction);
      setupTrustSignal(
        TrustSignalDisplayState.Warning,
        'Potentially suspicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedWarningAlert);
    });

    it('returns empty array for benign spender', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction();
      setupConfirmContext(mockTransaction);
      setupTrustSignal(TrustSignalDisplayState.Verified, 'Verified contract');

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns empty array for unknown trust signal state', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction();
      setupConfirmContext(mockTransaction);
      setupTrustSignal(TrustSignalDisplayState.Unknown);

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });
  });

  describe('permit signatures', () => {
    it('returns alert for malicious spender in permit signature', () => {
      setupDefaultMocks();
      const mockSignatureRequest = buildPermitSignatureRequest();
      setupConfirmContext(mockSignatureRequest);
      setupTrustSignal(TrustSignalDisplayState.Malicious, 'Phishing address');

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('does not let unsigned fields suppress a spender alert', () => {
      setupDefaultMocks();
      setupConfirmContext(permitSignatureMsgWithUnsignedFields);
      setupTrustSignal(TrustSignalDisplayState.Malicious, 'Phishing address');

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('ignores an unsigned spender field', () => {
      setupDefaultMocks();
      setupConfirmContext({
        id: MOCK_TRANSACTION_ID,
        type: 'eth_signTypedData',
        msgParams: {
          data: JSON.stringify({
            primaryType: 'Permit',
            domain: {},
            message: { spender: MOCK_SPENDER_ADDRESS, value: '1' },
            types: {
              Permit: [{ name: 'value', type: 'uint256' }],
            },
          }),
        },
      });
      setupTrustSignal(TrustSignalDisplayState.Malicious, 'Phishing address');

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('ignores a missing schema-declared spender field', () => {
      setupDefaultMocks();
      setupConfirmContext({
        id: MOCK_TRANSACTION_ID,
        type: 'eth_signTypedData',
        msgParams: {
          data: JSON.stringify({
            primaryType: 'Permit',
            domain: {},
            message: { value: '1' },
            types: {
              Permit: [
                { name: 'spender', type: 'address' },
                { name: 'value', type: 'uint256' },
              ],
            },
          }),
        },
      });
      setupTrustSignal(TrustSignalDisplayState.Malicious, 'Phishing address');

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns warning alert for warning spender in permit signature', () => {
      setupDefaultMocks();
      const mockSignatureRequest = buildPermitSignatureRequest();
      setupConfirmContext(mockSignatureRequest);
      setupTrustSignal(
        TrustSignalDisplayState.Warning,
        'Suspicious activity detected',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedWarningAlert);
    });

    it('returns empty array for non-permit signature', () => {
      setupDefaultMocks();
      const mockSignatureData = JSON.stringify({
        primaryType: 'Order',
        domain: {},
        message: {},
        types: {},
      });
      const mockSignatureRequest = {
        id: MOCK_TRANSACTION_ID,
        type: 'eth_signTypedData',
        msgParams: { data: mockSignatureData },
      };
      setupConfirmContext(mockSignatureRequest);

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });
  });

  describe('revoke operations', () => {
    it('returns empty array for setApprovalForAll revocation with malicious spender', () => {
      setupDefaultMocks();
      const mockTransaction = {
        id: MOCK_TRANSACTION_ID,
        type: TransactionType.tokenMethodSetApprovalForAll,
        chainId: '0x1',
        txParams: {
          data: buildSetApproveForAllTransactionData(
            MOCK_SPENDER_ADDRESS,
            false,
          ),
        },
      };
      setupConfirmContext(mockTransaction);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns empty array for ERC20 approval revocation with malicious spender', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction({
        amount: 0,
        to: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
      });
      setupConfirmContext(mockTransaction);
      mockUseAsyncResult.mockReturnValue({
        value: { standard: 'ERC20' },
        pending: false,
        error: undefined,
      } as ReturnType<typeof useAsyncResult>);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns empty array for a legacy increaseApproval of zero on an ERC20 token with malicious spender', () => {
      setupDefaultMocks();
      setupConfirmContext({
        id: MOCK_TRANSACTION_ID,
        type: TransactionType.tokenMethodIncreaseAllowance,
        chainId: '0x1',
        txParams: {
          to: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
          data: buildIncreaseApprovalTransactionData(MOCK_SPENDER_ADDRESS, 0),
        },
      });
      mockUseAsyncResult.mockReturnValue({
        value: { standard: 'ERC20' },
        pending: false,
        error: undefined,
      } as ReturnType<typeof useAsyncResult>);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns alert for zero-value approval when token lookup fails', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction({
        amount: 0,
        to: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
      });
      setupConfirmContext(mockTransaction);
      mockUseAsyncResult.mockReturnValue({
        value: undefined,
        pending: false,
        error: new Error('lookup failed'),
      } as ReturnType<typeof useAsyncResult>);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('returns empty array for permit signature revocation with malicious spender', () => {
      setupDefaultMocks();
      const mockSignatureRequest = buildPermitSignatureRequest({ value: '0' });
      setupConfirmContext(mockSignatureRequest);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns empty array for DAI permit revocation with malicious spender', () => {
      setupDefaultMocks();
      const mockPermitData = JSON.stringify({
        primaryType: 'Permit',
        domain: {
          name: 'Dai',
          version: '1',
          verifyingContract: DAI_CONTRACT_ADDRESS,
        },
        message: { spender: MOCK_SPENDER_ADDRESS, allowed: false },
        types: {
          EIP712Domain: [
            { name: 'name', type: 'string' },
            { name: 'version', type: 'string' },
            { name: 'verifyingContract', type: 'address' },
          ],
          Permit: [
            { name: 'spender', type: 'address' },
            { name: 'allowed', type: 'bool' },
          ],
        },
      });
      const mockSignatureRequest = {
        id: MOCK_TRANSACTION_ID,
        type: 'eth_signTypedData',
        msgParams: { data: mockPermitData },
      };
      setupConfirmContext(mockSignatureRequest);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns alert for warning spender when NOT a revoke', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction({ amount: 1000 });
      setupConfirmContext(mockTransaction);
      setupTrustSignal(
        TrustSignalDisplayState.Warning,
        'Potentially suspicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedWarningAlert);
    });

    it('returns alert for NFT approval with token ID 0 (detected as NFT)', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction({
        amount: 0,
        to: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
      });
      setupConfirmContext(mockTransaction);
      mockUseIsNFT.mockReturnValue({ isNFT: true, pending: false });
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('returns alert while NFT check is pending', () => {
      setupDefaultMocks();
      const mockTransaction = buildApproveTransaction({
        amount: 0,
        to: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
      });
      setupConfirmContext(mockTransaction);
      mockUseIsNFT.mockReturnValue({ isNFT: false, pending: true });
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('returns empty array for Permit2 ERC20 revocation', () => {
      setupDefaultMocks();
      const tokenAddress = '0x3333333333333333333333333333333333333333';
      const mockTransaction = buildPermit2Transaction({
        tokenAddress,
        amount: 0,
      });
      setupConfirmContext(mockTransaction);
      mockUseAsyncResult.mockReturnValue({
        value: { standard: 'ERC20' },
        pending: false,
        error: undefined,
      } as ReturnType<typeof useAsyncResult>);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(0);
    });

    it('returns alert for Permit2 NFT approval', () => {
      setupDefaultMocks();
      const tokenAddress = '0x4444444444444444444444444444444444444444';
      const mockTransaction = buildPermit2Transaction({
        tokenAddress,
        amount: 0,
      });
      setupConfirmContext(mockTransaction);
      mockUseAsyncResult.mockReturnValue({
        value: { standard: 'ERC721' },
        pending: false,
        error: undefined,
      } as ReturnType<typeof useAsyncResult>);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });

    it('returns alert while Permit2 token details are pending', () => {
      setupDefaultMocks();
      const tokenAddress = '0x3333333333333333333333333333333333333333';
      const mockTransaction = buildPermit2Transaction({
        tokenAddress,
        amount: 0,
      });
      setupConfirmContext(mockTransaction);
      mockUseAsyncResult.mockReturnValue({
        value: undefined,
        pending: true,
        error: undefined,
      } as ReturnType<typeof useAsyncResult>);
      setupTrustSignal(
        TrustSignalDisplayState.Malicious,
        'Known malicious address',
      );

      const { result } = renderHook(() => useSpenderAlerts());

      expect(result.current).toHaveLength(1);
      expect(result.current[0]).toEqual(expectedMaliciousAlert);
    });
  });

  describe('zero-value skip is limited to the EIP-2612 Permit type', () => {
    const TOKEN_ADDRESS = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
    const TOKEN_AMOUNT = { token: TOKEN_ADDRESS, amount: '1000' };
    const DETAILS_TYPE = [
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint160' },
    ];
    const PERMITTED_TYPE = [
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ];

    // Each fixture is a well-formed Permit2 message that also declares a
    // `value` field, which the requesting site is free to add.
    const PERMIT2_FIXTURES = {
      PermitSingle: {
        types: {
          PermitSingle: [
            { name: 'details', type: 'PermitDetails' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
          ],
          PermitDetails: DETAILS_TYPE,
        },
        message: { details: TOKEN_AMOUNT, spender: MOCK_SPENDER_ADDRESS },
      },
      PermitBatch: {
        types: {
          PermitBatch: [
            { name: 'details', type: 'PermitDetails[]' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
          ],
          PermitDetails: DETAILS_TYPE,
        },
        message: { details: [TOKEN_AMOUNT], spender: MOCK_SPENDER_ADDRESS },
      },
      PermitTransferFrom: {
        types: {
          PermitTransferFrom: [
            { name: 'permitted', type: 'TokenPermissions' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
          ],
          TokenPermissions: PERMITTED_TYPE,
        },
        message: { permitted: TOKEN_AMOUNT, spender: MOCK_SPENDER_ADDRESS },
      },
      PermitBatchTransferFrom: {
        types: {
          PermitBatchTransferFrom: [
            { name: 'permitted', type: 'TokenPermissions[]' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
          ],
          TokenPermissions: PERMITTED_TYPE,
        },
        message: { permitted: [TOKEN_AMOUNT], spender: MOCK_SPENDER_ADDRESS },
      },
      PermitWitnessTransferFrom: {
        types: {
          PermitWitnessTransferFrom: [
            { name: 'permitted', type: 'TokenPermissions' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
          ],
          TokenPermissions: PERMITTED_TYPE,
        },
        message: { permitted: TOKEN_AMOUNT, spender: MOCK_SPENDER_ADDRESS },
      },
    };

    const PERMIT2_PRIMARY_TYPES = Object.keys(
      PERMIT2_FIXTURES,
    ) as (keyof typeof PERMIT2_FIXTURES)[];

    function buildPermit2Request(
      primaryType: keyof typeof PERMIT2_FIXTURES,
      extraMessage: Record<string, unknown>,
      domain: Record<string, unknown> = {
        name: 'Permit2',
        verifyingContract: '0x000000000022d473030f116ddee9f6b43ac78ba3',
      },
    ) {
      const fixture = PERMIT2_FIXTURES[primaryType];
      return {
        id: MOCK_TRANSACTION_ID,
        type: 'eth_signTypedData',
        msgParams: {
          data: JSON.stringify({
            primaryType,
            domain,
            message: { ...fixture.message, ...extraMessage },
            types: {
              EIP712Domain: [
                { name: 'name', type: 'string' },
                { name: 'verifyingContract', type: 'address' },
              ],
              ...fixture.types,
            },
          }),
        },
      };
    }

    PERMIT2_PRIMARY_TYPES.forEach((primaryType) => {
      it(`still alerts for a ${primaryType} whose declared value field is zero`, () => {
        setupDefaultMocks();
        setupConfirmContext(buildPermit2Request(primaryType, { value: '0' }));
        setupTrustSignal(TrustSignalDisplayState.Malicious, 'Phishing address');

        const { result } = renderHook(() => useSpenderAlerts());

        expect(result.current).toHaveLength(1);
        expect(result.current[0]).toEqual(expectedMaliciousAlert);
      });
    });

    PERMIT2_PRIMARY_TYPES.forEach((primaryType) => {
      it(`still alerts for a ${primaryType} that mimics a DAI permit revocation`, () => {
        setupDefaultMocks();
        const request = buildPermit2Request(
          primaryType,
          { allowed: false },
          { name: 'Dai', verifyingContract: DAI_CONTRACT_ADDRESS },
        );
        const data = JSON.parse(request.msgParams.data);
        data.types[primaryType].push({ name: 'allowed', type: 'bool' });
        request.msgParams.data = JSON.stringify(data);
        setupConfirmContext(request);
        setupTrustSignal(TrustSignalDisplayState.Malicious, 'Phishing address');

        const { result } = renderHook(() => useSpenderAlerts());

        expect(result.current).toHaveLength(1);
        expect(result.current[0]).toEqual(expectedMaliciousAlert);
      });
    });
  });
});
