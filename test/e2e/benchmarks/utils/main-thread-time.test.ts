import {
  mainThreadMsInWindow,
  parseTraceEvents,
  stepMarkNames,
  type TraceEvent,
} from './main-thread-time';

const MARKS = stepMarkNames('step');
const PID = 10;
const TID = 1;
const MS = 1000;

const threadName = (pid: number, tid: number, name: string): TraceEvent => ({
  ph: 'M',
  name: 'thread_name',
  pid,
  tid,
  ts: 0,
  args: { name },
});
const mark = (
  name: string,
  atMs: number,
  pid = PID,
  tid = TID,
  ph = 'R',
): TraceEvent => ({ ph, name, pid, tid, ts: atMs * MS });
const task = (
  startMs: number,
  durMs: number,
  { pid = PID, tid = TID, name = 'ThreadControllerImpl::RunTask' } = {},
): TraceEvent => ({
  ph: 'X',
  name,
  pid,
  tid,
  ts: startMs * MS,
  dur: durMs * MS,
});

const shift =
  (byMs: number) =>
  (event: TraceEvent): TraceEvent => ({
    ...event,
    ts: (event.ts as number) + byMs * MS,
  });

/** A trace whose window is [100, `endMs`] ms. */
const traceTo = (endMs: number, ...rest: TraceEvent[]): TraceEvent[] => [
  threadName(PID, TID, 'CrRendererMain'),
  mark(MARKS.trigger, 100),
  mark(MARKS.destination, endMs),
  ...rest,
];

/** A trace with the window [100, 200] ms on the renderer main thread, and `rest`. */
const trace = (...rest: TraceEvent[]): TraceEvent[] => [
  threadName(PID, TID, 'CrRendererMain'),
  mark(MARKS.trigger, 100),
  mark(MARKS.destination, 200),
  ...rest,
];

describe('stepMarkNames', () => {
  it('names the two marks by step', () => {
    expect(stepMarkNames('bridge_load_page')).toStrictEqual({
      trigger: 'bench:bridge_load_page:trigger',
      destination: 'bench:bridge_load_page:destination',
    });
  });
});

describe('mainThreadMsInWindow', () => {
  it('sums every task in the window, however short, with no 50 ms cutoff', () => {
    const events = trace(
      task(110, 3),
      task(120, 7),
      task(150, 40),
      task(190, 1),
    );

    expect(mainThreadMsInWindow(events, MARKS)).toBe(51);
  });

  it('rises by the hold when 66 ms is planted inside an existing 30 ms task, whatever the other tasks', () => {
    // A window of 300 ms. The hold delays every later task by its length.
    const wide = (...rest: TraceEvent[]): TraceEvent[] => [
      threadName(PID, TID, 'CrRendererMain'),
      mark(MARKS.trigger, 100),
      mark(MARKS.destination, 400),
      task(60, 38), // before the window: contributes nothing
      ...rest,
    ];
    const without = mainThreadMsInWindow(
      wide(task(100, 30), task(150, 12), task(200, 4), task(300, 48)),
      MARKS,
    );
    const withHold = mainThreadMsInWindow(
      wide(task(100, 96), task(216, 12), task(266, 4), task(366, 34)),
      MARKS,
    );

    expect(without).toBe(30 + 12 + 4 + 48);
    // The last task is clipped at the destination, 34 of its 48 ms in.
    expect(withHold).toBe(96 + 12 + 4 + 34);
  });

  it('rises by exactly the hold when nothing else moves', () => {
    const tasks = [task(150, 12), task(200, 4), task(300, 7)];
    const without = mainThreadMsInWindow(
      traceTo(400, task(100, 30), ...tasks),
      MARKS,
    );
    const withHold = mainThreadMsInWindow(
      traceTo(400, task(100, 96), ...tasks.map(shift(66))),
      MARKS,
    );

    expect((withHold as number) - (without as number)).toBe(66);
  });

  it('rises by the hold at any length of the task it lands in', () => {
    for (const taskMs of [1, 8, 29, 30, 34]) {
      const base = mainThreadMsInWindow(trace(task(100, taskMs)), MARKS);
      const held = mainThreadMsInWindow(trace(task(100, taskMs + 66)), MARKS);

      expect((held as number) - (base as number)).toBe(66);
    }
  });

  it('clips tasks that straddle the window edges', () => {
    const events = trace(
      task(70, 50), // 70-120: 20 ms inside
      task(180, 50), // 180-230: 20 ms inside
      task(0, 300), // wholly around the window, but see below
    );

    // The task around the window covers all of it, so the union is the window.
    expect(mainThreadMsInWindow(events, MARKS)).toBe(100);
    expect(
      mainThreadMsInWindow(trace(task(70, 50), task(180, 50)), MARKS),
    ).toBe(40);
  });

  it('ignores tasks wholly before or after the window', () => {
    const events = trace(task(10, 80), task(100, 5), task(250, 30));

    expect(mainThreadMsInWindow(events, MARKS)).toBe(5);
  });

  it('does not count nested slices twice', () => {
    const events = trace(
      task(110, 40),
      // A nested run loop's tasks, inside the task above.
      task(120, 10),
      task(125, 3),
      // The same task traced under a second name.
      task(110, 40, { name: 'RunTask' }),
      // A task overlapping its end.
      task(145, 15),
    );

    expect(mainThreadMsInWindow(events, MARKS)).toBe(50);
  });

  it('ignores events that are not tasks', () => {
    const events = trace(
      task(110, 10),
      {
        ph: 'X',
        name: 'FunctionCall',
        pid: PID,
        tid: TID,
        ts: 100 * MS,
        dur: 80 * MS,
      },
      { ph: 'B', name: 'RunTask', pid: PID, tid: TID, ts: 150 * MS },
      { ph: 'X', name: 'RunTask', pid: PID, tid: TID, ts: 150 * MS },
    );

    expect(mainThreadMsInWindow(events, MARKS)).toBe(10);
  });

  it('ignores other threads and other processes', () => {
    const events = trace(
      task(110, 10),
      threadName(PID, 2, 'Compositor'),
      task(100, 100, { tid: 2 }),
      threadName(11, TID, 'CrRendererMain'),
      task(100, 100, { pid: 11 }),
    );

    expect(mainThreadMsInWindow(events, MARKS)).toBe(10);
  });

  it('takes the marks that are on one thread', () => {
    const events = [
      threadName(PID, TID, 'CrRendererMain'),
      mark(MARKS.trigger, 100),
      // A destination mark from another process is not this window's end.
      mark(MARKS.destination, 150, 11, TID),
      mark(MARKS.destination, 200),
      task(100, 100),
    ];

    expect(mainThreadMsInWindow(events, MARKS)).toBe(100);
  });

  it('ends at the first destination mark after the trigger, not an earlier one', () => {
    const events = [
      threadName(PID, TID, 'CrRendererMain'),
      mark(MARKS.destination, 50),
      mark(MARKS.trigger, 100),
      mark(MARKS.destination, 160),
      mark(MARKS.destination, 200),
      task(0, 300),
    ];

    expect(mainThreadMsInWindow(events, MARKS)).toBe(60);
  });

  it('reads marks traced as instant events too', () => {
    const events = [
      threadName(PID, TID, 'CrRendererMain'),
      mark(MARKS.trigger, 100, PID, TID, 'I'),
      mark(MARKS.destination, 200, PID, TID, 'i'),
      task(100, 30),
    ];

    expect(mainThreadMsInWindow(events, MARKS)).toBe(30);
  });

  describe('unmeasured', () => {
    it('is null, not zero, without the trigger mark', () => {
      const events = [
        threadName(PID, TID, 'CrRendererMain'),
        mark(MARKS.destination, 200),
        task(100, 50),
      ];

      expect(mainThreadMsInWindow(events, MARKS)).toBeNull();
    });

    it('is null, not zero, without the destination mark', () => {
      const events = [
        threadName(PID, TID, 'CrRendererMain'),
        mark(MARKS.trigger, 100),
        task(100, 50),
      ];

      expect(mainThreadMsInWindow(events, MARKS)).toBeNull();
    });

    it("is null for another step's marks", () => {
      expect(
        mainThreadMsInWindow(trace(task(100, 50)), stepMarkNames('other')),
      ).toBeNull();
    });

    it('is null where the marks are not on a CrRendererMain thread', () => {
      const events = [
        threadName(PID, TID, 'Compositor'),
        mark(MARKS.trigger, 100),
        mark(MARKS.destination, 200),
        task(100, 50),
      ];
      const unnamed = events.slice(1);

      expect(mainThreadMsInWindow(events, MARKS)).toBeNull();
      expect(mainThreadMsInWindow(unnamed, MARKS)).toBeNull();
    });

    it('is null where no task overlaps the window, as a trace without task events', () => {
      expect(mainThreadMsInWindow(trace(), MARKS)).toBeNull();
      expect(
        mainThreadMsInWindow(trace(task(0, 90), task(210, 20)), MARKS),
      ).toBeNull();
    });

    it('is null for an empty trace', () => {
      expect(mainThreadMsInWindow([], MARKS)).toBeNull();
    });
  });
});

describe('parseTraceEvents', () => {
  it('reads the traceEvents of a trace object, and a bare array', () => {
    const events = [task(1, 2)];

    expect(
      parseTraceEvents(JSON.stringify({ traceEvents: events })),
    ).toStrictEqual(events);
    expect(parseTraceEvents(JSON.stringify(events))).toStrictEqual(events);
  });

  it('throws on anything else', () => {
    expect(() => parseTraceEvents('{"metadata":{}}')).toThrow('traceEvents');
    expect(() => parseTraceEvents('not json')).toThrow();
  });
});
