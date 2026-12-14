import { SignTypedDataVersion, TypedDataUtils } from '@metamask/eth-sig-util';
import { TransactionType } from '@metamask/transaction-controller';
import fc from 'fast-check';
import { parseTypedDataMessage } from '../../shared/lib/transaction.utils';
import { DAI_CONTRACT_ADDRESS } from '../../ui/pages/confirmations/components/confirm/info/shared/constants';
import { getIsRevokeDAIPermit } from '../../ui/pages/confirmations/components/confirm/utils';
import { SignatureRequestType } from '../../ui/pages/confirmations/types/confirm';
import {
  getEip712TokenId,
  parseSanitizeTypedDataMessage,
} from '../../ui/pages/confirmations/utils/confirm';
import {
  encodeSignedStruct,
  encodeSignedValue,
  getSignedTypedData,
  SignedTypedData,
  TypedDataField,
  TypedDataTypes,
} from './signed-typed-data-values';

const NUM_RUNS = 500;
const MAX_UINT256 = 2n ** 256n - 1n;

const PRIMARY_TYPE = 'Permit';
const DOMAIN_FIELDS = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
  { name: 'verifyingContract', type: 'address' },
] as const satisfies TypedDataField[];
const DETAILS_FIELDS = [
  { name: 'value', type: 'uint256' },
  { name: 'token', type: 'address' },
] as const satisfies TypedDataField[];
const MESSAGE_FIELD_POOL = [
  { name: 'value', type: 'uint256' },
  { name: 'tokenId', type: 'uint256' },
  { name: 'allowed', type: 'bool' },
  { name: 'spender', type: 'address' },
  { name: 'holder', type: 'address' },
  { name: 'nonce', type: 'uint256' },
  { name: 'deadline', type: 'uint256' },
  { name: 'note', type: 'string' },
  { name: 'details', type: 'Details' },
] as const satisfies TypedDataField[];
const NEVER_DECLARED_NAMES = ['evil', 'amount'] as const;
const EXTRA_TOP_LEVEL_NAMES = [
  'metadata',
  'extra',
  'value',
  'allowed',
  'verifyingContract',
] as const;
const DECOY_MESSAGE = '{"value":100000000000000,"allowed":false}';
const DECOY_DOMAIN = `{"verifyingContract":"${DAI_CONTRACT_ADDRESS}"}`;

const jsonText = (value: unknown) => JSON.stringify(value);

const objectText = (fragments: string[]) => `{${fragments.join(',')}}`;

const rotated = <Item>(items: Item[], offset: number): Item[] => {
  const start = items.length === 0 ? 0 : offset % items.length;
  return [...items.slice(start), ...items.slice(0, start)];
};

/** A key spelled plainly or with a random subset of its characters `\u`-escaped. */
const escapedKey = (name: string): fc.Arbitrary<string> =>
  fc.oneof(
    fc.constant(jsonText(name)),
    fc
      .array(fc.boolean(), { minLength: name.length, maxLength: name.length })
      .map((mask) => {
        const spelled = [...name].map((character, index) =>
          mask[index]
            ? `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
            : character,
        );
        return `"${spelled.join('')}"`;
      }),
  );

const smallInteger = fc.nat(1_000_000).map(String);
const largeInteger = fc
  .integer({ min: 10 ** 14, max: Number.MAX_SAFE_INTEGER })
  .map(String);
const hugeDecimal = fc.stringMatching(/^[1-9]\d{29,79}$/u);
const hexadecimal = fc.stringMatching(/^0x[\da-f]{1,64}$/u);
const addressText = fc.stringMatching(/^0x[\da-f]{40}$/u).map(jsonText);

const uint256Text = fc.oneof(
  smallInteger,
  largeInteger,
  largeInteger.map(jsonText),
  hugeDecimal.map(jsonText),
  hexadecimal.map(jsonText),
);
const booleanText = fc.constantFrom('true', 'false');
const coercibleBoolText = fc.constantFrom('true', 'false', '"true"', '"false"');
const stringText = fc.oneof(
  fc.string().map(jsonText),
  fc.constantFrom(
    jsonText('a "value": 999999999999999 inside'),
    jsonText('"allowed": false'),
  ),
);
const addressOrDaiText = fc.oneof(
  addressText,
  fc.constantFrom(
    jsonText(DAI_CONTRACT_ADDRESS),
    jsonText(DAI_CONTRACT_ADDRESS.toLowerCase()),
  ),
);

/**
 * Values that look like what a display could mistake for a declared field:
 * nested objects carrying `value`, `allowed` and `tokenId`, and bare or quoted
 * integers of 15 digits or more.
 */
const decoyText = fc.oneof(
  smallInteger,
  largeInteger,
  hugeDecimal.map(jsonText),
  booleanText,
  fc.constant('null'),
  fc.constant(
    '{"value":999999999999999,"allowed":false,"tokenId":777777777777777}',
  ),
  fc.constant('[{"value":666666666666666},{"allowed":false}]'),
  largeInteger.map(
    (integer) => `{"nested":{"value":${integer}},"value":${integer}}`,
  ),
);

/**
 * A key with its value as one JSON fragment, or two when a duplicate key
 * (plainly spelled or escaped, before or after) carries a different value.
 */
const entry = (
  name: string,
  value: fc.Arbitrary<string>,
  duplicateValue: fc.Arbitrary<string>,
): fc.Arbitrary<string[]> =>
  fc
    .record({
      key: escapedKey(name),
      colon: fc.constantFrom(':', ' : '),
      value,
      duplicate: fc.option(
        fc.record({
          key: escapedKey(name),
          value: duplicateValue,
          first: fc.boolean(),
        }),
        { nil: undefined, freq: 3 },
      ),
    })
    .map(({ key, colon, value: text, duplicate }) => {
      const real = `${key}${colon}${text}`;
      if (!duplicate) {
        return [real];
      }
      const decoy = `${duplicate.key}${colon}${duplicate.value}`;
      return duplicate.first ? [decoy, real] : [real, decoy];
    });

const optionalEntry = (
  name: string,
  value: fc.Arbitrary<string>,
  duplicateValue: fc.Arbitrary<string>,
) =>
  fc
    .option(entry(name, value, duplicateValue), { nil: undefined, freq: 4 })
    .map((fragments) => fragments ?? []);

/** A JSON object whose entries appear in a random rotation. */
const objectFrom = (groups: fc.Arbitrary<string[]>[]): fc.Arbitrary<string> =>
  fc
    .record({ groups: fc.tuple(...groups), offset: fc.nat() })
    .map(({ groups: fragments, offset }) =>
      objectText(rotated(fragments.flat(), offset)),
    );

type Schema = {
  messageFields: TypedDataField[];
  detailsFields: TypedDataField[];
  domainFields: TypedDataField[];
};

type PayloadOptions = {
  /** Names of message fields that are never declared but may carry decoys. */
  undeclaredMessageNames: readonly string[];
  /** Names of message fields every generated payload declares. */
  requiredDeclared: readonly string[];
  /** Whether the domain's types declare `verifyingContract`. */
  declaresVerifyingContract: fc.Arbitrary<boolean>;
  /** The JSON text of values for declared `bool` fields. */
  boolText: fc.Arbitrary<string>;
};

const schemaArbitrary = ({
  requiredDeclared,
  declaresVerifyingContract,
}: PayloadOptions): fc.Arbitrary<Schema> =>
  fc
    .record({
      optionalFields: fc.subarray([...MESSAGE_FIELD_POOL]),
      detailsFields: fc.subarray([...DETAILS_FIELDS]),
      declaresVerifyingContract,
    })
    .map((choice) => ({
      messageFields: MESSAGE_FIELD_POOL.filter(
        ({ name }) =>
          requiredDeclared.includes(name) ||
          choice.optionalFields.some((field) => field.name === name),
      ),
      detailsFields: choice.detailsFields,
      domainFields: DOMAIN_FIELDS.filter(
        ({ name }) =>
          choice.declaresVerifyingContract || name !== 'verifyingContract',
      ),
    }));

const typesOf = ({
  messageFields,
  detailsFields,
  domainFields,
}: Schema): TypedDataTypes => ({
  EIP712Domain: domainFields,
  [PRIMARY_TYPE]: messageFields,
  ...(messageFields.some(({ type }) => type === 'Details')
    ? { Details: detailsFields }
    : {}),
});

const payloadFor = (
  schema: Schema,
  { undeclaredMessageNames, boolText }: PayloadOptions,
): fc.Arbitrary<string> => {
  const details = objectFrom([
    ...schema.detailsFields.map(({ name, type }) =>
      optionalEntry(
        name,
        textForType(type, boolText),
        textForType(type, boolText),
      ),
    ),
    optionalEntry('evil', decoyText, decoyText),
  ]);
  const valueFor = (type: string) =>
    type === 'Details' ? details : textForType(type, boolText);

  const undeclaredNames = [
    ...undeclaredMessageNames,
    ...NEVER_DECLARED_NAMES,
  ].filter(
    (name) => !schema.messageFields.some((field) => field.name === name),
  );
  const message = objectFrom([
    ...schema.messageFields.map(({ name, type }) =>
      optionalEntry(name, valueFor(type), valueFor(type)),
    ),
    ...undeclaredNames.map((name) => optionalEntry(name, decoyText, decoyText)),
  ]);
  const domain = objectFrom([
    entry('name', stringText, stringText),
    entry('chainId', uint256Text, uint256Text),
    entry('verifyingContract', addressOrDaiText, addressOrDaiText),
  ]);
  const extras = fc
    .subarray([...EXTRA_TOP_LEVEL_NAMES], { maxLength: 3 })
    .chain((names) =>
      fc.tuple(...names.map((name) => entry(name, decoyText, decoyText))),
    );

  return fc
    .record({ message, domain, extras, offset: fc.nat() })
    .chain((parts) =>
      fc
        .tuple(
          entry(
            'message',
            fc.constant(parts.message),
            fc.constant(DECOY_MESSAGE),
          ),
          entry('domain', fc.constant(parts.domain), fc.constant(DECOY_DOMAIN)),
        )
        .map(([messageFragments, domainFragments]) =>
          objectText(
            rotated(
              [
                `"types":${jsonText(typesOf(schema))}`,
                `"primaryType":${jsonText(PRIMARY_TYPE)}`,
                ...domainFragments,
                ...messageFragments,
                ...parts.extras.flat(),
              ],
              parts.offset,
            ),
          ),
        ),
    );
};

function textForType(
  type: string,
  boolText: fc.Arbitrary<string>,
): fc.Arbitrary<string> {
  switch (type) {
    case 'uint256':
      return uint256Text;
    case 'bool':
      return boolText;
    case 'address':
      return addressOrDaiText;
    default:
      return stringText;
  }
}

const payloadArbitrary = (options: PayloadOptions): fc.Arbitrary<string> =>
  schemaArbitrary(options).chain((schema) => payloadFor(schema, options));

const buildRequest = (data: string): SignatureRequestType => ({
  id: 'signature-request',
  type: TransactionType.signTypedData,
  msgParams: {
    from: '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad',
    origin: 'https://dapp.example',
    data,
    version: 'V4',
  },
});

const fieldsOf = (types: TypedDataTypes, typeName: string) =>
  types[typeName] ?? [];

/** Revoke is what a signed `allowed` of false on the DAI contract means. */
const expectedRevoke = ({ domain, message }: SignedTypedData) =>
  message.allowed === false &&
  typeof domain.verifyingContract === 'string' &&
  domain.verifyingContract.toLowerCase() === DAI_CONTRACT_ADDRESS.toLowerCase();

/** An NFT permit is one whose signed `tokenId` is a uint256. */
const expectedTokenId = ({ types, message }: SignedTypedData) => {
  const declared = fieldsOf(types, PRIMARY_TYPE).some(
    ({ name, type }) => name === 'tokenId' && type === 'uint256',
  );
  const { tokenId } = message;
  return declared && typeof tokenId === 'bigint' && tokenId <= MAX_UINT256
    ? tokenId.toString()
    : undefined;
};

describe('signature confirmation display against the signed message', () => {
  describe('reference', () => {
    it('reads the last duplicate key and decodes escapes', () => {
      const signed = getSignedTypedData(
        '{"types":{"EIP712Domain":[],"Permit":[{"name":"value","type":"uint256"}]},' +
          '"primaryType":"Permit","domain":{},' +
          '"message":{"value":100000000000000,"valu\\u0065":"30000000000000000000000000000",' +
          '"evil":{"value":1}},"messag\\u0065":{"value":5,"nonce":7}}',
      );

      expect(signed.message).toStrictEqual({ value: 5n });
    });

    it('encodes bool and uint256 fields as eth-sig-util does', () => {
      const types = {
        Check: [
          { name: 'allowed', type: 'bool' },
          { name: 'amount', type: 'uint256' },
        ],
      } satisfies TypedDataTypes;
      const hash = (message: Record<string, unknown>) =>
        Buffer.from(
          TypedDataUtils.hashStruct(
            'Check',
            message,
            types,
            SignTypedDataVersion.V4,
          ),
        ).toString('hex');

      fc.assert(
        fc.property(
          fc.oneof(
            fc.boolean(),
            fc.constantFrom('true', 'false', 'yes', '', 'TRUE'),
          ),
          fc.oneof(
            fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
            fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }).map(String),
          ),
          (allowed, amount) => {
            const encoded = encodeSignedStruct(types, types.Check, {
              allowed,
              amount,
            });
            if (encoded?.allowed === undefined) {
              expect(() => hash({ allowed, amount })).toThrow('Invalid bool');
              return;
            }
            expect(hash({ allowed, amount })).toBe(
              hash({
                allowed: encoded.allowed,
                amount: String(encoded.amount),
              }),
            );
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe('every declared field', () => {
    const withDecoys = payloadArbitrary({
      undeclaredMessageNames: MESSAGE_FIELD_POOL.map(({ name }) => name),
      requiredDeclared: [],
      declaresVerifyingContract: fc.boolean(),
      boolText: coercibleBoolText,
    });

    /**
     * Assert that each declared field present in `derived` encodes to the
     * value the signer encodes, and return how many fields were compared.
     *
     * @param derived - The values a confirmation derived for the struct.
     * @param typeName - The struct's type name in the payload's types.
     * @param signed - The reference values for the payload.
     * @returns The number of fields compared.
     */
    const expectDerivedToMatchSigned = (
      derived: Record<string, unknown>,
      typeName: string,
      signed: SignedTypedData,
    ): number => {
      const signedFields =
        typeName === 'EIP712Domain' ? signed.domain : signed.message;
      let compared = 0;
      for (const { name, type } of fieldsOf(signed.types, typeName)) {
        if (name in derived) {
          compared += 1;
          expect(
            encodeSignedValue(signed.types, type, derived[name]),
          ).toStrictEqual(signedFields[name]);
        }
      }
      return compared;
    };

    it('has in the parsed message the value the signer encodes', () => {
      let compared = 0;

      fc.assert(
        fc.property(withDecoys, (text) => {
          const parsed: {
            message: Record<string, unknown>;
            domain: Record<string, unknown>;
          } = parseTypedDataMessage(text);
          const signed = getSignedTypedData(text);

          compared += expectDerivedToMatchSigned(
            parsed.message,
            PRIMARY_TYPE,
            signed,
          );
          compared += expectDerivedToMatchSigned(
            parsed.domain,
            'EIP712Domain',
            signed,
          );
        }),
        { numRuns: NUM_RUNS },
      );

      expect(compared).toBeGreaterThan(0);
    });

    it('is shown with the value the signer encodes', () => {
      let compared = 0;

      fc.assert(
        fc.property(withDecoys, (text) => {
          compared += expectDerivedToMatchSigned(
            parseSanitizeTypedDataMessage(text).message,
            PRIMARY_TYPE,
            getSignedTypedData(text),
          );
        }),
        { numRuns: NUM_RUNS },
      );

      expect(compared).toBeGreaterThan(0);
    });
  });

  describe('a field that types[primaryType] does not declare', () => {
    const withUndeclaredSiblings = payloadArbitrary({
      undeclaredMessageNames: ['value', 'tokenId', 'allowed', 'spender'],
      requiredDeclared: [],
      declaresVerifyingContract: fc.boolean(),
      boolText: booleanText,
    });

    it('is not shown', () => {
      fc.assert(
        fc.property(withUndeclaredSiblings, (text) => {
          const { message, types, primaryType } =
            parseSanitizeTypedDataMessage(text);
          const declared = fieldsOf(types, primaryType).map(({ name }) => name);

          expect(
            Object.keys(message).filter((name) => !declared.includes(name)),
          ).toStrictEqual([]);
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('does not change the revoke label', () => {
      fc.assert(
        fc.property(withUndeclaredSiblings, (text) => {
          expect(getIsRevokeDAIPermit(buildRequest(text))).toBe(
            expectedRevoke(getSignedTypedData(text)),
          );
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('does not change the NFT label', () => {
      fc.assert(
        fc.property(withUndeclaredSiblings, (text) => {
          const { message, types, primaryType } =
            parseSanitizeTypedDataMessage(text);

          expect(getEip712TokenId(message, types, primaryType)).toBe(
            expectedTokenId(getSignedTypedData(text)),
          );
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe('a bool or numeric field the signer coerces', () => {
    const withDeclaredCoercedFields = payloadArbitrary({
      undeclaredMessageNames: [],
      requiredDeclared: ['allowed', 'tokenId'],
      declaresVerifyingContract: fc.constant(true),
      boolText: coercibleBoolText,
    });

    it('gives the revoke label its coerced value gives', () => {
      fc.assert(
        fc.property(withDeclaredCoercedFields, (text) => {
          expect(getIsRevokeDAIPermit(buildRequest(text))).toBe(
            expectedRevoke(getSignedTypedData(text)),
          );
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('gives the NFT label its coerced value gives', () => {
      fc.assert(
        fc.property(withDeclaredCoercedFields, (text) => {
          const { message, types, primaryType } =
            parseSanitizeTypedDataMessage(text);

          expect(getEip712TokenId(message, types, primaryType)).toBe(
            expectedTokenId(getSignedTypedData(text)),
          );
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
