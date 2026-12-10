import { checkHyperliquidHasReferralCode } from './referral-api-check';

// @ts-expect-error: the address alone is not enough, a token comes first.
checkHyperliquidHasReferralCode('0x0');

// @ts-expect-error: the setting's value is not a token.
checkHyperliquidHasReferralCode(true, '0x0');
