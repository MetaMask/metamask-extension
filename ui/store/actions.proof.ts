import type { Expect } from '../../shared/types/type-test-utils';
import type { IsEquivalent } from '../../shared/types/type-level-utils';
import type { BasicFunctionalityToken } from '../../shared/lib/basic-functionality-token';
import { submitShieldClaim } from './actions';

// A token parameter that becomes optional or `| undefined` fails tsc here.
type Describe_TokenParameter = [
  Expect<
    IsEquivalent<
      Parameters<typeof submitShieldClaim>[0],
      BasicFunctionalityToken
    >
  >,
];
