import { createModuleLogger } from '@metamask/utils';
import {
  addBreadcrumb,
  browserSessionIntegration,
  browserTracingIntegration,
  captureException,
  captureFeedback,
  captureMessage,
  continueTrace,
  dedupeIntegration,
  extraErrorDataIntegration,
  getActiveSpan,
  getClient,
  getCurrentScope,
  getRootSpan,
  getSpanDescendants,
  init,
  lastEventId,
  registerSpanErrorInstrumentation,
  setContext,
  setMeasurement,
  setTag,
  startInactiveSpan,
  startNewTrace,
  startSpan,
  startSpanManual,
  userTimingIntegration,
  withActiveSpan,
  withIsolationScope,
  withScope,
} from '@sentry/browser';
import { debug as sentrySdkLogger, type StartSpanOptions } from '@sentry/core';
import type {
  Breadcrumb,
  ErrorEvent as SentryErrorEvent,
  Event as SentryEvent,
  TransactionEvent,
} from '@sentry/core';
import { cloneDeep, escapeRegExp } from 'lodash';
import browser from 'webextension-polyfill';
import { BROWSER_SHUTTING_DOWN_ERROR } from '../../../shared/constants/errors';
import { sentryLogger as log } from '../../../shared/lib/sentry';
import { isManifestV3 } from '../../../shared/lib/mv3.utils';
import { getManifestFlags } from '../../../shared/lib/manifestFlags';
import { getSentryRelease } from '../../../shared/lib/sentry-release';
import { applySentryRemoteRates } from '../../../shared/lib/sentry-remote-rates';
import {
  trackDocumentRouteTrace,
  trackBackgroundPageload,
} from '../../../shared/lib/trace';
import extractEthjsErrorMessage from './extractEthjsErrorMessage';
import { metaMetricsIntegration } from './sentry-metametrics';
import {
  BACKEND_TRACE_PROPAGATION_TARGETS,
  consensysTracePropagationIntegration,
  isClaimedRequest,
} from './sentry-trace-propagation';
import {
  getAnalyticsState,
  getAnalyticsStateFromAppState,
  getState,
} from './sentry-get-state';
import { makeTransport } from './sentry-make-transport';
import { getInstallType, initInstallType } from './install-type';
import { createTracesSampler } from './sentry-traces-sampler';

const internalLog = createModuleLogger(log, 'internal');

type SentryClientOptions = NonNullable<Parameters<typeof init>[0]>;
type BeforeBreadcrumbHandler = NonNullable<
  SentryClientOptions['beforeBreadcrumb']
>;
type RewriteErrorMessage = (errorMessage: string) => string;

export const sentryDataCollection: SentryClientOptions['dataCollection'] = {
  cookies: false,
  databaseQueryData: false,
  frameContextLines: 7,
  genAI: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
  httpBodies: [],
  mcp: { inputs: false, outputs: false },
  httpHeaders: {
    request: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
    response: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
  },
  queues: false,
  stackFrameVariables: true,
  urlQueryParams: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
  userInfo: false,
};

type SentrySpanLike = {
  op?: string;
  description?: string;
  name?: string;
};

type SentryStackFrame = {
  filename?: string;
};

type SentryExceptionValue = {
  value?: string;
  stacktrace?: {
    frames?: SentryStackFrame[];
  };
};

type SentryBreadcrumb = Breadcrumb & {
  category?: string;
  data?: Record<string, unknown>;
  message?: string;
};

type SentryReport = Omit<
  SentryEvent,
  | 'breadcrumbs'
  | 'contexts'
  | 'exception'
  | 'extra'
  | 'request'
  | 'spans'
  | 'tags'
> & {
  breadcrumbs?: SentryBreadcrumb[];
  contexts?: Record<string, unknown>;
  exception?: {
    values?: SentryExceptionValue[];
  };
  extra?: Record<string, unknown>;
  request?: {
    url?: string;
  };
  spans?: SentrySpanLike[];
  tags?: Record<string, string>;
};

/* eslint-disable prefer-destructuring */
// Destructuring breaks the inlining of the environment variables
const METAMASK_BUILD_TYPE: string | undefined = process.env.METAMASK_BUILD_TYPE;
const METAMASK_DEBUG: string | undefined = process.env.METAMASK_DEBUG;
const METAMASK_ENVIRONMENT: string | undefined =
  process.env.METAMASK_ENVIRONMENT;
const RELEASE = getSentryRelease(
  METAMASK_ENVIRONMENT ?? '',
  process.env.METAMASK_VERSION ?? '',
);
const SENTRY_DSN: string | undefined = process.env.SENTRY_DSN;
const SENTRY_DSN_DEV: string | undefined = process.env.SENTRY_DSN_DEV;
const SENTRY_DSN_PERFORMANCE: string | undefined =
  process.env.SENTRY_DSN_PERFORMANCE;
const SENTRY_DISTRIBUTED_TRACING_ENABLED =
  !process.env.SENTRY_DISTRIBUTED_TRACING_DISABLED;
/* eslint-enable prefer-destructuring */

// This is a fake DSN that can be used to test Sentry without sending data to the real Sentry server.
const SENTRY_DSN_FAKE = 'https://fake@sentry.io/0000000';

export const ERROR_URL_ALLOWLIST: Record<string, string> = {
  CRYPTOCOMPARE: 'cryptocompare.com',
  COINGECKO: 'coingecko.com',
  ETHERSCAN: 'etherscan.io',
  CODEFI: 'codefi.network',
  SEGMENT: 'segment.io',
};

/**
 * Errors that are expected and not actionable, so should never reach Sentry.
 *
 * Passed to Sentry's `ignoreErrors`, which drops the event when an entry
 * matches `event.message` or the *last* exception value (a plain string entry
 * matches as a substring; a RegExp is applied with `pattern.test`). We anchor
 * each entry so only an exact message match drops the event, mirroring
 * `isBrowserShuttingDownError` - a substring entry could silence an unrelated
 * error that merely embeds the phrase. Because only the last exception value is
 * compared, a shutdown error wrapped as the `cause` of another error is not
 * dropped here regardless; that is why `PersistenceManager` also avoids
 * wrapping it.
 */
export const IGNORED_ERROR_MESSAGES = [
  new RegExp(`^${escapeRegExp(BROWSER_SHUTTING_DOWN_ERROR)}$`, 'u'),
];

export default function setupSentry() {
  if (!RELEASE) {
    throw new Error('Missing release');
  }

  if (!getSentryTarget()) {
    log('Skipped initialization');
    return undefined;
  }

  log('Initializing');

  // Initialize install type early - fire and forget.
  // By the time errors are reported, the cache should be populated.
  initInstallType();

  integrateLogging();
  setSentryClient();

  // Keep the global surface limited to the APIs MetaMask actually calls. The
  // LavaMoat policy supports our configured integrations, not every optional
  // integration and helper re-exported by the full @sentry/browser namespace.
  return {
    addBreadcrumb,
    captureException,
    captureFeedback,
    captureMessage,
    continueTrace,
    getActiveSpan,
    getClient,
    getCurrentScope,
    getRootSpan,
    getSpanDescendants,
    lastEventId,
    setContext,
    setMeasurement,
    setTag,
    startInactiveSpan,
    startNewTrace,
    startSpan,
    startSpanManual,
    withActiveSpan,
    withIsolationScope,
    withScope,
  };
}

/**
 * Deep-clone a Sentry report.
 * If `cloneDeep` throws (unexpected graph), returns the original reference.
 *
 * @param report - A Sentry event object: https://develop.sentry.dev/sdk/event-payloads/
 * @returns Cloned report, or original reference on failure.
 */
function safeCloneReport<Report>(report: Report): Report {
  try {
    return cloneDeep(report);
  } catch (err) {
    log('Failed to clone Sentry event, using original reference', err);
    return report;
  }
}

function getClientOptions(): SentryClientOptions {
  const environment = getSentryEnvironment();
  const sentryTarget = getSentryTarget();
  const tracesSampleRate = getTracesSampleRate(sentryTarget);

  return {
    beforeBreadcrumb: beforeBreadcrumb(),
    // Clone before rewriteReport so we never mutate the event object that dedupeIntegration
    // still holds as previousEvent — rewriteReportUrls changes stack frame filenames in place,
    // which would otherwise make the next error look like a different stack (background timers
    // usually run after beforeSend finished; rapid UI captures often dedupe first).
    beforeSend: (report) =>
      rewriteReport(
        safeCloneReport(report as SentryReport),
      ) as SentryErrorEvent,
    beforeSendTransaction: (report) => {
      const transaction = rewriteTransactionReport(
        safeCloneReport(report as SentryReport),
      );
      dropLowValueMarkSpans(transaction);
      return transaction as TransactionEvent;
    },
    dataCollection: sentryDataCollection,
    debug: Boolean(METAMASK_DEBUG),
    dist: isManifestV3 ? 'mv3' : 'mv2',
    dsn: sentryTarget,
    environment,
    integrations: [
      dedupeIntegration(),
      browserSessionIntegration({ lifecycle: 'route' }),
      extraErrorDataIntegration(),
      browserTracingIntegration({
        // Creates ui.long-animation-frame spans (falls back to ui.long-task).
        // Pairs with TBT aggregate measurements from performance-observers.ts.
        enableLongAnimationFrame: true,
        shouldCreateSpanForRequest,
        beforeStartSpan: nameRouteSpanAfterDocument,
      }),
      // v11 separates performance.mark/measure spans from browser tracing.
      userTimingIntegration(),
      metaMetricsIntegration({
        getAnalyticsState,
        log,
      }),
      // Must register after `browserTracingIntegration`.
      ...(SENTRY_DISTRIBUTED_TRACING_ENABLED
        ? [consensysTracePropagationIntegration({ log })]
        : []),
    ],
    release: RELEASE,
    // Must be a top-level init option.
    ...(SENTRY_DISTRIBUTED_TRACING_ENABLED && {
      tracePropagationTargets: BACKEND_TRACE_PROPAGATION_TARGETS,
      // Gated here so the kill switch also disables native `traceparent`
      // injection; when enabled the SDK attaches it to the backend targets
      // above. `consensysTracePropagationIntegration` appends the Consensys
      // `baggage` segment (`consensys-request-id`).
      propagateTraceparent: true,
    }),
    // Client reports are automatically sent when a page's visibility changes to
    // "hidden", but cancelled (with an Error) that gets logged to the console.
    // Our test infra sometimes reports these errors as unexpected failures,
    // which results in test flakiness. We don't use these client reports, so
    // we can safely turn them off by setting the `sendClientReports` option to
    // `false`.
    sendClientReports: false,
    // Sentry only runs in extension-owned realms, not in content scripts.
    skipBrowserExtensionCheck: true,
    tracesSampleRate,
    // Per-transaction sampler: caps high-volume custom transactions (seeded with
    // the assets-controller spans that breached quota in 13.32.0 — see #43410)
    // while every other transaction keeps the global `tracesSampleRate`.
    // `tracesSampler` takes precedence over `tracesSampleRate` in Sentry, so
    // this option supersedes the `tracesSampleRate` above rather than
    // combining with it.
    tracesSampler: createTracesSampler({
      defaultSampleRate: tracesSampleRate,
    }),
    traceLifecycle: 'static',
    // If we are reporting to SENTRY_DSN_PERFORMANCE, we want to ignore all errors.
    ignoreErrors:
      sentryTarget === SENTRY_DSN_PERFORMANCE
        ? [/.*/u]
        : IGNORED_ERROR_MESSAGES,
    transport: makeTransport,
  };
}

/**
 * Compute the tracesSampleRate depending on testing condition.
 *
 * @param sentryTarget
 * @returns tracesSampleRate to setup Sentry
 */
function getTracesSampleRate(sentryTarget: string | undefined): number {
  if (sentryTarget === SENTRY_DSN_FAKE) {
    return 1.0;
  }

  const flags = getManifestFlags();

  // Grab the tracesSampleRate that may have come in from a git message
  // 0 is a valid value, so must explicitly check for undefined
  if (flags.sentry?.tracesSampleRate !== undefined) {
    return flags.sentry.tracesSampleRate;
  }

  if (flags.ci) {
    // Report more frequently on main branch, and less frequently on other branches
    // (Unless you use a `flags = {"sentry": {"tracesSampleRate": x.xx}}` override)
    if (flags.ci.branch === 'main') {
      return 0.015;
    }
    return 0.001;
  }

  if (METAMASK_DEBUG) {
    return 1.0;
  }

  return 0.005;
}

/**
 * Get CI tags passed from the test environment, through manifest.json,
 * and give them to the Sentry client.
 */
function setCITags(): void {
  const { ci } = getManifestFlags();

  if (ci?.enabled) {
    setTag('ci.enabled', ci.enabled);
    setTag('ci.branch', ci.branch);
    setTag('ci.commitHash', ci.commitHash);
    setTag('ci.job', ci.job);
    setTag('ci.matrixIndex', ci.matrixIndex);
    setTag('ci.prNumber', ci.prNumber);
    if (ci.persona) {
      setTag('ci.persona', ci.persona);
    }
    if (ci.testTitle) {
      setTag('ci.testTitle', ci.testTitle);
    }
  }
}

function getSentryEnvironment(): string | undefined {
  if (METAMASK_BUILD_TYPE === 'main') {
    return METAMASK_ENVIRONMENT;
  }

  return `${METAMASK_ENVIRONMENT}-${METAMASK_BUILD_TYPE}`;
}

function getSentryTarget(): string | undefined {
  const manifestFlags = getManifestFlags();

  if (
    process.env.IN_TEST &&
    (!SENTRY_DSN_DEV || !manifestFlags.sentry?.forceEnable)
  ) {
    return SENTRY_DSN_FAKE;
  }

  if (manifestFlags.ci?.enabled && SENTRY_DSN_PERFORMANCE) {
    return SENTRY_DSN_PERFORMANCE;
  }

  if (METAMASK_ENVIRONMENT !== 'production') {
    return SENTRY_DSN_DEV;
  }

  if (!SENTRY_DSN) {
    throw new Error(
      `Missing SENTRY_DSN environment variable in production environment`,
    );
  }

  return SENTRY_DSN;
}

function setSentryClient(): true {
  const clientOptions = getClientOptions();
  const { dsn, environment, release, tracesSampleRate } = clientOptions;

  /**
   * Sentry checks session tracking support by looking for global history object and functions inside it.
   * Scuttling sets this property to undefined which breaks Sentry logic and crashes background.
   */
  globalThis.history ??= {} as History;

  log('Updating client', {
    environment,
    dsn,
    release,
    tracesSampleRate,
  });

  registerSpanErrorInstrumentation();
  init(clientOptions);
  trackBackgroundPageload(getClient());
  trackDocumentRouteTrace(getClient());

  // Apply remote-flag sample-rate overrides once, post-init; compile-time
  // rates remain the fallback when the flag is absent or malformed.
  applySentryRemoteRates(getClient()).catch((error) =>
    log('Failed to apply remote Sentry sample rates', error),
  );

  setCITags();

  addDebugListeners();

  return true;
}

/**
 * Receives a string and returns that string if it is a
 * regex match for a url with a `chrome-extension` or `moz-extension`
 * protocol, and an empty string otherwise.
 *
 * @param url - The URL to check.
 * @returns An empty string if the URL was internal, or the unmodified URL otherwise.
 */
function hideUrlIfNotInternal(url: string): string {
  const re = /^(chrome-extension|moz-extension):\/\//u;
  if (!url.match(re)) {
    return '';
  }
  return url;
}

/**
 * Returns a method that handles the Sentry breadcrumb using a specific method to get the extension state
 *
 * @returns A method that modifies a Sentry breadcrumb object
 */
export function beforeBreadcrumb(): BeforeBreadcrumbHandler {
  return (breadcrumb) => {
    if (!getState) {
      return null;
    }
    const appState = getState();
    const state = getAnalyticsStateFromAppState(appState);
    if (
      !state?.consentDecisionMade ||
      !state?.optedIn ||
      breadcrumb?.category === 'ui.input'
    ) {
      return null;
    }
    return breadcrumb;
  };
}

/**
 * Names a pageload or navigation span after the document path (`/home.html`).
 * The SDK's default name for hash-only navigation does not identify the
 * extension document.
 *
 * @param options - The route span's start options.
 * @returns The options, named after the document path.
 */
export function nameRouteSpanAfterDocument(
  options: StartSpanOptions,
): StartSpanOptions {
  const { pathname } = globalThis.location ?? {};
  return pathname ? { ...options, name: pathname } : options;
}

/**
 * Returns whether a span should be created for a given request URL.
 *
 * Filters out high-volume fetches with no per-request diagnostic value:
 * telemetry endpoints (sentry.io, segment.io), static config files re-fetched on
 * a constant poll cadence (chainid.network, acl.execution.metamask.io), and local
 * extension reads (snap manifests / locale files, and content-hashed
 * preinstalled-snap `<hash>.json` bundles). All other requests are traced.
 *
 * Never filter a URL matching
 * `BACKEND_TRACE_PROPAGATION_TARGETS` — the SDK propagates the request span's
 * id as the W3C `traceparent` parent, so dropping that span client-side
 * orphans the backend's subtree of the trace. A claimed request is the
 * exception: its headers name the claimant (`claimBackendRequests`).
 *
 * @param url - The request URL.
 * @returns Whether to create a span for the request.
 */
export function shouldCreateSpanForRequest(url: string): boolean {
  // A claimed request's trace headers name its claimant, not the active span.
  if (isClaimedRequest(url)) {
    return false;
  }
  // Do not create spans for high-volume remote fetches with no per-request
  // diagnostic value: telemetry endpoints (sentry.io, segment.io) and static
  // config files re-fetched on a constant poll cadence (chainid.network chain
  // registry; acl.execution.metamask.io PPOM allowlist registry/signature).
  if (
    /^https?:\/\/(?:[\w\d.@-]+\.)?(?:sentry\.io|segment\.io|chainid\.network|acl\.execution\.metamask\.io)(?:\/|$)/u.test(
      url,
    )
  ) {
    return false;
  }
  // Skip spans for high-volume local extension reads with no diagnostic value:
  // snap manifests and locale files (under `/snaps/` and `/_locales/`, read on
  // every SW restart / popup open) and the content-hashed preinstalled-snap
  // bundles webpack emits at the extension root (`<hash>.json`, see
  // app/scripts/constants/snaps.ts). Other local fetches keep their spans.
  if (
    /^(?:chrome|moz)-extension:\/\/[^/]+\/(?:(?:snaps|_locales)\/|[0-9a-f]{8,}\.json$)/u.test(
      url,
    )
  ) {
    return false;
  }
  // Create spans for all other requests.
  return true;
}

/**
 * Receives a Sentry breadcrumb object and potentially removes urls
 * from its `data` property, in particular those possibly found at
 * data.from, data.to and data.url. Performs a deep address scrub for use when
 * an event is about to be sent (not on every breadcrumb capture).
 *
 * @param breadcrumb - A Sentry breadcrumb object: https://develop.sentry.dev/sdk/event-payloads/breadcrumbs/
 * @returns A modified Sentry breadcrumb object.
 */
export function removeUrlsFromBreadCrumb(
  breadcrumb: SentryBreadcrumb,
): SentryBreadcrumb {
  const { data } = breadcrumb;

  if (typeof data?.url === 'string') {
    data.url = hideUrlIfNotInternal(data.url);
  }
  if (typeof data?.to === 'string') {
    data.to = hideUrlIfNotInternal(data.to);
  }
  if (typeof data?.from === 'string') {
    data.from = hideUrlIfNotInternal(data.from);
  }
  // Sanitize any account addresses that may appear in the breadcrumb message or
  // remaining data values.
  if (typeof breadcrumb.message === 'string') {
    breadcrumb.message = sanitizeAddressesFromString(breadcrumb.message);
  }
  if (data) {
    breadcrumb.data = sanitizeAddressesFromObject(data);
  }
  return breadcrumb;
}

/**
 * Deep-scrubs all breadcrumbs attached to an outbound Sentry event (errors and
 * transactions). The report must already be cloned (see `safeCloneReport` in
 * `beforeSend` / `beforeSendTransaction`) so breadcrumb mutation is safe.
 *
 * @param report - A Sentry event object.
 */
export function sanitizeBreadcrumbsInReport(report: SentryReport): void {
  if (!Array.isArray(report.breadcrumbs)) {
    return;
  }
  for (const breadcrumb of report.breadcrumbs) {
    removeUrlsFromBreadCrumb(breadcrumb);
  }
}

// `op: 'mark'` span names with no Sentry-side consumer, dropped from transactions.
const LOW_VALUE_TRACE_MARKS = new Set([
  'sentry-tracing-init',
  'mm-hero-painted',
]);

/**
 * Removes the {@link LOW_VALUE_TRACE_MARKS} `op: 'mark'` child spans from a
 * transaction event in place. Measures and all other spans are kept.
 *
 * @param report - A Sentry transaction event object.
 */
export function dropLowValueMarkSpans(report: SentryReport): void {
  if (!Array.isArray(report.spans)) {
    return;
  }
  report.spans = report.spans.filter((span) => {
    const markName = span?.description ?? span?.name;
    return !(
      span?.op === 'mark' &&
      markName &&
      LOW_VALUE_TRACE_MARKS.has(markName)
    );
  });
}

/**
 * Scrubs breadcrumb payloads on performance transaction events before send.
 * {@link rewriteReport} handles errors via `beforeSend`; transactions use
 * `beforeSendTransaction` instead.
 *
 * @param report - A Sentry transaction event object.
 * @returns The modified report (same reference).
 */
export function rewriteTransactionReport(report: SentryReport): SentryReport {
  sanitizeBreadcrumbsInReport(report);
  return report;
}

/**
 * Receives a Sentry event object and modifies it before the error is sent to Sentry.
 * Sanitizes messages/URLs and attaches app state.
 *
 * @param report - A Sentry event object: https://develop.sentry.dev/sdk/event-payloads/
 * @returns The modified report (same reference).
 */
export function rewriteReport(report: SentryReport): SentryReport {
  try {
    // simplify certain complex error messages (e.g. Ethjs)
    simplifyErrorMessages(report);
    // remove urls from error message
    sanitizeUrlsFromErrorMessages(report);
    // Remove evm addresses from error message.
    // Note that this is redundent with data scrubbing we do within our sentry dashboard,
    // but putting the code here as well gives public visibility to how we are handling
    // privacy with respect to sentry.
    sanitizeAddressesFromErrorMessages(report);
    // Deep-scrub breadcrumb payloads only when an error is being sent.
    sanitizeBreadcrumbsInReport(report);
    // Remove addresses from other error parameters (extra, contexts).
    // Done before attaching appState below so the (already masked) appState is
    // not re-walked.
    sanitizeAddressesFromReportData(report);
    // modify report urls
    rewriteReportUrls(report);

    const appState = getState();

    if (!report.extra) {
      report.extra = {};
    }
    if (!report.tags) {
      report.tags = {};
    }

    const installType = getInstallType();

    Object.assign(report.extra, {
      appState,
      installType,
      extensionId: browser.runtime?.id,
    });

    report.tags.installType = installType;
    report.tags.storageKind = String(
      globalThis.stateHooks?.getStorageKind?.() ?? 'unknown',
    );
  } catch (err) {
    log('Error rewriting report', err);
  }
  return report;
}

/**
 * Receives a Sentry event object and modifies it so that urls are removed from any of its
 * error messages.
 *
 * @param report - the report to modify
 */
function sanitizeUrlsFromErrorMessages(report: SentryReport): void {
  rewriteErrorMessages(report, (errorMessage) => {
    let newErrorMessage = errorMessage;
    const re = /(([-.+a-zA-Z]+:\/\/)|(www\.))\S+[@:.]\S+/gu;
    const urlsInMessage = newErrorMessage.match(re) || [];
    urlsInMessage.forEach((url) => {
      try {
        const urlObj = new URL(url);
        const { hostname } = urlObj;
        if (
          !Object.values(ERROR_URL_ALLOWLIST).some(
            (allowedHostname) =>
              hostname === allowedHostname ||
              hostname.endsWith(`.${allowedHostname}`),
          )
        ) {
          newErrorMessage = newErrorMessage.replace(url, '**');
        }
      } catch {
        newErrorMessage = newErrorMessage.replace(url, '**');
      }
    });
    return newErrorMessage;
  });
}

/**
 * Receives a Sentry event object and modifies it so that ethereum addresses are removed from
 * any of its error messages.
 *
 * @param report - the report to modify
 */
function sanitizeAddressesFromErrorMessages(report: SentryReport): void {
  rewriteErrorMessages(report, (errorMessage) =>
    sanitizeAddressesFromString(errorMessage),
  );
}

// Patterns for sanitizing account addresses before sending events to Sentry.
// EVM is handled separately so it can keep its `0x**` replacement form.
const EVM_ADDRESS_REGEX = /0x[A-Fa-f0-9]{40}/gu;
const NON_EVM_ADDRESS_REGEXES = [
  // Tron (base58, starts with `T`, 34 chars total)
  /\bT[1-9A-HJ-NP-Za-km-z]{33}\b/gu,
  // Stellar / XLM (starts with `G`, 56 chars total)
  /\bG[A-Z2-7]{55}\b/gu,
  // Bitcoin bech32 / taproot (`bc1...`)
  /\bbc1[02-9ac-hj-np-z]{6,87}\b/gu,
  // Bitcoin legacy P2PKH / P2SH (base58, starts with `1` or `3`)
  /\b[13][1-9A-HJ-NP-Za-km-z]{25,34}\b/gu,
  // Solana (base58, 32-44 chars). Kept last as its range overlaps the others.
  /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/gu,
];

/**
 * Sanitizes EVM and non-EVM account addresses from a string.
 *
 * @param text - The string to sanitize addresses from.
 * @returns The string with any addresses replaced by a mask.
 */
function sanitizeAddressesFromString(text: string): string {
  // Sanitize EVM addresses first so the resulting `0x**` cannot be re-matched by
  // the base58 patterns below.
  let sanitized = text.replace(EVM_ADDRESS_REGEX, '0x**');
  for (const regex of NON_EVM_ADDRESS_REGEXES) {
    sanitized = sanitized.replace(regex, '**');
  }
  return sanitized;
}

/**
 * Recursively sanitizes account addresses from the string values of an object,
 * returning a sanitized copy without mutating the input. Used to scrub addresses
 * that may appear in error parameters such as `report.extra`/`report.contexts`
 * and in breadcrumb data. Not mutating matters for breadcrumbs, whose
 * `data.arguments` holds live references (e.g. the thrown `Error`) that the
 * extension may still use after the event is sent.
 *
 * @param value - The value to sanitize addresses from.
 * @param seen - Maps already-visited inputs to their sanitized copy,
 * so shared references stay consistent and cyclic structures terminate.
 * @returns The sanitized value (a copy for objects/arrays).
 */
function sanitizeAddressesFromObject<Value>(
  value: Value,
  seen: WeakMap<object, unknown> = new WeakMap(),
): Value {
  if (typeof value === 'string') {
    return sanitizeAddressesFromString(value) as Value;
  }
  // Leave primitives (and null) untouched.
  if (value === null || typeof value !== 'object') {
    return value;
  }

  const objectValue = value as object;

  // Reuse the sanitized copy for any reference we've already processed, so shared
  // references stay consistent and cyclic structures don't loop forever.
  if (seen.has(objectValue)) {
    return seen.get(objectValue) as Value;
  }

  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(objectValue, copy);
    for (let i = 0; i < value.length; i++) {
      copy[i] = sanitizeAddressesFromObject(value[i], seen);
    }
    return copy as Value;
  }

  const copy: Record<string, unknown> = {};
  seen.set(objectValue, copy);
  // `Error` carries its address-bearing data on `message`/`stack`, which are
  // non-enumerable and so invisible to the `Object.keys` walk below. These show
  // up e.g. in console breadcrumbs, whose `data.arguments` holds the raw thrown
  // error. Copy them across explicitly, sanitized.
  if (value instanceof Error) {
    if (typeof value.message === 'string') {
      copy.message = sanitizeAddressesFromString(value.message);
    }
    if (typeof value.stack === 'string') {
      copy.stack = sanitizeAddressesFromString(value.stack);
    }
    if (typeof value.name === 'string') {
      copy.name = value.name;
    }
  }

  const recordValue = value as Record<string, unknown>;
  for (const key of Object.keys(recordValue)) {
    copy[key] = sanitizeAddressesFromObject(recordValue[key], seen);
  }
  return copy as Value;
}

/**
 * Receives a Sentry event object and sanitizes account addresses from its
 * error parameters (`extra` and `contexts`).
 *
 * @param report - the report to modify
 */
function sanitizeAddressesFromReportData(report: SentryReport): void {
  if (report.extra) {
    report.extra = sanitizeAddressesFromObject(report.extra);
  }
  if (report.contexts) {
    report.contexts = sanitizeAddressesFromObject(report.contexts);
  }
}

function simplifyErrorMessages(report: SentryReport): void {
  rewriteErrorMessages(report, (errorMessage) => {
    // simplify ethjs error messages
    let simplifiedErrorMessage = extractEthjsErrorMessage(errorMessage);
    // simplify 'Transaction Failed: known transaction'
    if (
      simplifiedErrorMessage.indexOf(
        'Transaction Failed: known transaction',
      ) === 0
    ) {
      // cut the hash from the error message
      simplifiedErrorMessage = 'Transaction Failed: known transaction';
    }
    return simplifiedErrorMessage;
  });
}

function rewriteErrorMessages(
  report: SentryReport,
  rewriteFn: RewriteErrorMessage,
): void {
  // rewrite top level message
  if (typeof report.message === 'string') {
    report.message = rewriteFn(report.message);
  }
  // rewrite each exception message
  if (report.exception?.values) {
    report.exception.values.forEach((item) => {
      if (typeof item.value === 'string') {
        item.value = rewriteFn(item.value);
      }
    });
  }
}

function rewriteReportUrls(report: SentryReport): void {
  if (report.request?.url) {
    // update request url
    report.request.url = toMetamaskUrl(report.request.url);
  }

  // update exception stack trace
  if (report.exception?.values) {
    report.exception.values.forEach((item) => {
      item.stacktrace?.frames?.forEach((frame) => {
        frame.filename = toMetamaskUrl(frame.filename);
      });
    });
  }
}

function toMetamaskUrl(origUrl?: string): string | undefined {
  if (!globalThis.location?.origin) {
    return origUrl;
  }

  const filePath = origUrl?.split(globalThis.location.origin)[1];
  if (!filePath) {
    return origUrl;
  }
  const metamaskUrl = `/metamask${filePath}`;
  return metamaskUrl;
}

function integrateLogging(): void {
  if (!METAMASK_DEBUG) {
    return;
  }

  // `debug` is the SDK-internal logger and is a mutable singleton. Do not use
  // the `logger` export: that is the user-facing Logs API, whose members are
  // getter-only module bindings and throw on assignment.
  for (const loggerType of ['log', 'error'] as const) {
    sentrySdkLogger[loggerType] = (...args: unknown[]) => {
      const [firstArg, ...rest] = args;
      const message =
        typeof firstArg === 'string'
          ? firstArg.replace(`Sentry Logger [${loggerType}]: `, '')
          : String(firstArg);
      internalLog(message, ...rest);
    };
  }

  log('Integrated logging');
}

function addDebugListeners(): void {
  if (!METAMASK_DEBUG) {
    return;
  }

  const client = getClient();

  client?.on('beforeEnvelope', (event: unknown) => {
    if (isCompletedSessionEnvelope(event)) {
      log('Completed session', event);
    }
  });

  client?.on('afterSendEvent', (event: unknown) => {
    const sentryEvent = event as SentryEvent;
    const type = getEventType(sentryEvent);
    log(type, sentryEvent);
  });

  log('Added debug listeners');
}

type SessionEnvelope = [unknown, [{ type?: string }, { status?: string }][]?];

function isCompletedSessionEnvelope(envelope: unknown): boolean {
  const sessionEnvelope = envelope as SessionEnvelope;
  const type = sessionEnvelope?.[1]?.[0]?.[0]?.type;
  const data = sessionEnvelope?.[1]?.[0]?.[1] ?? {};

  return type === 'session' && data.status === 'exited';
}

function getEventType(event: SentryEvent): string {
  if (event.type === 'transaction') {
    return 'Trace';
  }

  if (event.level === 'error') {
    return 'Error';
  }

  return 'Event';
}
