export type SeededRandom = {
  /** Returns a number in the range [0, 1). */
  next: () => number;
  /** Returns an integer in the range [min, max], inclusive. */
  int: (min: number, max: number) => number;
  /** Returns a random hex string of the given length, without a prefix. */
  hex: (length: number) => string;
};

const MODULUS = 2147483647;
const MULTIPLIER = 48271;

// A Lehmer (MINSTD) generator: the same seed always yields the same sequence,
// so a looped test runs the same inputs every time.
export function createSeededRandom(seed: number): SeededRandom {
  // The generator's state must be in the range [1, MODULUS - 1].
  let state = (Math.abs(Math.trunc(seed)) % (MODULUS - 1)) + 1;

  const next = () => {
    state = (state * MULTIPLIER) % MODULUS;
    return (state - 1) / (MODULUS - 1);
  };

  const int = (min: number, max: number) =>
    min + Math.floor(next() * (max - min + 1));

  const hex = (length: number) =>
    Array.from({ length }, () => int(0, 15).toString(16)).join('');

  return { next, int, hex };
}
