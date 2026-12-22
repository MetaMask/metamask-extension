import {
  MONEY_REFERRAL_CODE_MIN_LENGTH,
  normalizeMoneyReferralCode,
} from '#shared/lib/money-referral-code';

/**
 * Reads a referral without turning malformed or ambiguous input into a code.
 *
 * @param params - Parameters from the original deep link.
 * @returns The normalized code, or null when absent or invalid.
 */
export function getReferralCode(params: URLSearchParams): string | null {
  const values = params.getAll('ref');
  // Hyphens are cosmetic: the backend looks codes up without them.
  const code =
    values.length === 1
      ? values[0].trim().toUpperCase().replaceAll('-', '')
      : '';
  return code.length >= MONEY_REFERRAL_CODE_MIN_LENGTH &&
    normalizeMoneyReferralCode(code) === code
    ? code
    : null;
}

/** Copies only a valid referral into the destination, preserving an existing code. */
export function addReferralCode(
  target: URLSearchParams,
  source: URLSearchParams,
): void {
  const code = getReferralCode(source);
  if (code && !target.has('ref')) {
    target.set('ref', code);
  }
}

/**
 * Adds the referral to a document or mobile link unless its route already owns it.
 *
 * @param destinationUrl - An extension URL or the mobile URL to encode.
 * @param params - Parameters carrying the referral.
 * @param referralTarget - QR destinations use the hash route instead of the document.
 * @returns The destination without replacing an existing referral.
 */
export function withReferralCode(
  destinationUrl: string,
  params: URLSearchParams,
  referralTarget?: 'route',
): string {
  if (referralTarget === 'route' || !params.has('ref')) {
    return destinationUrl;
  }
  const url = new URL(destinationUrl);
  addReferralCode(url.searchParams, params);
  return url.toString();
}
