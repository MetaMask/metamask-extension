import type { Expect } from '../../../../shared/types/type-test-utils';
import type { IsEquivalent } from '../../../../shared/types/type-level-utils';
import type { BasicFunctionalityToken } from '../../../../shared/lib/basic-functionality-token';
import { checkHyperliquidHasReferralCode } from './referral-api-check';

// @ts-expect-error: the address alone is not enough, a token comes first.
checkHyperliquidHasReferralCode('0x0');

// @ts-expect-error: the setting's value is not a token.
checkHyperliquidHasReferralCode(true, '0x0');

// A token parameter that becomes optional or `| undefined` fails tsc here.
type Describe_TokenParameter = [
  Expect<
    IsEquivalent<
      Parameters<typeof checkHyperliquidHasReferralCode>[0],
      BasicFunctionalityToken
    >
  >,
];
