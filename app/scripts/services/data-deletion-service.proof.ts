import type { Expect } from '../../../shared/types/type-test-utils';
import type { IsEquivalent } from '../../../shared/types/type-level-utils';
import type { BasicFunctionalityToken } from '../../../shared/lib/basic-functionality-token';
import type { DataDeletionService } from './data-deletion-service';

// A token parameter that becomes optional or `| undefined` fails tsc here.
type Describe_TokenParameters = [
  Expect<
    IsEquivalent<
      Parameters<DataDeletionService['createDataDeletionRegulationTask']>[0],
      BasicFunctionalityToken
    >
  >,
  Expect<
    IsEquivalent<
      Parameters<DataDeletionService['fetchDeletionRegulationStatus']>[0],
      BasicFunctionalityToken
    >
  >,
];

declare const service: DataDeletionService;

// @ts-expect-error: the analytics ID alone is not enough, a token comes first.
service.createDataDeletionRegulationTask('analytics-id');

// @ts-expect-error: the regulation ID alone is not enough, a token comes first.
service.fetchDeletionRegulationStatus('regulation-id');
