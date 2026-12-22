import { hasProperty, isObject } from '@metamask/utils';

/**
 * Reference for what a signer encodes for an EIP-712 (V3 or V4) payload.
 *
 * The signer reads the JSON text with `JSON.parse` semantics (the last of any
 * duplicate keys wins and escapes are decoded), then encodes only the fields
 * that `types[primaryType]` (and `types.EIP712Domain` for the domain) declare,
 * coercing each value by its declared Solidity type the way
 * `@metamask/eth-sig-util` does. Integers above `Number.MAX_SAFE_INTEGER` that
 * appear as bare JSON numbers are outside this reference because `JSON.parse`
 * rounds them before any signer sees them.
 */

export type TypedDataField = { name: string; type: string };

export type TypedDataTypes = Record<string, TypedDataField[]>;

export type SignedValue =
  | bigint
  | boolean
  | string
  | SignedValue[]
  | { [name: string]: SignedValue };

export type SignedTypedData = {
  types: TypedDataTypes;
  primaryType: string;
  domain: Record<string, SignedValue>;
  message: Record<string, SignedValue>;
};

const INTEGER_TYPE_PATTERN = /^(?<unsigned>u?)int(?<bits>\d*)$/u;
const DECIMAL_INTEGER_PATTERN = /^-?\d+$/u;
const HEXADECIMAL_INTEGER_PATTERN = /^0x[\da-f]+$/iu;
const ARRAY_SUFFIX = '[]';

const isTypedDataField = (value: unknown): value is TypedDataField =>
  isObject(value) &&
  typeof value.name === 'string' &&
  typeof value.type === 'string';

const readTypes = (value: unknown): TypedDataTypes => {
  if (!isObject(value)) {
    throw new Error('Typed data has no types object');
  }

  const types: TypedDataTypes = {};
  for (const [typeName, fields] of Object.entries(value)) {
    if (!Array.isArray(fields) || !fields.every(isTypedDataField)) {
      throw new Error(`Typed data type ${typeName} is not a field list`);
    }
    types[typeName] = fields;
  }
  return types;
};

const encodeInteger = (
  unsigned: boolean,
  bits: number,
  raw: unknown,
): bigint | undefined => {
  let parsed: bigint;
  if (typeof raw === 'number' && Number.isSafeInteger(raw)) {
    parsed = BigInt(raw);
  } else if (
    typeof raw === 'string' &&
    (DECIMAL_INTEGER_PATTERN.test(raw) || HEXADECIMAL_INTEGER_PATTERN.test(raw))
  ) {
    parsed = BigInt(raw);
  } else {
    return undefined;
  }

  const maximum = 2n ** BigInt(bits) - 1n;
  if (parsed > maximum || (unsigned ? parsed < 0n : parsed < -maximum)) {
    return undefined;
  }
  return parsed;
};

const encodeBoolean = (raw: unknown): boolean | undefined => {
  if (typeof raw === 'boolean') {
    return raw;
  }
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }
  return undefined;
};

/**
 * Encode the declared fields of a struct, omitting undeclared fields and
 * declared fields the payload does not carry or the signer rejects.
 *
 * @param types - The payload's type definitions.
 * @param fields - The declared fields of the struct.
 * @param raw - The struct value as `JSON.parse` produced it.
 * @returns The encoded fields by name, or `undefined` when `raw` is no object.
 */
export function encodeSignedStruct(
  types: TypedDataTypes,
  fields: TypedDataField[],
  raw: unknown,
): Record<string, SignedValue> | undefined {
  if (!isObject(raw)) {
    return undefined;
  }

  const encoded: Record<string, SignedValue> = {};
  for (const { name, type } of fields) {
    if (hasProperty(raw, name)) {
      const value = encodeSignedValue(types, type, raw[name]);
      if (value !== undefined) {
        encoded[name] = value;
      }
    }
  }
  return encoded;
}

/**
 * Encode one raw JSON value as the signer encodes a value of the given type.
 *
 * @param types - The payload's type definitions.
 * @param type - The declared Solidity or struct type of the value.
 * @param raw - The value as `JSON.parse` (or a display) produced it.
 * @returns The encoded value, or `undefined` when the signer rejects it.
 */
export function encodeSignedValue(
  types: TypedDataTypes,
  type: string,
  raw: unknown,
): SignedValue | undefined {
  if (type.endsWith(ARRAY_SUFFIX)) {
    if (!Array.isArray(raw)) {
      return undefined;
    }
    const itemType = type.slice(0, -ARRAY_SUFFIX.length);
    const items = raw.map((item) => encodeSignedValue(types, itemType, item));
    return items.every((item) => item !== undefined) ? items : undefined;
  }

  const structFields = types[type];
  if (structFields) {
    return encodeSignedStruct(types, structFields, raw);
  }

  const integerType = INTEGER_TYPE_PATTERN.exec(type);
  if (integerType?.groups) {
    const { unsigned, bits } = integerType.groups;
    return encodeInteger(unsigned === 'u', bits ? Number(bits) : 256, raw);
  }

  if (type === 'bool') {
    return encodeBoolean(raw);
  }

  return typeof raw === 'string' ? raw : undefined;
}

/**
 * Read the values the signer encodes from the typed-data JSON text.
 *
 * @param typedDataText - The JSON text of a V3 or V4 payload.
 * @returns The payload's types and primary type, with the encoded domain and
 * message fields that the types declare.
 */
export const getSignedTypedData = (typedDataText: string): SignedTypedData => {
  const parsed: unknown = JSON.parse(typedDataText);
  if (!isObject(parsed) || typeof parsed.primaryType !== 'string') {
    throw new Error('Typed data has no primaryType');
  }

  const types = readTypes(parsed.types);
  const { primaryType } = parsed;

  return {
    types,
    primaryType,
    domain:
      encodeSignedStruct(types, types.EIP712Domain ?? [], parsed.domain) ?? {},
    message:
      encodeSignedStruct(types, types[primaryType] ?? [], parsed.message) ?? {},
  };
};
