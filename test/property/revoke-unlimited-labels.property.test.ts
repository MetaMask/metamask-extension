import { Interface } from '@ethersproject/abi';
import { describe, it } from '@jest/globals';
import { act, RenderResult } from '@testing-library/react';
import fc from 'fast-check';
import { createElement, Fragment } from 'react';
import configureMockStore from 'redux-mock-store';
import { TransactionType } from '@metamask/transaction-controller';
import { CHAIN_IDS } from '../../shared/constants/network';
import { genUnapprovedContractInteractionConfirmation } from '../data/confirmations/contract-interaction';
import {
  getMockConfirmStateForTransaction,
  getMockTypedSignConfirmStateForRequest,
} from '../data/confirmations/helper';
import { permitSignatureMsg } from '../data/confirmations/typed_sign';
import { genUnapprovedApproveConfirmation } from '../data/confirmations/token-approve';
import { tEn } from '../lib/i18n-helpers';
import {
  renderHookWithConfirmContextProvider,
  renderWithConfirmContextProvider,
} from '../lib/confirmations/render-helpers';
import { ApproveStaticSimulation } from '../../ui/pages/confirmations/components/confirm/info/approve/approve-static-simulation/approve-static-simulation';
import { useBatchApproveBalanceChanges } from '../../ui/pages/confirmations/components/confirm/info/hooks/useBatchApproveBalanceChanges';
import { DAI_CONTRACT_ADDRESS } from '../../ui/pages/confirmations/components/confirm/info/shared/constants';
import PermitSimulation from '../../ui/pages/confirmations/components/confirm/info/typed-sign/typed-sign-v4-simulation/permit-simulation/permit-simulation';
import ConfirmTitle from '../../ui/pages/confirmations/components/confirm/title/title';
import { AmountPill } from '../../ui/pages/confirmations/components/simulation-details/amount-pill';
import {
  memoizedGetTokenStandardAndDetails,
  memoizedGetTokenStandardAndDetailsByChain,
} from '../../ui/pages/confirmations/utils/token';
import { SignatureRequestType } from '../../ui/pages/confirmations/types/confirm';
import {
  ApprovalLabels,
  expectedDaiLabels,
  expectedLabels,
  signedPermitAllowed,
  signedPermitAmount,
  unlimitedThresholdRaw,
} from './approval-labels';

const NUM_RUNS = 200;
const TEST_TIMEOUT = 600000;

jest.setTimeout(TEST_TIMEOUT);
const MAX_UINT160 = 2n ** 160n - 1n;
const MAX_UINT256 = 2n ** 256n - 1n;
const MAX_DECIMALS = 18;

const TOKEN_ADDRESS = '0x1111111111111111111111111111111111111111';
const SPENDER_ADDRESS = '0x2222222222222222222222222222222222222222';
const OWNER_ADDRESS = '0x935e73edb9ff52e23bac7f7e043a1ecd06d05477';

/** The decimals every mocked token lookup reports for the current run. */
let mockDecimals = 0;

jest.mock('../../ui/pages/confirmations/hooks/useAssetDetails', () => ({
  useAssetDetails: () => ({ decimals: String(mockDecimals) }),
}));

jest.mock('../../ui/store/actions', () => {
  const details = async () => ({
    decimals: String(mockDecimals),
    standard: 'ERC20',
  });
  return {
    getContractMethodData: jest.fn().mockReturnValue({ type: 'dummy' }),
    getTokenStandardAndDetails: jest.fn(details),
    getTokenStandardAndDetailsByChain: jest.fn(details),
  };
});

/** A balance change carrying each simulated amount, as the simulation reports it. */
jest.mock(
  '../../ui/pages/confirmations/components/simulation-details/useBalanceChanges',
  () => {
    const { BigNumber: Amount } = jest.requireActual('bignumber.js');
    return {
      useBalanceChanges: ({
        simulationData,
      }: {
        simulationData: {
          tokenBalanceChanges: { address: string; difference: string }[];
        };
      }) => ({
        pending: false,
        value: simulationData.tokenBalanceChanges.map(
          ({ address, difference }) => ({
            asset: { address, chainId: '0x1', standard: 'ERC20' },
            amount: new Amount(difference.slice(2), 16).div(
              new Amount(10).pow(mockDecimals),
            ),
            isApproval: false,
            fiatAmount: undefined,
            usdAmount: undefined,
          }),
        ),
      }),
    };
  },
);

const jsonText = (value: unknown) => JSON.stringify(value);

const unit = (decimals: number) => 10n ** BigInt(decimals);

/** Raw amounts at the boundaries (one token unit, or with `rawUnits` one raw unit, either side) and uniform ones. */
const amountArbitrary = (
  decimals: number,
  maximum: bigint,
  { rawUnits }: { rawUnits: boolean },
) => {
  const threshold = unlimitedThresholdRaw(decimals);
  const boundaries = [
    0n,
    threshold,
    threshold - unit(decimals),
    threshold + unit(decimals),
    ...(rawUnits ? [threshold - 1n, threshold + 1n] : []),
    maximum,
  ].filter((amount) => amount >= 0n && amount <= maximum);

  return fc.oneof(
    { arbitrary: fc.constantFrom(...boundaries), weight: 6 },
    {
      arbitrary: fc.bigInt({
        min: 10n ** 14n,
        max: BigInt(Number.MAX_SAFE_INTEGER),
      }),
      weight: 2,
    },
    { arbitrary: fc.bigInt({ min: 0n, max: threshold * 10n }), weight: 2 },
    { arbitrary: fc.bigInt({ min: 0n, max: maximum }), weight: 1 },
  );
};

const caseArbitrary = (
  maximum: bigint,
  options: { rawUnits: boolean } = { rawUnits: true },
) =>
  fc.integer({ min: 0, max: MAX_DECIMALS }).chain((decimals) =>
    fc.record({
      decimals: fc.constant(decimals),
      amount: amountArbitrary(decimals, maximum, options),
    }),
  );

const uint256Hex = (amount: bigint) => amount.toString(16).padStart(64, '0');

const typedDataTypes = (permitFields: { name: string; type: string }[]) => ({
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  Permit: permitFields,
});

/** A bare JSON number where one holds the integer exactly, else a string. */
const integerText = (amount: bigint, bare: boolean) =>
  bare && amount <= BigInt(Number.MAX_SAFE_INTEGER)
    ? amount.toString()
    : jsonText(amount.toString());

/**
 * An EIP-2612 permit whose `value` entry may be spelled with an escape and
 * preceded by a duplicate, and whose message carries undeclared sibling fields
 * that a display must not read.
 */
const eip2612Text = ({
  amount,
  bare,
  escaped,
  duplicate,
  decoyAllowed,
}: {
  amount: bigint;
  bare: boolean;
  escaped: boolean;
  duplicate: boolean;
  decoyAllowed: boolean;
}) => {
  const key = escaped ? '"\\u0076alue"' : '"value"';
  const fragments = [
    ...(duplicate
      ? [`"value":${integerText(MAX_UINT256 - amount, false)}`]
      : []),
    `${key}:${integerText(amount, bare)}`,
    `"owner":"${OWNER_ADDRESS}"`,
    `"spender":"${SPENDER_ADDRESS}"`,
    '"nonce":0',
    '"deadline":50000000000',
    `"allowed":${decoyAllowed}`,
  ];
  return `{"types":${jsonText(
    typedDataTypes([
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
    ]),
  )},"primaryType":"Permit","domain":{"name":"Token","version":"1","chainId":1,"verifyingContract":"${TOKEN_ADDRESS}"},"message":{${fragments.join(',')}}}`;
};

/** A DAI-style permit, whose undeclared `value` sibling a display must not read. */
const daiText = ({
  allowed,
  lowercaseContract,
  decoyValue,
}: {
  allowed: boolean;
  lowercaseContract: boolean;
  decoyValue: bigint;
}) => {
  const contract = lowercaseContract
    ? DAI_CONTRACT_ADDRESS.toLowerCase()
    : DAI_CONTRACT_ADDRESS;
  return `{"types":${jsonText(
    typedDataTypes([
      { name: 'holder', type: 'address' },
      { name: 'spender', type: 'address' },
      { name: 'nonce', type: 'uint256' },
      { name: 'expiry', type: 'uint256' },
      { name: 'allowed', type: 'bool' },
    ]),
  )},"primaryType":"Permit","domain":{"name":"Dai Stablecoin","version":"1","chainId":1,"verifyingContract":"${contract}"},"message":{"holder":"${OWNER_ADDRESS}","spender":"${SPENDER_ADDRESS}","nonce":0,"expiry":50000000000,"allowed":${allowed},"value":${integerText(decoyValue, false)}}}`;
};

/** Run one lookup round trip so asynchronous token details have rendered. */
const settle = async () => {
  for (let tick = 0; tick < 3; tick++) {
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  }
};

const clearTokenCaches = () => {
  memoizedGetTokenStandardAndDetails.cache?.clear?.();
  memoizedGetTokenStandardAndDetailsByChain.cache?.clear?.();
};

/** The labels a rendered confirmation shows. */
const shownLabels = (view: RenderResult): ApprovalLabels => ({
  revoke:
    view.queryAllByText(tEn('confirmTitleRevokeApproveTransaction') as string)
      .length > 0 ||
    view.queryAllByText(tEn('permitSimulationChange_revoke2') as string)
      .length > 0,
  unlimited: view.queryAllByText(tEn('unlimited') as string).length > 0,
});

/**
 * Assert the shown labels against the reference. `Revoke` is checked in both
 * directions where the form has a Revoke label for the amount zero; elsewhere
 * it may appear only at zero.
 */
const assertLabels = (
  shown: ApprovalLabels,
  expected: ApprovalLabels,
  { revokeAtZero }: { revokeAtZero: boolean },
) => {
  expect(shown.unlimited).toBe(expected.unlimited);
  expect(shown.revoke && shown.unlimited).toBe(false);
  if (revokeAtZero) {
    expect(shown.revoke).toBe(expected.revoke);
  } else {
    expect(shown.revoke && !expected.revoke).toBe(false);
  }
};

const erc20ApprovalProperty = () =>
  fc.asyncProperty(caseArbitrary(MAX_UINT256), async ({ decimals, amount }) => {
    mockDecimals = decimals;
    clearTokenCaches();
    const transaction = genUnapprovedApproveConfirmation({
      amountHex: uint256Hex(amount),
    });
    const store = configureMockStore([])(
      getMockConfirmStateForTransaction(transaction),
    );
    const view = renderWithConfirmContextProvider(
      createElement(
        Fragment,
        null,
        createElement(ConfirmTitle),
        createElement(ApproveStaticSimulation, {
          setIsOpenEditSpendingCapModal: () => undefined,
        }),
      ),
      store,
    );
    await settle();
    const shown = shownLabels(view);
    view.unmount();

    assertLabels(shown, expectedLabels(amount, decimals), {
      revokeAtZero: true,
    });
  });

const permitRequest = (data: string): SignatureRequestType => ({
  ...permitSignatureMsg,
  chainId: CHAIN_IDS.MAINNET,
  msgParams: {
    ...permitSignatureMsg.msgParams,
    from: OWNER_ADDRESS,
    origin: 'https://metamask.github.io',
    data,
  },
});

const renderPermit = async (data: string) => {
  const store = configureMockStore([])(
    getMockTypedSignConfirmStateForRequest(permitRequest(data)),
  );
  const view = renderWithConfirmContextProvider(
    createElement(
      Fragment,
      null,
      createElement(ConfirmTitle),
      createElement(PermitSimulation),
    ),
    store,
  );
  await settle();
  const shown = shownLabels(view);
  view.unmount();
  return shown;
};

const eip2612Property = ({ revokeAtZero }: { revokeAtZero: boolean }) =>
  fc.asyncProperty(
    caseArbitrary(MAX_UINT256),
    fc.record({
      bare: fc.boolean(),
      escaped: fc.boolean(),
      duplicate: fc.boolean(),
      decoyAllowed: fc.boolean(),
    }),
    async ({ decimals, amount }, spelling) => {
      mockDecimals = decimals;
      clearTokenCaches();
      const text = eip2612Text({ amount, ...spelling });
      const signedAmount = signedPermitAmount(text);
      expect(signedAmount).toBe(amount);

      const shown = await renderPermit(text);

      assertLabels(shown, expectedLabels(amount, decimals), { revokeAtZero });
    },
  );

const daiProperty = () =>
  fc.asyncProperty(
    fc.record({
      allowed: fc.boolean(),
      lowercaseContract: fc.boolean(),
      decoyValue: fc.oneof(
        fc.constant(0n),
        fc.bigInt({ min: 0n, max: MAX_UINT256 }),
      ),
    }),
    fc.integer({ min: 0, max: MAX_DECIMALS }),
    async (fields, decimals) => {
      mockDecimals = decimals;
      clearTokenCaches();
      const text = daiText(fields);
      const allowed = signedPermitAllowed(text);
      expect(allowed).toBe(fields.allowed);

      const shown = await renderPermit(text);

      assertLabels(shown, expectedDaiLabels(fields.allowed), {
        revokeAtZero: true,
      });
    },
  );

const batchFunctions = [
  { name: 'approve', maximum: MAX_UINT256 },
  { name: 'increaseAllowance', maximum: MAX_UINT256 },
  { name: 'permit2Approve', maximum: MAX_UINT160 },
] as const;

const batchCallData = (
  name: (typeof batchFunctions)[number]['name'],
  amount: bigint,
) => {
  switch (name) {
    case 'approve':
      return new Interface([
        'function approve(address spender, uint256 amount)',
      ]).encodeFunctionData('approve', [SPENDER_ADDRESS, amount.toString()]);
    case 'increaseAllowance':
      return new Interface([
        'function increaseAllowance(address spender, uint256 addedValue)',
      ]).encodeFunctionData('increaseAllowance', [
        SPENDER_ADDRESS,
        amount.toString(),
      ]);
    case 'permit2Approve':
      return new Interface([
        'function approve(address token, address spender, uint160 amount, uint48 nonce)',
      ]).encodeFunctionData('approve', [
        TOKEN_ADDRESS,
        SPENDER_ADDRESS,
        amount.toString(),
        1767225600,
      ]);
    default:
      throw new Error('Unknown batch approval function');
  }
};

/** One raw unit below the threshold, under every number of decimals. */
const justBelowThresholdCase = fc
  .integer({ min: 0, max: MAX_DECIMALS })
  .map((decimals) => ({
    decimals,
    amount: unlimitedThresholdRaw(decimals) - 1n,
  }));

const batchProperty = ({
  revokeAtZero,
  cases,
}: {
  revokeAtZero: boolean;
  cases: (maximum: bigint) => ReturnType<typeof caseArbitrary>;
}) =>
  fc.asyncProperty(
    fc
      .constantFrom(...batchFunctions)
      .chain(({ name, maximum }) =>
        cases(maximum).map((fields) => ({ name, ...fields })),
      ),
    async ({ name, decimals, amount }) => {
      mockDecimals = decimals;
      clearTokenCaches();
      const transaction = genUnapprovedContractInteractionConfirmation({
        nestedTransactions: [
          {
            to: name === 'permit2Approve' ? SPENDER_ADDRESS : TOKEN_ADDRESS,
            data: batchCallData(name, amount) as `0x${string}`,
          },
        ],
      });
      const state = getMockConfirmStateForTransaction({
        ...transaction,
        type: TransactionType.batch,
      });
      const hook = renderHookWithConfirmContextProvider(
        useBatchApproveBalanceChanges,
        state,
      );
      await settle();
      const [change] = (
        hook.result.current as ReturnType<typeof useBatchApproveBalanceChanges>
      ).value;
      hook.unmount();

      const view = renderWithConfirmContextProvider(
        createElement(AmountPill, {
          asset: change.asset,
          amount: change.amount,
          isApproval: change.isApproval,
          isAllApproval: change.isAllApproval,
          isUnlimitedApproval: change.isUnlimitedApproval,
        }),
        configureMockStore([])(state),
      );
      const shown = shownLabels(view);
      view.unmount();

      assertLabels(shown, expectedLabels(amount, decimals), { revokeAtZero });
    },
  );

const assertProperty = async (
  property: ReturnType<typeof fc.asyncProperty>,
) => {
  await fc.assert(property, { numRuns: NUM_RUNS });
};

describe('Revoke and Unlimited labels', () => {
  it('labels an ERC-20 approval Revoke at zero and Unlimited at the threshold', () =>
    assertProperty(erc20ApprovalProperty()));

  it('labels an EIP-2612 permit Unlimited at the threshold and Revoke at no other amount', () =>
    assertProperty(eip2612Property({ revokeAtZero: false })));

  it('labels a DAI-style permit Revoke when allowed is false and Unlimited when it is true', () =>
    assertProperty(daiProperty()));

  it('labels a batch approval Unlimited at the threshold and Revoke at no other amount', () =>
    assertProperty(
      batchProperty({
        revokeAtZero: false,
        cases: (maximum) => caseArbitrary(maximum, { rawUnits: false }),
      }),
    ));

  // Each `it.failing` below states an acceptance criterion the confirmation
  // code does not meet yet: the permit title reads "Spending cap request" and a
  // batch approval row reads "0" at zero, and `toNumber()` rounds a batch amount
  // above 2^53 up to the threshold. Each starts failing the run when its
  // criterion holds, and then becomes a plain `it`.
  it.failing('labels an EIP-2612 permit Revoke at zero', () =>
    assertProperty(eip2612Property({ revokeAtZero: true })),
  );

  it.failing(
    'does not label a batch approval one raw unit below the threshold Unlimited',
    () =>
      assertProperty(
        batchProperty({
          revokeAtZero: false,
          cases: () => justBelowThresholdCase,
        }),
      ),
  );

  it.failing('labels a batch approval Revoke at zero', () =>
    assertProperty(
      batchProperty({
        revokeAtZero: true,
        cases: (maximum) => caseArbitrary(maximum, { rawUnits: false }),
      }),
    ),
  );
});
