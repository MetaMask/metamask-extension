import * as Sentry from '@sentry/browser';
import {
  expectNested,
  type SpanWindow,
} from '../../test/e2e/helpers/span-nesting';
import { getEnvironmentType } from './environment-type';
import { trace, trackDocumentRouteTrace, TraceName } from './trace';

jest.mock('./environment-type', () => ({
  ...jest.requireActual('./environment-type'),
  getEnvironmentType: jest.fn(),
}));

// Real SDK, not mocks: `browserTracingIntegration` starts the pageload, starts
// a navigation on `history.pushState`, and keeps each route's trace id and
// sampling decision on the scope until the next navigation, as it does in the
// extension's UI documents.
describe('trace with no caller in a UI document (real SDK)', () => {
  const NO_CALLER = TraceName.AccountList;

  let tracesSampler: jest.Mock;

  beforeAll(() => {
    const perf = globalThis.performance as unknown as Record<string, unknown>;
    perf.getEntriesByType ??= () => [];
    perf.getEntries ??= () => [];
    (globalThis as { sentry?: unknown }).sentry = Sentry;
  });

  // jsdom's default URL resolves to the background, so name a UI document.
  beforeEach(() => {
    const { getEnvironmentType: actual } =
      jest.requireActual('./environment-type');
    jest
      .mocked(getEnvironmentType)
      .mockImplementation(() => actual('chrome-extension://id/home.html'));
  });

  // Starts a client drawing route spans and the no-caller trace at these rates.
  function startDocument(rates: { route: number; noCaller: number }) {
    // Inherits a parent decision, as `createTracesSampler` does for a name
    // without an override.
    tracesSampler = jest.fn(
      ({ name, parentSampled }: { name: string; parentSampled?: boolean }) => {
        if (typeof parentSampled === 'boolean') {
          return parentSampled ? 1 : 0;
        }
        return name === NO_CALLER ? rates.noCaller : rates.route;
      },
    );
    const client = new Sentry.BrowserClient({
      dsn: 'https://public@example.ingest.sentry.io/1',
      transport: () => ({
        send: () => Promise.resolve({}),
        flush: () => Promise.resolve(true),
      }),
      stackParser: Sentry.defaultStackParser,
      tracesSampler,
      integrations: [Sentry.browserTracingIntegration()],
    });
    Sentry.getCurrentScope().setClient(client);
    client.init();
    trackDocumentRouteTrace(client);

    const pageload = Sentry.getActiveSpan() as Sentry.Span;
    expect(Sentry.spanToJSON(pageload).op).toBe('pageload');
    return pageload;
  }

  function scopeTraceId() {
    return Sentry.getCurrentScope().getPropagationContext().traceId;
  }

  function noCallerTrace() {
    tracesSampler.mockClear();
    return trace({ name: NO_CALLER }, (span) => ({
      traceId: (span as Sentry.Span).spanContext().traceId,
      recording: (span as Sentry.Span).isRecording(),
    }));
  }

  function expectOwnDraw() {
    expect(tracesSampler).toHaveBeenCalledWith(
      expect.objectContaining({ name: NO_CALLER, parentSampled: undefined }),
    );
  }

  it('starts a new trace while the pageload is running', () => {
    const pageload = startDocument({ route: 1, noCaller: 0 });

    const result = noCallerTrace();

    expect(result.traceId).not.toBe(pageload.spanContext().traceId);
    expectOwnDraw();
    expect(result.recording).toBe(false);
  });

  // @ts-expect-error This function is missing from the Mocha type definitions
  it.each([
    ['unsampled', 0],
    ['sampled', 1],
  ])(
    'starts a new trace drawn at its own rate after a %s pageload ends',
    (_label: string, routeRate: number) => {
      const noCallerRate = 1 - routeRate;
      const pageload = startDocument({
        route: routeRate,
        noCaller: noCallerRate,
      });
      pageload.end();
      expect(scopeTraceId()).toBe(pageload.spanContext().traceId);

      const result = noCallerTrace();

      expect(result.traceId).not.toBe(pageload.spanContext().traceId);
      expectOwnDraw();
      expect(result.recording).toBe(noCallerRate === 1);
    },
  );

  it('starts a new trace on the route of an in-app navigation', () => {
    const pageload = startDocument({ route: 0, noCaller: 1 });
    pageload.end();

    globalThis.history.pushState({}, '', '#/send');
    const navigation = Sentry.getActiveSpan() as Sentry.Span;
    expect(Sentry.spanToJSON(navigation).op).toBe('navigation');
    navigation.end();
    // The SDK moves the scope to a new trace on navigation.
    expect(scopeTraceId()).toBe(navigation.spanContext().traceId);
    expect(scopeTraceId()).not.toBe(pageload.spanContext().traceId);

    const result = noCallerTrace();

    expect(result.traceId).not.toBe(navigation.spanContext().traceId);
    expectOwnDraw();
    expect(result.recording).toBe(true);
  });

  it('keeps a no-caller trace inside a rooted operation on that operation', () => {
    const pageload = startDocument({ route: 0, noCaller: 1 });
    pageload.end();

    const result = trace(
      { name: TraceName.AccountOverviewAssetListTab, root: true },
      (op) => ({
        opTraceId: (op as Sentry.Span).spanContext().traceId,
        ...noCallerTrace(),
      }),
    );

    expect(result.traceId).toBe(result.opTraceId);
    expect(result.traceId).not.toBe(pageload.spanContext().traceId);
  });

  it('nests a trace with a resolved parent under that parent', () => {
    // A sampled operation, so its child records a parent span id.
    const pageload = startDocument({ route: 1, noCaller: 1 });
    pageload.end();

    const result = trace(
      { name: TraceName.AccountOverviewAssetListTab, root: true },
      (op) =>
        trace(
          { name: NO_CALLER, parentContext: op as Sentry.Span },
          (child) => ({
            opSpanId: (op as Sentry.Span).spanContext().spanId,
            opTraceId: (op as Sentry.Span).spanContext().traceId,
            traceId: (child as Sentry.Span).spanContext().traceId,
            childSpan: child as Sentry.Span,
            opSpan: op as Sentry.Span,
          }),
        ),
    );

    expect(result.traceId).toBe(result.opTraceId);
    // Serialized once both spans have ended, so their windows are bounded.
    const childJson = Sentry.spanToJSON(result.childSpan);
    expect(childJson.parent_span_id).toBe(result.opSpanId);
    expectNested(
      childJson as SpanWindow,
      Sentry.spanToJSON(result.opSpan) as SpanWindow,
    );
  });

  describe('with a declared parentContext', () => {
    // Earlier cases leave a running span on the scope, which would parent this
    // case's pageload and keep it from being the route trace.
    beforeEach(() => {
      Sentry.getCurrentScope().clear();
    });

    // The shape `serializeTraceContext` writes, which crosses process
    // boundaries; the underscore names are that contract.
    function serialized(name: string, id?: string, traceparent?: string) {
      return {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        _name: name,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        ...(id && { _id: id }),
        ...(traceparent && { traceparent }),
      };
    }

    function childTrace(parentContext: unknown) {
      return trace(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        { name: NO_CALLER, parentContext: parentContext as any },
        (span) => (span as Sentry.Span).spanContext().traceId,
      );
    }

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      ['null', null],
      ['an ended serialized context', serialized('Ended Trace', 'gone')],
    ])(
      'starts a new trace when the parent does not resolve (%s)',
      (_label: string, parentContext: unknown) => {
        const pageload = startDocument({ route: 0, noCaller: 1 });
        pageload.end();
        expect(scopeTraceId()).toBe(pageload.spanContext().traceId);

        expect(childTrace(parentContext)).not.toBe(
          pageload.spanContext().traceId,
        );
      },
    );

    it('nests under the running route when the parent does not resolve', () => {
      const pageload = startDocument({ route: 1, noCaller: 1 });

      const result = trace(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        { name: NO_CALLER, parentContext: null as any },
        (span) => ({
          traceId: (span as Sentry.Span).spanContext().traceId,
          parentSpanId: Sentry.spanToJSON(span as Sentry.Span).parent_span_id,
        }),
      );

      expect(result.traceId).toBe(pageload.spanContext().traceId);
      expect(result.parentSpanId).toBe(pageload.spanContext().spanId);
    });

    it('nests under a parent that resolves', () => {
      const pageload = startDocument({ route: 0, noCaller: 1 });
      pageload.end();
      const parent = trace({ name: TraceName.Middleware, root: true });

      const childTraceId = childTrace(serialized(TraceName.Middleware));

      expect(childTraceId).toBe((parent as Sentry.Span).spanContext().traceId);
      expect(childTraceId).not.toBe(pageload.spanContext().traceId);
    });

    it('continues the trace of an unresolved context that keeps its traceparent', () => {
      const pageload = startDocument({ route: 0, noCaller: 1 });
      pageload.end();
      const traceId = 'a'.repeat(32);

      expect(
        childTrace(
          serialized(
            'Ended Trace',
            undefined,
            `00-${traceId}-${'b'.repeat(16)}-01`,
          ),
        ),
      ).toBe(traceId);
    });
  });
});
