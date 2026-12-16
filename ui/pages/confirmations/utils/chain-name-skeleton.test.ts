import { getChainNameSkeleton } from './chain-name-skeleton';

describe('getChainNameSkeleton', () => {
  it('gives the same skeleton for a name and its Cyrillic lookalike', () => {
    expect(getChainNameSkeleton('Еthеreum')).toBe(
      getChainNameSkeleton('Ethereum'),
    );
  });

  it('gives the same skeleton for "m" and "rn", which look alike', () => {
    expect(getChainNameSkeleton('Ethereurn')).toBe(
      getChainNameSkeleton('Ethereum'),
    );
  });

  it('gives the same skeleton for capital "I" in place of lowercase "l"', () => {
    expect(getChainNameSkeleton('PoIygon')).toBe(
      getChainNameSkeleton('Polygon'),
    );
  });

  it('gives the same skeleton for names that differ only in case', () => {
    expect(getChainNameSkeleton('ETHEREUM')).toBe(
      getChainNameSkeleton('ethereum'),
    );
  });

  it('gives different skeletons for unrelated names', () => {
    expect(getChainNameSkeleton('Polygon')).not.toBe(
      getChainNameSkeleton('Ethereum'),
    );
  });
});
