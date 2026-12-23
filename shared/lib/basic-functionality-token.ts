// Type-level only: a token comes from `getBasicFunctionalityToken` or from a
// cast, which lint rejects outside this file and tests.
declare const basicFunctionalityBrand: unique symbol;

/**
 * Proof that Basic Functionality (`useExternalServices`) was on when the token
 * was minted. Tokens must not be stored across requests: the setting can be
 * turned off at any time, so each request path obtains a fresh one.
 */
export type BasicFunctionalityToken = Readonly<{
  [basicFunctionalityBrand]: true;
}>;

/**
 * The single instance. Having one frozen value keeps token identity stable, so
 * memoized selectors and effect dependencies do not churn.
 */
const BASIC_FUNCTIONALITY_TOKEN = Object.freeze(
  {},
) as unknown as BasicFunctionalityToken;

/**
 * The only producer of the token. Anything but `true`, `undefined` included,
 * yields none, so a request path fails closed.
 */
export function getBasicFunctionalityToken(preferences: {
  useExternalServices?: boolean;
}): BasicFunctionalityToken | undefined {
  return preferences.useExternalServices === true
    ? BASIC_FUNCTIONALITY_TOKEN
    : undefined;
}

// Type-level only, like the token's brand: only `gateOnBasicFunctionality`
// returns a callback carrying it, and lint rejects a cast to it elsewhere.
declare const gatedCallbackBrand: unique symbol;

/**
 * A zero-argument callback built by `gateOnBasicFunctionality`, so it returns
 * the off value whenever Basic Functionality is off.
 */
export type GatedOnBasicFunctionality<Result> = (() => Result) &
  Readonly<{ [gatedCallbackBrand]: true }>;

/**
 * A core controller's options with each callback in `Keys` required to come
 * from `gateOnBasicFunctionality`. Apply it with `satisfies` at the init site.
 */
export type WithGatedCallbacks<Options, Keys extends keyof Options> = Omit<
  Options,
  Keys
> & {
  [Key in Keys]: Options[Key] extends () => infer Result
    ? GatedOnBasicFunctionality<Result>
    : never;
};

/**
 * For core controllers that take a zero-argument callback. Reads the token at
 * call time, since the setting can change after the controller is built.
 */
export function gateOnBasicFunctionality<Result>(
  readToken: () => BasicFunctionalityToken | undefined,
  run: (token: BasicFunctionalityToken) => Result,
  whenOff: Result,
): GatedOnBasicFunctionality<Result> {
  const gated = () => {
    const token = readToken();
    return token === undefined ? whenOff : run(token);
  };
  return gated as GatedOnBasicFunctionality<Result>;
}
