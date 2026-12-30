import type { PrimaryTypePermit as PrimaryTypePermitEnum } from '../../../../shared/constants/signatures';
import { PrimaryTypePermit } from '../../../../shared/constants/signatures';
import type { ApprovalMethodName } from '../../../../shared/constants/transaction';
import { assertExhaustive } from '../../../../shared/lib/assert-exhaustive';
import type { parseApprovalTransactionData } from '../../../../shared/lib/transaction.utils';
import type { IsEquivalent } from '../../../../shared/types/type-level-utils';
import type { Expect } from '../../../../shared/types/type-test-utils';
import type { PermitTypedData } from './permit-typed-data';

/**
 * Type-level proofs for the confirmation boundary. A type error in this file
 * means one of the exhaustiveness guarantees was lost.
 */

type PermitOf<Kind extends PrimaryTypePermitEnum> = Extract<
  PermitTypedData,
  { primaryType: Kind }
>;

/**
 * The permit union covers exactly the members of `PrimaryTypePermit`.
 * Adding a member to the enum without a schema, or a schema without an enum
 * member, fails here.
 */
type Describe_PermitUnionCoversEnum = [
  Expect<IsEquivalent<PermitTypedData['primaryType'], PrimaryTypePermitEnum>>,
];

/**
 * `primaryType` is a real discriminant: each member exposes the field its
 * type requires and not the fields of the others.
 */
type Describe_PermitUnionDiscriminates = [
  Expect<
    IsEquivalent<
      PermitOf<PrimaryTypePermitEnum.PermitWitnessTransferFrom>['message'] extends {
        permitted: unknown;
      }
        ? true
        : false,
      true
    >
  >,
  // The witness transfer has no top-level `value`, the gap the display code
  // used to read through.
  Expect<
    IsEquivalent<
      'value' extends keyof PermitOf<PrimaryTypePermitEnum.PermitWitnessTransferFrom>['message']
        ? true
        : false,
      false
    >
  >,
  // Only the EIP-2612 `Permit` carries `value` and `allowed`.
  Expect<
    IsEquivalent<
      'value' extends keyof PermitOf<PrimaryTypePermitEnum.Permit>['message']
        ? true
        : false,
      true
    >
  >,
  Expect<
    IsEquivalent<
      'allowed' extends keyof PermitOf<PrimaryTypePermitEnum.PermitSingle>['message']
        ? true
        : false,
      false
    >
  >,
];

/**
 * The approval method name is a closed union, so the switches in
 * `useMultipleApprovalsAlerts` can be checked for exhaustiveness.
 */
type Describe_ApprovalMethodNameIsClosed = [
  Expect<
    IsEquivalent<
      ApprovalMethodName,
      'approve' | 'increaseAllowance' | 'increaseApproval' | 'setApprovalForAll'
    >
  >,
  Expect<
    IsEquivalent<
      NonNullable<ReturnType<typeof parseApprovalTransactionData>>['name'],
      ApprovalMethodName
    >
  >,
];

/**
 * A switch that handles every permit type compiles.
 *
 * @param permit - The narrowed permit.
 * @returns A label, to give the switch an observable result.
 */
export function everyPermitTypeHandled(permit: PermitTypedData): string {
  switch (permit.primaryType) {
    case PrimaryTypePermit.Permit:
    case PrimaryTypePermit.PermitBatch:
    case PrimaryTypePermit.PermitBatchTransferFrom:
    case PrimaryTypePermit.PermitSingle:
    case PrimaryTypePermit.PermitTransferFrom:
    case PrimaryTypePermit.PermitWitnessTransferFrom:
      return permit.primaryType;
    default:
      assertExhaustive(permit);
      return '';
  }
}

/**
 * A switch that forgets `PermitWitnessTransferFrom`, the case the token-detail
 * extraction used to drop silently, does not compile. The `@ts-expect-error`
 * is itself an error if the line below stops failing.
 *
 * @param permit - The narrowed permit.
 * @returns A label, to give the switch an observable result.
 */
export function forgottenPermitTypeRejected(permit: PermitTypedData): string {
  switch (permit.primaryType) {
    case PrimaryTypePermit.Permit:
    case PrimaryTypePermit.PermitBatch:
    case PrimaryTypePermit.PermitBatchTransferFrom:
    case PrimaryTypePermit.PermitSingle:
    case PrimaryTypePermit.PermitTransferFrom:
      return permit.primaryType;
    default:
      // @ts-expect-error `PermitWitnessTransferFrom` is not handled above
      assertExhaustive(permit);
      return '';
  }
}

/**
 * The same two checks for the approval method names, the shape behind the
 * `increaseApproval` gap in the multiple-approvals alert.
 *
 * @param name - The approval method name.
 * @returns A label, to give the switch an observable result.
 */
export function forgottenApprovalMethodRejected(
  name: ApprovalMethodName,
): string {
  switch (name) {
    case 'approve':
    case 'increaseAllowance':
    case 'setApprovalForAll':
      return name;
    default:
      // @ts-expect-error `increaseApproval` is not handled above
      assertExhaustive(name);
      return '';
  }
}

/**
 * Caller-side hole that the narrowing parse closes: an `any` primary type
 * (what `JSON.parse` produces) is accepted by a `PrimaryTypePermit` parameter,
 * an `unknown` one is not.
 *
 * @param anyValue - A value typed `any`, as produced by `JSON.parse`.
 * @param unknownValue - The same value typed `unknown`.
 */
export function anyHoleVersusUnknown(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  anyValue: any,
  unknownValue: unknown,
): void {
  const takesEnum: (value: PrimaryTypePermitEnum) => void = () => undefined;
  takesEnum(anyValue);
  // @ts-expect-error `unknown` is not assignable to the enum
  takesEnum(unknownValue);
}
