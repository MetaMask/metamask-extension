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

/**
 * Adds a validated referral to the document query or the final mobile URL.
 *
 * @param destinationUrl - An extension URL or the mobile URL to encode.
 * @param params - Parameters carrying the referral.
 * @param referralTarget - Route-owned referrals are already in the hash query.
 * @returns The destination without replacing an existing referral.
 */
export function withReferralCode(
  destinationUrl: string,
  params: URLSearchParams,
  referralTarget?: 'route',
): string {
  if (referralTarget === 'route') {
    return destinationUrl;
  }
  const code = getReferralCode(params);
  if (!code) {
    return destinationUrl;
  }
  const url = new URL(destinationUrl);
  if (url.searchParams.has('ref')) {
    return destinationUrl;
  }
  url.searchParams.set('ref', code);
  return url.toString();
}
