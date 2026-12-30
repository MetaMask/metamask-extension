import {
  array,
  boolean,
  is,
  literal,
  number,
  optional,
  record,
  string,
  type,
  union,
} from '@metamask/superstruct';
import type { Infer } from '@metamask/superstruct';
import {
  PRIMARY_TYPES_PERMIT,
  PrimaryTypePermit,
} from '../../../../shared/constants/signatures';
import { assertExhaustive } from '../../../../shared/lib/assert-exhaustive';
import { parseTypedDataMessage } from '../../../../shared/lib/transaction.utils';
import { DAI_CONTRACT_ADDRESS } from '../components/confirm/info/shared/constants';
import {
  getEip712TokenId,
  isEip712PrimaryTypeField,
  parseSanitizeTypedDataMessage,
} from './confirm';

const Uint256Struct = union([string(), number()]);

const TokenAmountStruct = type({
  token: string(),
  amount: Uint256Struct,
});

// The Permit2 specs use a single struct for `PermitSingle` and
// `PermitTransferFrom` and an array for `PermitBatch` and
// `PermitBatchTransferFrom`. Both shapes are accepted for every Permit2 type,
// which is what the display code did before this schema existed.
const TokenAmountsStruct = union([TokenAmountStruct, array(TokenAmountStruct)]);

const Eip712TypesStruct = record(
  string(),
  array(type({ name: string(), type: string() })),
);

const DomainStruct = type({ verifyingContract: optional(string()) });

/**
 * The EIP-712 permit messages the confirmations understand, discriminated by
 * `primaryType`. Each member lists only the fields the confirmation code reads.
 * Extra fields are allowed and dropped from the inferred type.
 */
const PermitTypedDataStruct = union([
  // EIP-2612 `Permit`, and DAI's variant with `allowed` in place of `value`.
  type({
    primaryType: literal(PrimaryTypePermit.Permit),
    types: Eip712TypesStruct,
    domain: DomainStruct,
    message: type({
      spender: optional(string()),
      value: optional(Uint256Struct),
      allowed: optional(boolean()),
    }),
  }),
  type({
    primaryType: literal(PrimaryTypePermit.PermitSingle),
    types: Eip712TypesStruct,
    domain: DomainStruct,
    message: type({
      spender: optional(string()),
      details: TokenAmountsStruct,
    }),
  }),
  type({
    primaryType: literal(PrimaryTypePermit.PermitBatch),
    types: Eip712TypesStruct,
    domain: DomainStruct,
    message: type({
      spender: optional(string()),
      details: TokenAmountsStruct,
    }),
  }),
  type({
    primaryType: literal(PrimaryTypePermit.PermitTransferFrom),
    types: Eip712TypesStruct,
    domain: DomainStruct,
    message: type({
      spender: optional(string()),
      permitted: TokenAmountsStruct,
    }),
  }),
  type({
    primaryType: literal(PrimaryTypePermit.PermitBatchTransferFrom),
    types: Eip712TypesStruct,
    domain: DomainStruct,
    message: type({
      spender: optional(string()),
      permitted: TokenAmountsStruct,
    }),
  }),
  type({
    primaryType: literal(PrimaryTypePermit.PermitWitnessTransferFrom),
    types: Eip712TypesStruct,
    domain: DomainStruct,
    message: type({
      spender: optional(string()),
      permitted: TokenAmountsStruct,
    }),
  }),
]);

export type PermitTypedData = Infer<typeof PermitTypedDataStruct>;

export type PermitTokenDetail = Infer<typeof TokenAmountStruct>;

/**
 * Narrows already-parsed typed data to the permit union.
 *
 * The input is the schema-filtered result of
 * `parseSanitizeTypedDataMessage`, whose members are `any` at the type level
 * because they come from `JSON.parse`. This is the one place that checks them.
 *
 * @param typedData - Parsed, sanitized typed data.
 * @returns The typed data as a permit, or undefined if the primary type is not
 * a permit or the message does not have the shape that primary type requires.
 */
export function narrowPermitTypedData(
  typedData: unknown,
): PermitTypedData | undefined {
  return is(typedData, PermitTypedDataStruct) ? typedData : undefined;
}

/**
 * Parses serialized EIP-712 data and narrows it to the permit union.
 *
 * @param serializedTypedData - The serialized EIP-712 data.
 * @returns The permit, or undefined when it is not a well-formed permit.
 */
export function parsePermitTypedData(
  serializedTypedData: string,
): PermitTypedData | undefined {
  const { primaryType } = parseTypedDataMessage(serializedTypedData);
  if (!PRIMARY_TYPES_PERMIT.some((permitType) => permitType === primaryType)) {
    return undefined;
  }

  return narrowPermitTypedData(
    parseSanitizeTypedDataMessage(serializedTypedData),
  );
}

/**
 * Lists the tokens and amounts a permit grants, for permits that carry them
 * in a nested struct.
 *
 * @param permit - The narrowed permit.
 * @returns The token details, or undefined when the permit's single amount is
 * `message.value` on the verifying contract (EIP-2612 `Permit`).
 */
export function extractTokenDetails(
  permit: PermitTypedData,
): PermitTokenDetail[] | undefined {
  let tokenDetails: PermitTokenDetail | PermitTokenDetail[];

  switch (permit.primaryType) {
    case PrimaryTypePermit.Permit:
      return undefined;
    case PrimaryTypePermit.PermitBatch:
    case PrimaryTypePermit.PermitSingle:
      tokenDetails = permit.message.details;
      break;
    case PrimaryTypePermit.PermitBatchTransferFrom:
    case PrimaryTypePermit.PermitTransferFrom:
    case PrimaryTypePermit.PermitWitnessTransferFrom:
      tokenDetails = permit.message.permitted;
      break;
    default:
      assertExhaustive(permit);
      return undefined;
  }

  return Array.isArray(tokenDetails) ? tokenDetails : [tokenDetails];
}

function isZeroAmount(amount: string | number | undefined): boolean {
  return amount === '0' || amount === 0;
}

/**
 * Whether a permit is one whose zero amount means "revoke", so that the spender
 * alert is safe to skip.
 *
 * Only the `Permit` type qualifies. The `value` and `allowed` fields are
 * declared by the requesting site, so for every other type they say nothing
 * about the allowance and must not suppress a warning.
 *
 * @param permit - The narrowed permit.
 * @returns True when the permit revokes an allowance.
 */
export function isZeroValuePermit(permit: PermitTypedData): boolean {
  switch (permit.primaryType) {
    case PrimaryTypePermit.Permit: {
      const { types, domain, message, primaryType } = permit;
      const isDaiPermit =
        isEip712PrimaryTypeField(types, primaryType, 'allowed', 'bool') &&
        isEip712PrimaryTypeField(
          types,
          'EIP712Domain',
          'verifyingContract',
          'address',
        ) &&
        domain.verifyingContract?.toLowerCase() ===
          DAI_CONTRACT_ADDRESS.toLowerCase();
      const hasErc2612Value = isEip712PrimaryTypeField(
        types,
        primaryType,
        'value',
        'uint256',
      );

      return isDaiPermit
        ? message.allowed === false // DAI uses `allowed` boolean
        : hasErc2612Value && isZeroAmount(message.value); // Standard EIP-2612 uses `value`
    }
    case PrimaryTypePermit.PermitBatch:
    case PrimaryTypePermit.PermitBatchTransferFrom:
    case PrimaryTypePermit.PermitSingle:
    case PrimaryTypePermit.PermitTransferFrom:
    case PrimaryTypePermit.PermitWitnessTransferFrom:
      return false;
    default:
      assertExhaustive(permit);
      return false;
  }
}

/**
 * Only `Permit` can be an NFT permit: a Permit2 `tokenId` field is extra data.
 * @param permit - The narrowed permit.
 * @returns The token ID, or undefined when the permit is not an NFT permit.
 */
export function getPermitTokenId(permit: PermitTypedData): string | undefined {
  switch (permit.primaryType) {
    case PrimaryTypePermit.Permit:
      return getEip712TokenId(permit.message, permit.types, permit.primaryType);
    case PrimaryTypePermit.PermitBatch:
    case PrimaryTypePermit.PermitBatchTransferFrom:
    case PrimaryTypePermit.PermitSingle:
    case PrimaryTypePermit.PermitTransferFrom:
    case PrimaryTypePermit.PermitWitnessTransferFrom:
      return undefined;
    default:
      assertExhaustive(permit);
      return undefined;
  }
}
