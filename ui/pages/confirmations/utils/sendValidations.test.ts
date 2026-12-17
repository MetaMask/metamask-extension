// Unicode confusables is not typed
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { confusables } from 'unicode-confusables';

import {
  isSolanaAddress,
  isStellarAddress,
  isXrplAddress,
} from '../../../../shared/lib/multichain/accounts';

import {
  findConfusablesInRecipient,
  validateBtcAddress,
  validateEvmHexAddress,
  validateSolanaAddress,
  validateStellarAddress,
  validateXrplAddress,
} from './sendValidations';

jest.mock('unicode-confusables');
jest.mock('../../../../shared/lib/multichain/accounts');

const mockIsSolanaAddress = jest.mocked(isSolanaAddress);
const mockIsStellarAddress = jest.mocked(isStellarAddress);
const mockIsXrplAddress = jest.mocked(isXrplAddress);

describe('SendValidations', () => {
  describe('findConfusablesInRecipient', () => {
    const mockConfusables = jest.mocked(confusables);

    beforeEach(() => {
      jest.clearAllMocks();
      mockConfusables.mockReturnValue([]);
    });

    it('returns successful validation when no confusables found', async () => {
      const result = await findConfusablesInRecipient('example.eth');

      expect(result).toEqual({});
    });

    it('returns warning when confusable characters found', async () => {
      mockConfusables.mockReturnValue([
        { point: 'а', similarTo: 'a' },
        { point: 'е', similarTo: 'e' },
      ]);

      const result = await findConfusablesInRecipient('exаmple.eth');

      expect(result).toEqual({
        confusableCharacters: [
          { point: 'а', similarTo: 'a' },
          { point: 'е', similarTo: 'e' },
        ],
      });
    });

    it('handles zero-width confusable characters', async () => {
      mockConfusables.mockReturnValue([
        { point: '‌', similarTo: '' },
        { point: 'a', similarTo: 'a' },
      ]);

      const result = await findConfusablesInRecipient('exa‌mple.eth');

      expect(result).toEqual({
        error: 'invalidAddress',
        warning: 'confusableZeroWidthUnicode',
      });
    });

    it('filters out duplicate confusable points', async () => {
      mockConfusables.mockReturnValue([
        { point: 'а', similarTo: 'a' },
        { point: 'а', similarTo: 'a' },
        { point: 'е', similarTo: 'e' },
      ]);

      const result = await findConfusablesInRecipient('exаmple.eth');

      expect(result.confusableCharacters).toEqual([
        { point: 'а', similarTo: 'a' },
        { point: 'е', similarTo: 'e' },
      ]);
    });

    it('filters out confusable characters with undefined similarTo', async () => {
      mockConfusables.mockReturnValue([
        { point: 'а', similarTo: 'a' },
        { point: 'х', similarTo: undefined },
        { point: 'е', similarTo: 'e' },
      ]);

      const result = await findConfusablesInRecipient('exаmple.eth');

      expect(result.confusableCharacters).toEqual([
        { point: 'а', similarTo: 'a' },
        { point: 'е', similarTo: 'e' },
      ]);
    });
  });

  describe('validateEvmHexAddress', () => {
    it('validates valid hex address successfully', () => {
      expect(
        validateEvmHexAddress('0x1234567890123456789012345678901234567890'),
      ).toEqual({});
    });

    it('rejects burn address', () => {
      expect(
        validateEvmHexAddress('0x0000000000000000000000000000000000000000'),
      ).toEqual({
        error: 'invalidAddress',
      });
    });

    it('rejects when sending to the same asset contract address', () => {
      expect(
        validateEvmHexAddress(
          '0x1234567890123456789012345678901234567890',
          '0x1234567890123456789012345678901234567890',
        ),
      ).toEqual({
        error: 'contractAddressError',
      });
    });
  });

  describe('validateSolanaRecipient', () => {
    beforeEach(() => {
      mockIsSolanaAddress.mockReturnValue(true);
    });

    it('returns error for burn addresses', async () => {
      const burnAddress = '1nc1nerator11111111111111111111111111111111';
      expect(validateSolanaAddress(burnAddress)).toEqual({
        error: 'invalidAddress',
      });
    });

    it('returns error for another burn address', async () => {
      const burnAddress = 'So11111111111111111111111111111111111111112';
      expect(validateSolanaAddress(burnAddress)).toEqual({
        error: 'invalidAddress',
      });
    });

    it('returns success for valid Solana address', async () => {
      const validAddress = 'H8UekPGwePSmQ3ttuYGPU1sxKnk7K3SR4VBGp5dAEwQs';
      expect(validateSolanaAddress(validAddress)).toEqual({});
    });

    it('returns error for invalid Solana address', async () => {
      mockIsSolanaAddress.mockReturnValue(false);

      const invalidAddress = 'invalid-address';
      expect(validateSolanaAddress(invalidAddress)).toEqual({
        error: 'invalidAddress',
      });
    });
  });

  describe('validateBtcAddress', () => {
    it('returns error for invalid Bitcoin address', async () => {
      const invalidAddress = 'invalid-address';
      expect(validateBtcAddress(invalidAddress)).toEqual({
        error: 'invalidAddress',
      });
    });
  });

  describe('validateStellarAddress', () => {
    beforeEach(() => {
      mockIsStellarAddress.mockReturnValue(true);
    });

    it('returns success for valid Stellar account id format', () => {
      const validAddress = `G${'A'.repeat(55)}`;
      expect(validateStellarAddress(validAddress)).toEqual({});
    });

    it('returns error for invalid Stellar address', () => {
      mockIsStellarAddress.mockReturnValue(false);

      expect(validateStellarAddress('not-a-stellar-address')).toEqual({
        error: 'invalidAddress',
      });
    });
  });

  describe('validateXrplAddress', () => {
    beforeEach(() => {
      mockIsXrplAddress.mockReturnValue(true);
    });

    it('returns success for valid XRP Ledger classic address', () => {
      const validAddress = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
      expect(validateXrplAddress(validAddress)).toEqual({});
    });

    it('returns error for invalid XRP Ledger address', () => {
      mockIsXrplAddress.mockReturnValue(false);

      expect(validateXrplAddress('not-a-xrpl-address')).toEqual({
        error: 'invalidAddress',
      });
    });
  });
});
