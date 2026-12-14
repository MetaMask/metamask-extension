import type { Expect } from '../../../../shared/types/type-test-utils';
import type { IsEquivalent } from '../../../../shared/types/type-level-utils';
import type { BasicFunctionalityToken } from '../../../../shared/lib/basic-functionality-token';
import { headIpfsGateway } from './setup';

// @ts-expect-error: the URL alone is not enough, a token comes first.
headIpfsGateway('https://example.test');

// @ts-expect-error: the setting's value is not a token.
headIpfsGateway(true, 'https://example.test');

// A token parameter that becomes optional or `| undefined` fails tsc here.
type Describe_TokenParameter = [
  Expect<
    IsEquivalent<Parameters<typeof headIpfsGateway>[0], BasicFunctionalityToken>
  >,
];
