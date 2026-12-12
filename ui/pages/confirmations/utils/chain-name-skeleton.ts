// Unicode confusables is not typed
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { rectifyConfusion } from 'unicode-confusables';

/**
 * Returns the UTS #39 skeleton of a chain name: lowercased, with each
 * confusable character replaced by the character it resembles. Two names that
 * look alike (for example "Ethereum" and "Еthеreum" with Cyrillic letters)
 * have the same skeleton.
 *
 * @param name - The chain name to reduce.
 * @returns The skeleton of `name`.
 */
export function getChainNameSkeleton(name: string): string {
  // Map before lowercasing so capital "I" (which looks like "l") is caught, then
  // map again so lowercase lookalikes such as "m" (which looks like "rn") are too.
  return rectifyConfusion(rectifyConfusion(name).toLowerCase());
}
