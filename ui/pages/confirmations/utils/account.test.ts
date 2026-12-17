import { InternalAccount } from '@metamask/keyring-internal-api';
import {
  isBitcoinAccountForSend,
  isEVMAccountForSend,
  isSolanaAccountForSend,
  isStellarAccountForSend,
  isXrplAccountForSend,
} from './account';

describe('Account Send Utils', () => {
  describe('isEVMAccountForSend', () => {
    it('returns false when account is null', () => {
      expect(isEVMAccountForSend(null as unknown as InternalAccount)).toBe(
        false,
      );
    });

    it('returns false when account is undefined', () => {
      expect(isEVMAccountForSend(undefined as unknown as InternalAccount)).toBe(
        false,
      );
    });

    it('returns true when account type starts with eip155:', () => {
      const account = {
        id: 'test-id',
        type: 'eip155:ethereum',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
      } as unknown as InternalAccount;
      expect(isEVMAccountForSend(account)).toBe(true);
    });

    it('returns true when account has eip155 scope', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['eip155:1', 'other:scope'],
      } as unknown as InternalAccount;
      expect(isEVMAccountForSend(account)).toBe(true);
    });

    it('returns false when account type does not start with eip155 and has no eip155 scopes', () => {
      const account = {
        id: 'test-id',
        type: 'solana:mainnet',
        address: 'solana-address',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['solana:mainnet'],
      } as unknown as InternalAccount;
      expect(isEVMAccountForSend(account)).toBe(false);
    });

    it('returns false when account has no type or scopes', () => {
      const account = {
        id: 'test-id',
        type: '',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
      } as unknown as InternalAccount;
      expect(isEVMAccountForSend(account)).toBe(false);
    });

    it('returns false when account has scopes but none start with eip155', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['solana:mainnet', 'bitcoin:mainnet'],
      } as unknown as InternalAccount;
      expect(isEVMAccountForSend(account)).toBe(false);
    });
  });

  describe('isSolanaAccountForSend', () => {
    it('returns false when account is null', () => {
      expect(isSolanaAccountForSend(null as unknown as InternalAccount)).toBe(
        false,
      );
    });

    it('returns false when account is undefined', () => {
      expect(
        isSolanaAccountForSend(undefined as unknown as InternalAccount),
      ).toBe(false);
    });

    it('returns true when account type starts with solana:', () => {
      const account = {
        id: 'test-id',
        type: 'solana:mainnet',
        address: 'solana-address',
        metadata: {},
        methods: [],
        options: {},
      } as unknown as InternalAccount;
      expect(isSolanaAccountForSend(account)).toBe(true);
    });

    it('returns true when account has solana scope', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: 'test-address',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['solana:mainnet', 'other:scope'],
      } as unknown as InternalAccount;
      expect(isSolanaAccountForSend(account)).toBe(true);
    });

    it('returns false when account type does not start with solana and has no solana scopes', () => {
      const account = {
        id: 'test-id',
        type: 'eip155:ethereum',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['eip155:1'],
      } as unknown as InternalAccount;
      expect(isSolanaAccountForSend(account)).toBe(false);
    });

    it('returns false when account has no type or scopes', () => {
      const account = {
        id: 'test-id',
        type: '',
        address: 'test-address',
        metadata: {},
        methods: [],
        options: {},
      } as unknown as InternalAccount;
      expect(isSolanaAccountForSend(account)).toBe(false);
    });

    it('returns false when account has scopes but none start with solana', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: 'test-address',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['eip155:1', 'bitcoin:mainnet'],
      } as unknown as InternalAccount;
      expect(isSolanaAccountForSend(account)).toBe(false);
    });
  });

  describe('isBitcoinAccountForSend', () => {
    it('returns false when account is null', () => {
      expect(isBitcoinAccountForSend(null as unknown as InternalAccount)).toBe(
        false,
      );
    });

    it('returns false when account is undefined', () => {
      expect(
        isBitcoinAccountForSend(undefined as unknown as InternalAccount),
      ).toBe(false);
    });

    it('returns true when account type starts with bip122:', () => {
      const account = {
        id: 'test-id',
        type: 'bip122:bitcoin',
        address: 'bitcoin-address',
        metadata: {},
        methods: [],
        options: {},
      } as unknown as InternalAccount;
      expect(isBitcoinAccountForSend(account)).toBe(true);
    });

    it('returns true when account has bip122 scope', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: 'test-address',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['bip122:bitcoin', 'other:scope'],
      } as unknown as InternalAccount;
      expect(isBitcoinAccountForSend(account)).toBe(true);
    });

    it('returns false when account type does not start with bip122 and has no bip122 scopes', () => {
      const account = {
        id: 'test-id',
        type: 'eip155:ethereum',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['eip155:1'],
      } as unknown as InternalAccount;
      expect(isBitcoinAccountForSend(account)).toBe(false);
    });

    it('returns false when account has no type or scopes', () => {
      const account = {
        id: 'test-id',
        type: '',
        address: 'test-address',
        metadata: {},
        methods: [],
        options: {},
      } as unknown as InternalAccount;
      expect(isBitcoinAccountForSend(account)).toBe(false);
    });

    it('returns false when account has scopes but none start with bip122', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: 'test-address',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['eip155:1', 'solana:mainnet'],
      } as unknown as InternalAccount;
      expect(isBitcoinAccountForSend(account)).toBe(false);
    });
  });

  describe('isStellarAccountForSend', () => {
    it('returns false when account is null', () => {
      expect(isStellarAccountForSend(null as unknown as InternalAccount)).toBe(
        false,
      );
    });

    it('returns false when account is undefined', () => {
      expect(
        isStellarAccountForSend(undefined as unknown as InternalAccount),
      ).toBe(false);
    });

    it('returns true when account type starts with stellar:', () => {
      const account = {
        id: 'test-id',
        type: 'stellar:account',
        address: 'GADDRESS',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['stellar:pubnet'],
      } as unknown as InternalAccount;
      expect(isStellarAccountForSend(account)).toBe(true);
    });

    it('returns true when account has a stellar scope', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: 'GADDRESS',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['stellar:pubnet'],
      } as unknown as InternalAccount;
      expect(isStellarAccountForSend(account)).toBe(true);
    });

    it('returns false for a non-stellar account', () => {
      const account = {
        id: 'test-id',
        type: 'eip155:eoa',
        address: '0x123',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['eip155:1'],
      } as unknown as InternalAccount;
      expect(isStellarAccountForSend(account)).toBe(false);
    });
  });

  describe('isXrplAccountForSend', () => {
    it('returns false when account is null', () => {
      expect(isXrplAccountForSend(null as unknown as InternalAccount)).toBe(
        false,
      );
    });

    it('returns false when account is undefined', () => {
      expect(
        isXrplAccountForSend(undefined as unknown as InternalAccount),
      ).toBe(false);
    });

    it('returns true when account type starts with xrpl:', () => {
      const account = {
        id: 'test-id',
        type: 'xrpl:account',
        address: 'rGADDRESS',
        metadata: {},
        methods: [],
        options: {},
        scopes: [],
      } as unknown as InternalAccount;
      expect(isXrplAccountForSend(account)).toBe(true);
    });

    it('returns true when account has an xrpl scope', () => {
      const account = {
        id: 'test-id',
        type: 'other:type',
        address: 'rGADDRESS',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['xrpl:0'],
      } as unknown as InternalAccount;
      expect(isXrplAccountForSend(account)).toBe(true);
    });

    it('returns false for a non-xrpl account', () => {
      const account = {
        id: 'test-id',
        type: 'stellar:account',
        address: 'GADDRESS',
        metadata: {},
        methods: [],
        options: {},
        scopes: ['stellar:pubnet'],
      } as unknown as InternalAccount;
      expect(isXrplAccountForSend(account)).toBe(false);
    });
  });
});
