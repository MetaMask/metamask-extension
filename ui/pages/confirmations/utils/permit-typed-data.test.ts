import { PrimaryTypePermit } from '../../../../shared/constants/signatures';
import {
  permitBatchSignatureMsg,
  permitNFTSignatureMsg,
  permitSignatureMsg,
  permitSingleSignatureMsg,
  permitWitnessTransferFromSignatureMsg,
  permitWitnessTransferFromWithTokenIdSignatureMsg,
  orderSignatureMsg,
} from '../../../../test/data/confirmations/typed_sign';
import { DAI_CONTRACT_ADDRESS } from '../components/confirm/info/shared/constants';
import {
  extractTokenDetails,
  getPermitTokenId,
  isZeroValuePermit,
  narrowPermitTypedData,
  parsePermitTypedData,
} from './permit-typed-data';

const SPENDER = '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad';
const TOKEN = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

function dataOf(request: { msgParams?: { data?: unknown } }): string {
  return request.msgParams?.data as string;
}

function narrowed(overrides: Record<string, unknown>) {
  return narrowPermitTypedData({
    types: {},
    domain: {},
    message: {},
    ...overrides,
  });
}

describe('permit-typed-data', () => {
  describe('parsePermitTypedData', () => {
    const WELL_FORMED_PERMITS = [
      [permitSignatureMsg, PrimaryTypePermit.Permit],
      [permitSingleSignatureMsg, PrimaryTypePermit.PermitSingle],
      [permitBatchSignatureMsg, PrimaryTypePermit.PermitBatch],
      [
        permitWitnessTransferFromSignatureMsg,
        PrimaryTypePermit.PermitWitnessTransferFrom,
      ],
    ] as const;

    WELL_FORMED_PERMITS.forEach(([request, primaryType]) => {
      it(`narrows a ${primaryType}`, () => {
        expect(parsePermitTypedData(dataOf(request))?.primaryType).toBe(
          primaryType,
        );
      });
    });

    it('returns undefined for a primary type that is not a permit', () => {
      expect(parsePermitTypedData(dataOf(orderSignatureMsg))).toBeUndefined();
    });

    it('returns undefined when the message lacks the field its type requires', () => {
      const data = JSON.parse(dataOf(permitWitnessTransferFromSignatureMsg));
      delete data.message.permitted;

      expect(parsePermitTypedData(JSON.stringify(data))).toBeUndefined();
    });
  });

  describe('narrowPermitTypedData', () => {
    it('rejects a primary type outside the union', () => {
      expect(narrowed({ primaryType: 'permit' })).toBeUndefined();
    });

    it('rejects a nested amount of the wrong type', () => {
      expect(
        narrowed({
          primaryType: PrimaryTypePermit.PermitTransferFrom,
          message: { permitted: { token: TOKEN, amount: { hex: '0x01' } } },
        }),
      ).toBeUndefined();
    });
  });

  describe('extractTokenDetails', () => {
    it('reads `permitted` for PermitWitnessTransferFrom', () => {
      const permit = parsePermitTypedData(
        dataOf(permitWitnessTransferFromSignatureMsg),
      );

      expect(permit && extractTokenDetails(permit)).toStrictEqual([
        { token: TOKEN, amount: '3000' },
      ]);
    });

    it('wraps a single `details` struct for PermitSingle', () => {
      const permit = parsePermitTypedData(dataOf(permitSingleSignatureMsg));

      expect(permit && extractTokenDetails(permit)).toHaveLength(1);
    });

    it('returns undefined for Permit, whose amount is `message.value`', () => {
      const permit = parsePermitTypedData(dataOf(permitSignatureMsg));

      expect(permit && extractTokenDetails(permit)).toBeUndefined();
    });

    it('keeps an array of `permitted` entries for PermitBatchTransferFrom', () => {
      const permit = narrowed({
        primaryType: PrimaryTypePermit.PermitBatchTransferFrom,
        message: {
          permitted: [
            { token: TOKEN, amount: '1' },
            { token: SPENDER, amount: 2 },
          ],
        },
      });

      expect(permit && extractTokenDetails(permit)).toHaveLength(2);
    });
  });

  describe('isZeroValuePermit', () => {
    const eip2612Types = {
      Permit: [
        { name: 'spender', type: 'address' },
        { name: 'value', type: 'uint256' },
      ],
    };

    it('is true for an EIP-2612 Permit with a declared zero value', () => {
      const permit = narrowed({
        primaryType: PrimaryTypePermit.Permit,
        types: eip2612Types,
        message: { spender: SPENDER, value: '0' },
      });

      expect(permit && isZeroValuePermit(permit)).toBe(true);
    });

    it('is false for an EIP-2612 Permit with a non-zero value', () => {
      const permit = narrowed({
        primaryType: PrimaryTypePermit.Permit,
        types: eip2612Types,
        message: { spender: SPENDER, value: '1' },
      });

      expect(permit && isZeroValuePermit(permit)).toBe(false);
    });

    it('is false for a Permit that does not declare `value`', () => {
      const permit = narrowed({
        primaryType: PrimaryTypePermit.Permit,
        types: { Permit: [{ name: 'spender', type: 'address' }] },
        message: { spender: SPENDER, value: '0' },
      });

      expect(permit && isZeroValuePermit(permit)).toBe(false);
    });

    it('is true for a DAI Permit with allowed false', () => {
      const permit = narrowed({
        primaryType: PrimaryTypePermit.Permit,
        types: {
          EIP712Domain: [{ name: 'verifyingContract', type: 'address' }],
          Permit: [{ name: 'allowed', type: 'bool' }],
        },
        domain: { verifyingContract: DAI_CONTRACT_ADDRESS },
        message: { allowed: false },
      });

      expect(permit && isZeroValuePermit(permit)).toBe(true);
    });

    [
      PrimaryTypePermit.PermitSingle,
      PrimaryTypePermit.PermitBatch,
      PrimaryTypePermit.PermitTransferFrom,
      PrimaryTypePermit.PermitBatchTransferFrom,
      PrimaryTypePermit.PermitWitnessTransferFrom,
    ].forEach((kind) => {
      it(`is false for ${kind} even when the site declares a zero value`, () => {
        const nested = { token: TOKEN, amount: '1' };
        const permit = narrowed({
          primaryType: kind,
          types: { [kind]: [{ name: 'value', type: 'uint256' }] },
          message: {
            spender: SPENDER,
            value: '0',
            allowed: false,
            details: nested,
            permitted: nested,
          },
        });

        expect(permit).toBeDefined();
        expect(permit && isZeroValuePermit(permit)).toBe(false);
      });
    });
  });

  describe('getPermitTokenId', () => {
    it('reads the tokenId of a Permit that declares one', () => {
      const permit = parsePermitTypedData(dataOf(permitNFTSignatureMsg));

      expect(permit && getPermitTokenId(permit)).toBe('3606393');
    });

    it('is undefined for a Permit without a tokenId', () => {
      const permit = parsePermitTypedData(dataOf(permitSignatureMsg));

      expect(permit && getPermitTokenId(permit)).toBeUndefined();
    });

    [
      PrimaryTypePermit.PermitSingle,
      PrimaryTypePermit.PermitBatch,
      PrimaryTypePermit.PermitTransferFrom,
      PrimaryTypePermit.PermitBatchTransferFrom,
      PrimaryTypePermit.PermitWitnessTransferFrom,
    ].forEach((kind) => {
      it(`is undefined for ${kind} that declares a tokenId`, () => {
        const nested = { token: TOKEN, amount: '1' };
        const permit = narrowed({
          primaryType: kind,
          types: { [kind]: [{ name: 'tokenId', type: 'uint256' }] },
          message: {
            spender: SPENDER,
            tokenId: '7',
            details: nested,
            permitted: nested,
          },
        });

        expect(permit).toBeDefined();
        expect(permit && getPermitTokenId(permit)).toBeUndefined();
      });
    });

    it('is undefined for the fixture that adds a tokenId to a witness transfer', () => {
      const permit = parsePermitTypedData(
        dataOf(permitWitnessTransferFromWithTokenIdSignatureMsg),
      );

      expect(permit?.primaryType).toBe(
        PrimaryTypePermit.PermitWitnessTransferFrom,
      );
      expect(permit && getPermitTokenId(permit)).toBeUndefined();
    });
  });
});
