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
 * In the service worker, requests are sent without `keepalive`: Chrome rejects a share of
 * the service worker's `keepalive` requests with `TypeError: Failed to fetch`, under the
 * 64 KiB in-flight limit, and the SDK does not retry them, so the spans they carry are lost.
 * Pages keep the SDK's default, so a request can outlive a closing popup or side panel.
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
