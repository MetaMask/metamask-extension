/* eslint-disable @typescript-eslint/no-require-imports */

// Preserve the object created by the pre-LavaMoat init-state-hooks prelude.
// The fallback keeps bootstrap usable in isolated tests.
globalThis.stateHooks ??= {} as typeof stateHooks;

if (process.env.ENABLE_SENTRY === 'true') {
  for (const globalName of [
    'requestAnimationFrame',
    'setInterval',
    'setTimeout',
  ] as const) {
    const original = globalThis[globalName];
    if (typeof original === 'function') {
      Reflect.set(globalThis, globalName, original.bind(globalThis));
    }
  }

  require('../sentry-install');
}

require('../init-globals');

export {};
