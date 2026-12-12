import type { Expect } from '../../../../shared/types/type-test-utils';
import type { IsEquivalent } from '../../../../shared/types/type-level-utils';
import type { BasicFunctionalityToken } from '../../../../shared/lib/basic-functionality-token';
import { fetchSurveys } from './survey-toast';

// A token parameter that becomes optional or `| undefined` fails tsc here.
type Describe_TokenParameter = [
  Expect<
    IsEquivalent<Parameters<typeof fetchSurveys>[0], BasicFunctionalityToken>
  >,
];
