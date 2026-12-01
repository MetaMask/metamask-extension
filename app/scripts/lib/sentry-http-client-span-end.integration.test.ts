import * as Sentry from '@sentry/browser';
import { consensysTracePropagationIntegration } from './sentry-trace-propagation';
import { shouldCreateSpanForRequestUnderParent } from './setupSentry';

const BACKEND_URL = 'https://client-config.api.cx.metamask.io/v1/flags';

// With streaming on, the SDK holds a request span open for up to this long
// waiting for the resource timing entry, which jsdom never emits.
const HTTP_TIMING_FALLBACK_MS = 300;

// Sentry span-payload keys, not ours.
/* eslint-disable @typescript-eslint/naming-convention */
type SentSpan = { name: string; span_id: string };
/* eslint-enable @typescript-eslint/naming-convention */
type SentEnvelope = [unknown, [{ type: string }, unknown][]];

// One `Sentry.init` for the whole file: the SDK's fetch handlers outlive
// `Sentry.close()`, so a second init would run two of them on every request
// and name a span that only the first of them knows.
describe('http.client span end (integration with the trace propagation integration)', () => {
  it('ends the span a request named in `traceparent` when its response lands with no active span, and creates none for a request that started with none', async () => {
    const envelopes: SentEnvelope[] = [];
    const traceparents: (string | null)[] = [];
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let gated = false;
    const originalFetch = globalThis.fetch;
    // Installed before `Sentry.init`: the SDK wraps `fetch` only once.
    globalThis.fetch = jest.fn(async (_input, init?: RequestInit) => {
      traceparents.push(new Headers(init?.headers).get('traceparent'));
      if (gated) {
        await gate;
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    // The SDK refuses to init inside a browser extension unless it detects
    // NW.js; same bypass as `sentry-http-client-spans.integration.test.ts`.
    (globalThis as typeof globalThis & { nw?: object }).nw = {};
    performance.getEntriesByType ??= () => [];

    Sentry.init({
      dsn: 'https://public@example.ingest.sentry.io/1',
      transport: () => ({
        send: async (envelope) => {
          envelopes.push(envelope as SentEnvelope);
          return {};
        },
        flush: async () => true,
      }),
      tracesSampleRate: 1,
      traceLifecycle: 'stream',
      tracePropagationTargets: [/\.api\.cx\.metamask\.io/u],
      propagateTraceparent: true,
      integrations: [
        Sentry.spanStreamingIntegration(),
        Sentry.browserTracingIntegration({
          instrumentPageLoad: false,
          instrumentNavigation: false,
          shouldCreateSpanForRequest: shouldCreateSpanForRequestUnderParent,
        }),
        consensysTracePropagationIntegration({ log: () => undefined }),
      ],
    });

    // Started with no active span: no span, whenever it resolves.
    await fetch(BACKEND_URL);

    // Started under a span that has ended by the time the response lands.
    gated = true;
    let response: Promise<Response> | undefined;
    await Sentry.startSpan({ name: 'Root', op: 'test' }, () => {
      response = fetch(BACKEND_URL);
    });
    expect(Sentry.getActiveSpan()).toBeUndefined();
    release();
    await response;

    await new Promise((resolve) =>
      setTimeout(resolve, HTTP_TIMING_FALLBACK_MS + 100),
    );
    await Sentry.flush();
    await Sentry.close();
    globalThis.fetch = originalFetch;

    const httpSpans = envelopes
      .flatMap(([, items]) => items)
      .filter(([header]) => header.type === 'span')
      .flatMap(([, payload]) => (payload as { items: SentSpan[] }).items)
      .filter((span) => span.name.startsWith('GET '));
    expect(traceparents[0]).toBeNull();
    const [, , parentId] = (traceparents[1] as string).split('-');
    expect(httpSpans.map((span) => span.span_id)).toStrictEqual([parentId]);
  });
});
