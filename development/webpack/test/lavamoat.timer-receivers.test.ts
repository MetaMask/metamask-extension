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

for (const key of ['setTimeout', 'setInterval', 'requestAnimationFrame']) {
  it(`forwards ${key} without giving the replacement a privileged receiver`, () => {
    const toolkit = createToolkit({
      handleGlobalWrite: true,
      knownWritableFields: new Set([key]),
    });
    const host = {
      [key](this: unknown) {
        if (this !== host) {
          throw new TypeError('Illegal invocation');
        }
        return 42;
      },
    };
    const root = toolkit.copyWrappedGlobals(host, {});
    const endow = (access: true | 'write') => {
      const compartment: Record<string, () => number> = {};
      const view = toolkit.getEndowmentsForConfig(
        root,
        { globals: { [key]: access } },
        host,
        compartment,
      );
      return Object.defineProperties(
        compartment,
        Object.getOwnPropertyDescriptors(view),
      );
    };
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
    expected = {};
    assert.throws(() => writer[key].call(expected), /Illegal invocation/u);
  });
}
