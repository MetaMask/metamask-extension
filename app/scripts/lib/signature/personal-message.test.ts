import { bytesToHex, stringToBytes } from '@metamask/utils';
import type { MessageParamsPersonal } from '@metamask/signature-controller';
import {
  detectPersonalMessageSIWE,
  normalizePersonalMessageData,
  normalizePersonalMessageParams,
} from './personal-message';

const ADDRESS = '0x935E73EDb9fF52E23BaC7F7e043A1ecD06d05477';

const SIWE_MESSAGE = [
  'metamask.github.io wants you to sign in with your Ethereum account:',
  ADDRESS,
  '',
  'I accept the MetaMask Terms of Service: https://community.metamask.io/tos',
  '',
  'URI: https://metamask.github.io',
  'Version: 1',
  'Chain ID: 1',
  'Nonce: 32891757',
  'Issued At: 2021-09-30T16:25:24.000Z',
].join('\n');

const SIWE_MESSAGE_HEX = bytesToHex(stringToBytes(SIWE_MESSAGE));

describe('personal-message', () => {
  describe('normalizePersonalMessageData', () => {
    it('adds the 0x prefix to unprefixed hex data', () => {
      expect(normalizePersonalMessageData('deadbeef')).toBe('0xdeadbeef');
    });

    it('returns prefixed hex data unchanged', () => {
      expect(normalizePersonalMessageData('0xDeadBeef')).toBe('0xDeadBeef');
    });

    it('normalizes an upper-case 0X prefix', () => {
      expect(normalizePersonalMessageData('0Xdeadbeef')).toBe('0xdeadbeef');
    });

    it('keeps odd-length hex data as hex', () => {
      expect(normalizePersonalMessageData('0xabc')).toBe('0xabc');
    });

    it('UTF-8 encodes plain text data', () => {
      expect(normalizePersonalMessageData(SIWE_MESSAGE)).toBe(SIWE_MESSAGE_HEX);
    });

    it('UTF-8 encodes a bare 0x prefix', () => {
      expect(normalizePersonalMessageData('0x')).toBe('0x3078');
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      ['plain text', SIWE_MESSAGE],
      ['hex digits', 'deadbeef'],
      ['emoji', 'Sign in 🦊'],
      ['a lone surrogate', 'a\uD800b'],
    ])(
      'matches the Buffer UTF-8 encoding used by the SignatureController for %s',
      (_: string, data: string) => {
        const expected = /^(0x)?[0-9a-f]+$/iu.test(data)
          ? `0x${data.replace(/^0x/iu, '')}`
          : `0x${Buffer.from(data, 'utf8').toString('hex')}`;

        expect(normalizePersonalMessageData(data)).toBe(expected);
      },
    );

    it('is idempotent', () => {
      const once = normalizePersonalMessageData(SIWE_MESSAGE);

      expect(normalizePersonalMessageData(once)).toBe(once);
    });
  });

  describe('detectPersonalMessageSIWE', () => {
    it('detects a SIWE message sent as hex', () => {
      expect(detectPersonalMessageSIWE(SIWE_MESSAGE_HEX)).toMatchObject({
        isSIWEMessage: true,
        parsedMessage: { address: ADDRESS, domain: 'metamask.github.io' },
      });
    });

    it('detects a SIWE message sent as plain text', () => {
      expect(detectPersonalMessageSIWE(SIWE_MESSAGE)).toMatchObject({
        isSIWEMessage: true,
        parsedMessage: { address: ADDRESS, domain: 'metamask.github.io' },
      });
    });

    it('does not detect SIWE in a plain text message', () => {
      expect(detectPersonalMessageSIWE('Hello, world!')).toStrictEqual({
        isSIWEMessage: false,
        parsedMessage: null,
      });
    });
  });

  describe('normalizePersonalMessageParams', () => {
    it('normalizes plain text data to hex and keeps the other params', () => {
      const messageParams = {
        from: ADDRESS,
        data: SIWE_MESSAGE,
        signatureMethod: 'personal_sign',
      } as MessageParamsPersonal;

      expect(normalizePersonalMessageParams(messageParams)).toStrictEqual({
        from: ADDRESS,
        data: SIWE_MESSAGE_HEX,
        signatureMethod: 'personal_sign',
      });
    });

    it('does not mutate the original params', () => {
      const messageParams = { from: ADDRESS, data: SIWE_MESSAGE };

      normalizePersonalMessageParams(messageParams);

      expect(messageParams.data).toBe(SIWE_MESSAGE);
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      ['empty', ''],
      ['missing', undefined],
      ['non-string', 123],
    ])('returns params with %s data unchanged', (_: string, data: unknown) => {
      const messageParams = {
        from: ADDRESS,
        data,
      } as unknown as MessageParamsPersonal;

      expect(normalizePersonalMessageParams(messageParams)).toBe(messageParams);
    });
  });
});
