/**
 * Main-thread task time inside a step's window, from a Chrome trace. Every task
 * counts, clipped to the window, so a busy-wait of H ms adds H ms (no 50 ms cutoff).
 */

/** A trace event, as far as this reader uses one. `ts` and `dur` are in µs. */
export type TraceEvent = {
  ph?: string;
  name?: string;
  ts?: number;
  dur?: number;
  pid?: number;
  tid?: number;
  args?: { name?: string };
};

/** The names a top-level task goes by in a trace, by category and Chrome build. */
const TASK_NAMES: ReadonlySet<string> = new Set([
  'RunTask',
  'ThreadControllerImpl::RunTask',
]);

/** Phases `performance.mark` has been traced with: mark, instant, nestable instant. */
const MARK_PHASES: ReadonlySet<string> = new Set(['R', 'I', 'i', 'n']);

const RENDERER_MAIN_THREAD = 'CrRendererMain';

/** The `performance.mark` names the in-page probe makes for a step. */
export function stepMarkNames(stepId: string): {
  trigger: string;
  destination: string;
} {
  return {
    trigger: `bench:${stepId}:trigger`,
    destination: `bench:${stepId}:destination`,
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Main-thread ms between a step's trigger and destination marks on a
 * `CrRendererMain` thread, overlapping task spans merged so no instant counts
 * twice; null (never 0) when the marks, the thread or any task are missing.
 */
export function mainThreadMsInWindow(
  events: readonly TraceEvent[],
  marks: { trigger: string; destination: string },
): number | null {
  const markEvents = (name: string): TraceEvent[] =>
    events.filter(
      (event) =>
        event.name === name &&
        event.ph !== undefined &&
        MARK_PHASES.has(event.ph) &&
        isFiniteNumber(event.ts) &&
        isFiniteNumber(event.pid) &&
        isFiniteNumber(event.tid),
    );

  const triggers = markEvents(marks.trigger).sort(
    (a, b) => (a.ts as number) - (b.ts as number),
  );
  const trigger = triggers[0];
  if (trigger === undefined) {
    return null;
  }
  const destination = markEvents(marks.destination)
    .filter(
      (event) =>
        event.pid === trigger.pid &&
        event.tid === trigger.tid &&
        (event.ts as number) >= (trigger.ts as number),
    )
    .sort((a, b) => (a.ts as number) - (b.ts as number))[0];
  if (destination === undefined) {
    return null;
  }

  const isRendererMain = events.some(
    (event) =>
      event.ph === 'M' &&
      event.name === 'thread_name' &&
      event.pid === trigger.pid &&
      event.tid === trigger.tid &&
      event.args?.name === RENDERER_MAIN_THREAD,
  );
  if (!isRendererMain) {
    return null;
  }

  const windowStart = trigger.ts as number;
  const windowEnd = destination.ts as number;
  const spans: [number, number][] = [];
  for (const event of events) {
    if (
      event.ph !== 'X' ||
      event.name === undefined ||
      !TASK_NAMES.has(event.name) ||
      event.pid !== trigger.pid ||
      event.tid !== trigger.tid ||
      !isFiniteNumber(event.ts) ||
      !isFiniteNumber(event.dur) ||
      event.dur < 0
    ) {
      continue;
    }
    const start = Math.max(event.ts, windowStart);
    const end = Math.min(event.ts + event.dur, windowEnd);
    if (end > start) {
      spans.push([start, end]);
    }
  }
  if (spans.length === 0) {
    return null;
  }

  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let totalUs = 0;
  let [currentStart, currentEnd] = spans[0];
  for (const [start, end] of spans.slice(1)) {
    if (start > currentEnd) {
      totalUs += currentEnd - currentStart;
      currentStart = start;
      currentEnd = end;
    } else {
      currentEnd = Math.max(currentEnd, end);
    }
  }
  totalUs += currentEnd - currentStart;
  return totalUs / 1000;
}

/** The events of a Chrome trace file (`{ traceEvents }` or an array); throws otherwise. */
export function parseTraceEvents(text: string): TraceEvent[] {
  const parsed: unknown = JSON.parse(text);
  const events = Array.isArray(parsed)
    ? parsed
    : (parsed as { traceEvents?: unknown } | null)?.traceEvents;
  if (!Array.isArray(events)) {
    throw new Error('the trace has no traceEvents array');
  }
  return events as TraceEvent[];
}
