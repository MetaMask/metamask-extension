# E2E API endpoints

The external API endpoints that E2E tests mock. Each endpoint is defined once,
in `index.ts`, with `defineApiMock`:

```ts
export const gasPrices = defineApiMock({
  id: 'gas-prices',
  method: 'GET',
  url: /^https:\/\/gas\.api\.cx\.metamask\.io\/networks\/\d+\/gasPrices(?:\?.*)?$/u,
  urlFor: ({ chainId }: { chainId: number }) =>
    `https://gas.api.cx.metamask.io/networks/${chainId}/gasPrices`,
  syncUrl: 'https://gas.api.cx.metamask.io/networks/1/gasPrices',
  body: gasPricesJson,
});
```

- `id` is the name of the endpoint's JSON fixture, `<id>.json`.
- `url` matches every request to the endpoint. `urlFor` matches one instance
  of it, such as one chain or one tx-sentinel host.
- `query` lists query parameters a request must include. mockttp drops the
  query before it tests a URL, so a regex cannot require one; every rule of the
  endpoint gets `.withQuery(query)` instead. Two definitions can share a URL
  when their queries differ, as `bridge-tokens` and `swaps-tokens` do; the one
  with the query comes first in `API_ENDPOINTS`.
- `syncUrl` is the live URL the fixture was taken from.
  `yarn test:e2e:sync-api-mocks` fetches it and aligns `<id>.json` to the
  live response's shape. `syncSkip` says why it is not fetched; POST
  endpoints never are. `syncMapPaths` marks objects whose keys are data.
- `body` is the fixture. `variants` holds responses with a different
  structure, if any.
- `build` turns the test's input into a response for endpoints whose entries
  are keyed by asset, token or account. Without it, the input is a set of
  overrides on top of `body`.
- `defaultMock` makes `mock-e2e.js` register `body` as the default response.

`API_ENDPOINTS` lists every endpoint and is the only registry. `index.test.ts`
and the sync fail when a JSON file in this folder has no definition, a
definition has no JSON file, or two definitions share an id, a URL matcher or
a sync URL.

## Using an endpoint in a spec

```ts
testSpecificMock: async (server) => [
  await gasPrices.mock(server, { FastGasPrice: '99' }, { chainId: 1 }),
],
```

Use `mock()` or `response()` as the normal path. Use `rule()` only when the
handler has to match on a query or a request body, needs a completion rule
(`.once()` and similar), or answers from a callback.

- `mock(server, input?, params?)` serves the response with the test's values
  on top of the fixture. It uses `.always()`, so it replaces the default that
  `mock-e2e.js` registers after the test's mocks.
- `response(input?)` returns the same body without registering a mock, for
  handlers that build their response in a callback.
- `mockVariant(server, name, params?)` serves a named variant.
- `rule(server, params?)` is the escape hatch: it returns the mockttp rule
  builder with the endpoint's matcher, so the URL still comes from the
  definition. See "When to use `rule()`" below.
- `mockRaw(server, json, params?)` is the escape hatch for a body that is
  neither the fixture nor a variant.
- `hasFixtureDefault` is true when `mock-e2e.js` serves the fixture `body` as
  the endpoint's default. The other endpoints that have a default in
  `mock-e2e.js` register it with `rule()` and their own handler.

`body` and `variants` are deep-frozen, so a test cannot change the default for
later tests by editing them. `response()` returns a new object.

### One `mock()` per matcher

`mock()`, `mockVariant()` and `mockRaw()` use `.always()`, and mockttp serves
the first matching rule that is not complete. A rule with `.always()` is never
complete, so the first of them for a matcher answers every request. A second
one for the same matcher on the same server would never be served, so it
throws. Put every
entry the test needs in one call, or pass them to the helper that already
registered the mock; for example, `mockPriceApi` takes `additionalSpotPrices`
for this reason.

### When to use `rule()`

Most call sites still use `rule()`: it was the way to move a hand-written URL
into the definition without changing the handler. Moving them to `mock()` or
`response()` is a follow-up.

`rule()` keeps mockttp's behaviour. A `rule()` override of an endpoint that has a
default in `mock-e2e.js` answers only the first request unless it ends in
`.always()`: after that, the default answers. Add `.always()` to any `rule()`
override that has to answer every request. A second `rule().always()` for the
same matcher is still not detected.

Every mock of an endpoint defined here goes through its definition
(`mock()`, `mockRaw()`, `mockVariant()` or `rule()`), not a URL written in the
spec, apart from `snaps/test-snap-namelookup.spec.ts` (owned by
`@MetaMask/core-platform`) and the broad `v[1-9]/spot-prices` regex of
`solana/common-solana.ts`. Left as they are because they are not defined
endpoints: the proxy matchers in `benchmarks/mocks/` that test a URL with
`includes()`, `btc/mocks/ramps.ts` (multi-environment `on-ramp-content` with
`context=browser`), and `/v1/exchange-rates/fiat` in `tron/mocks/common-tron.ts`
and `btc/mocks/price-api.ts` (different from `price-v1-exchange-rates`, which
is `/v1/exchange-rates`).

A `rule()` override that has to answer once and then leave the rest to the
default is deliberate: `gas-estimates.spec.ts` uses it for its error cases.

Overrides follow one rule: nested objects merge, arrays and scalars replace.
Entries keyed by asset, token or account start from the fixture entry's shape
with neutral values, so one asset's id or market data never lands on another.
Their input types require the identity field (`id`, `assetId`, `address`,
`accountId`, or the 4byte signature) and reject unknown keys. A spot price
`id` is the Price API slug, such as `ethereum` or `usd-coin`, never the CAIP
asset id. A balance row also requires its `balance`.

## The guard against hand-written URLs

`no-hand-written-urls.test.ts` runs with the unit tests and reads every `.ts`
and `.js` file under `test/e2e` (not this folder, `*.test.*` files, URLs built
from a constant such as `${BASE_URL}/v1/flags`, or regexes with no host such
as `/\/topAssets/u`). It looks at the string, template and regex literals that
are a URL, including regexes that start at a MetaMask host without the scheme
(`/token\.api\.cx\.metamask\.io\/tokens/u`), and drops the query before it
compares, as mockttp does. A regex that needs a query, such as
`/spot-prices\?.*solana/u`, never matches in mockttp.

- A literal that a definition matches fails with `file:line` and the
  definition to use, such as `gasPrices.mock()`. Move it to the definition. If
  that is not possible, add the endpoint to the file's entry in
  `DEFINED_ENDPOINT_EXCEPTIONS` (`{ file, reason, endpoints }`) in the test.
- A literal that points to a MetaMask API host (`*.api.cx.metamask.io`, or a
  host a definition mocks) and that no definition matches fails too. Add the
  endpoint with `defineApiMock`, or add its key to a group of
  `UNDEFINED_ENDPOINT_ALLOWLIST` with a one-line reason. The key is in the
  failure message: the URL without its query, `*` for each `${...}`, or the
  regex source for a regex literal, with `https://` in front when it starts at
  the host.
- An exception or allowlist entry that matches nothing fails, so remove it
  when its URL goes away.

`scan-hand-written-urls.ts` holds the scanner and the test checks it with
sample code.

## Variants

A different value is an override, not a new file. A variant is only for a
response with a different structure from `body`, for example an error body in
place of a status object.

## Other layouts

`test/e2e/tests/bridge/mocks/*.json` holds bridge quote scenarios in a separate
layout. Moving them here as one quote endpoint with variants is a follow-up.

Node endpoints are not defined here: Horizon, Solana and Tron RPC, and
JSON-RPC in general. Their mocks stay in each chain's `mocks/` folder (for
example `tests/stellar/mocks/` and `tests/tron/mocks/`). Those folders do use
the endpoints defined here, such as the supported-networks and spot-price
APIs, through `rule()`.
