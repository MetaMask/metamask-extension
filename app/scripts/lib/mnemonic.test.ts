import { convertMnemonicToWordlistIndices } from './mnemonic';

describe('convertMnemonicToWordlistIndices', () => {
  it('encodes each word as its 16-bit index in the English wordlist', () => {
    const mnemonic = Buffer.from('abandon ability zoo', 'utf8');

    const result = convertMnemonicToWordlistIndices(mnemonic);

    expect(result).toStrictEqual(
      new Uint8Array(new Uint16Array([0, 1, 2047]).buffer),
    );
  });
});
