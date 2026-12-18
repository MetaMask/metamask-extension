import type { Expect } from '../types/type-test-utils';
import type { IsEquivalent } from '../types/type-level-utils';
import {
  gateOnBasicFunctionality,
  getBasicFunctionalityToken,
  type BasicFunctionalityToken,
  type WithGatedCallbacks,
} from './basic-functionality-token';
import { EXTERNAL_SERVICE_CLIENTS } from './external-service-clients';

/**
 * Each `@ts-expect-error` marks a call tsc must reject. If tsc ever accepts
 * one, the directive becomes unused and this file fails tsc.
 */

declare function startRequest(token: BasicFunctionalityToken): void;

// @ts-expect-error: the token is a required argument.
startRequest();

// @ts-expect-error: the setting's value is not a token.
startRequest(true);

// @ts-expect-error: an object literal cannot forge the unique-symbol brand.
startRequest({});

const maybeToken = getBasicFunctionalityToken({ useExternalServices: true });

// @ts-expect-error: the producer yields `undefined` while the setting is off.
startRequest(maybeToken);

const takesFlag = (flag: boolean) => flag;

// @ts-expect-error: the gated function must accept a token.
gateOnBasicFunctionality(() => undefined, takesFlag, false);

type ControllerOptions = { assertOptedIn: () => boolean; interval: number };

declare function constructController(
  options: WithGatedCallbacks<ControllerOptions, 'assertOptedIn'>,
): void;

constructController({
  assertOptedIn: gateOnBasicFunctionality(
    () => undefined,
    () => true,
    false,
  ),
  interval: 1,
});

constructController({
  // @ts-expect-error: the callback must come from gateOnBasicFunctionality.
  assertOptedIn: () => true,
  interval: 1,
});

type Describe_Producer = [
  Expect<
    IsEquivalent<
      ReturnType<typeof getBasicFunctionalityToken>,
      BasicFunctionalityToken | undefined
    >
  >,
];

type Clients = typeof EXTERNAL_SERVICE_CLIENTS;

type MigratedClientPath = keyof {
  [Path in keyof Clients as Clients[Path]['state'] extends 'migrated'
    ? Path
    : never]: true;
};

// Moving a client between states, in either direction, fails tsc here until
// this list matches `EXTERNAL_SERVICE_CLIENTS`.
type Describe_MigratedClients = [
  Expect<
    IsEquivalent<
      MigratedClientPath,
      | 'app/scripts/messenger-client-init/snaps/snap-controller-init.ts'
      | 'app/scripts/messenger-client-init/profile-metrics-controller-init.ts'
      | 'ui/hooks/useCarouselManagement/fetchCarouselSlidesFromContentful.ts'
      | 'ui/components/ui/survey-toast/survey-toast.tsx'
      | 'ui/components/multichain/networks-form/use-safe-chains.ts'
      | 'app/scripts/lib/defi-referrals/referral-api-check.ts'
      | 'app/scripts/services/data-deletion-service.ts'
      | 'app/scripts/lib/ens-ipfs/setup.ts'
      | 'ui/store/actions.ts'
    >
  >,
];
