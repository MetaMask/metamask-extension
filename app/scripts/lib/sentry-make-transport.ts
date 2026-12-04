import * as Sentry from '@sentry/browser';
import { getAnalyticsState } from './sentry-get-state';

type TransportOptions = Parameters<typeof Sentry.makeFetchTransport>[0];

function isServiceWorker() {
  return (
    typeof ServiceWorkerGlobalScope !== 'undefined' &&
    globalThis instanceof ServiceWorkerGlobalScope
  );
}

/**
 * Custom Sentry transport: skip network when MetaMetrics is off. Event bodies are already
 * processed in {@link rewriteReport} via `beforeSend`.
 *
 * The service worker sends without `keepalive`: Chrome refuses one past 64 KiB of in-flight
 * `keepalive` bodies, counted until each body finishes, but the SDK's guard stops counting at
 * `fetch()` resolution, so the worker's volume gets requests refused and their spans lost.
 *
 * @param options - Sentry transport options passed to {@link Sentry.makeFetchTransport}.
 */
export function makeTransport(options: TransportOptions) {
  const transportOptions = isServiceWorker()
    ? {
        ...options,
        fetchOptions: { ...options.fetchOptions, keepalive: false },
      }
    : options;

  return Sentry.makeFetchTransport(transportOptions, async (...args) => {
    const state = await getAnalyticsState();

    if (!state?.consentDecisionMade || !state.optedIn) {
      throw new Error('Network request skipped as metrics disabled');
    }

    return await fetch(...args);
  });
}
