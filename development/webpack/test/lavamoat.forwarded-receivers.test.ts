import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';

const requireFromWebpack = createRequire(
  createRequire(import.meta.url).resolve('@lavamoat/webpack'),
);
const createToolkit = requireFromWebpack(
  'lavamoat-core/src/endowmentsToolkit',
) as (options: {
  handleGlobalWrite: boolean;
  knownWritableFields: Set<string>;
}) => {
  copyWrappedGlobals: (source: object, target: object) => object;
  getEndowmentsForConfig: (
    source: object,
    policy: { globals: Record<string, true | 'write'> },
    host: object,
    compartment: object,
  ) => object;
};

function setup() {
  const toolkit = createToolkit({
    handleGlobalWrite: true,
    knownWritableFields: new Set(['schedule', 'other']),
  });
  const host = {
    schedule(this: unknown) {
      if (this !== host) {
        throw new TypeError('Illegal invocation');
      }
      return 42;
    },
    other() {
      return 1;
    },
    readOnly(this: unknown) {
      return host.schedule.call(this);
    },
  };
  const root = toolkit.copyWrappedGlobals(host, {});
  const endow = (access: true | 'write', key = 'schedule', source = root) => {
    const compartment: Record<string, () => number> = {};
    const view = toolkit.getEndowmentsForConfig(
      source,
      { globals: { [key]: access } },
      host,
      compartment,
    );
    return Object.defineProperties(
      compartment,
      Object.getOwnPropertyDescriptors(view),
    );
  };
  return { endow, otherRoot: toolkit.copyWrappedGlobals(host, {}) };
}

it('translates only authorized callers at the original function boundary', () => {
  const { endow, otherRoot } = setup();
  const key = 'schedule';
  const writer = endow('write');
  const earlyReader = endow(true);
  const original = writer[key];
  let expected: object;
  writer[key] = function instrumented(this: unknown) {
    assert.strictEqual(this, expected);
    return original.call(this);
  };
  for (const caller of [writer, earlyReader, endow(true), endow('write')]) {
    expected = caller;
    assert.strictEqual(caller[key](), 42);
  }
  for (const foreign of [
    {},
    endow(true, 'other'),
    endow(true, key, otherRoot),
  ]) {
    expected = foreign;
    assert.throws(() => writer[key].call(foreign), /Illegal invocation/u);
  }
});

it('keeps read-only function wrappers scoped to their own receiver', () => {
  const { endow } = setup();
  const first = endow(true, 'readOnly');
  const second = endow(true, 'readOnly');
  assert.strictEqual(first.readOnly(), 42);
  assert.throws(() => first.readOnly.call(second), /Illegal invocation/u);
});
