/**
 * @jest-environment node
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Guards `.yarn/patches/playwright-core-npm-*.patch`. If a Playwright bump
// drops the patch, `page.evaluate` breaks again on LavaMoat test builds.
const javascriptModulePath = path.join(
  path.dirname(require.resolve('playwright-core/package.json')),
  'lib/server/javascript.js',
);

type Evaluation = {
  scuttled: boolean;
  isFunction: boolean;
  expression: string;
  args: unknown[];
};

/**
 * Builds Playwright's in-page UtilityScript, runs it in a fresh realm whose
 * globals are scuttled like LavaMoat does on extension pages, and evaluates
 * the expression through it, as `page.evaluate` does. Runs in a child process
 * because playwright-core does not load under the Jest environment.
 *
 * @param evaluation - What to evaluate and whether to scuttle globals first.
 * @returns The serialized evaluation result.
 */
function evaluateInPage(evaluation: Evaluation): unknown {
  const script = `
    const vm = require('node:vm');
    const { ExecutionContext } = require(${JSON.stringify(javascriptModulePath)});
    const { scuttled, isFunction, expression, args } = ${JSON.stringify(evaluation)};
    const scuttleGlobals = \`
      for (const name of ['eval', 'setInterval', 'clearInterval', 'Intl', 'Float32Array', 'Float64Array', 'btoa', 'atob']) {
        Object.defineProperty(globalThis, name, {
          configurable: false,
          get() {
            throw new Error('LavaMoat - property "' + name + '" of globalThis is inaccessible under scuttling mode.');
          },
          set() {},
        });
      }
    \`;
    (async () => {
      let source;
      const delegate = {
        rawEvaluateHandle: async (_context, expression) => {
          source = expression;
          return { _setPreview: () => undefined };
        },
      };
      await new ExecutionContext({ attribution: {}, instrumentation: {} }, delegate, 'main').utilityScript();
      const realm = vm.createContext({});
      if (scuttled)
        vm.runInContext(scuttleGlobals, realm);
      const utilityScript = vm.runInContext(source, realm);
      const result = utilityScript.evaluate(isFunction, true, expression, args.length, ...args);
      process.stdout.write(JSON.stringify({ result }));
    })().catch((error) => {
      process.stdout.write(JSON.stringify({ error: error.message }));
    });
  `;
  return JSON.parse(
    execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }),
  );
}

describe('playwright-core patch', () => {
  it('evaluates functions with arguments when globals are scuttled', () => {
    expect(
      evaluateInPage({
        scuttled: true,
        isFunction: true,
        expression: '(a, b) => a + b',
        args: [2, 3],
      }),
    ).toStrictEqual({ result: 5 });
  });

  it('evaluates string expressions when globals are scuttled', () => {
    expect(
      evaluateInPage({
        scuttled: true,
        isFunction: false,
        expression: '6 * 7',
        args: [],
      }),
    ).toStrictEqual({ result: 42 });
  });

  it('rejects statement strings when globals are scuttled instead of returning undefined', () => {
    expect(
      evaluateInPage({
        scuttled: true,
        isFunction: false,
        expression: 'const a = 2; a * 3',
        args: [],
      }),
    ).toStrictEqual({
      error: expect.stringContaining(
        'This page blocks eval, so string expressions must be a single expression',
      ),
    });
  });

  it('keeps native eval semantics when globals are not scuttled', () => {
    expect(
      evaluateInPage({
        scuttled: false,
        isFunction: false,
        expression: 'const a = 2; a * 3',
        args: [],
      }),
    ).toStrictEqual({ result: 6 });
  });
});
