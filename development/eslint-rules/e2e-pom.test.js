'use strict';

const { RuleTester } = require('eslint');
const { parser: tsParser } = require('typescript-eslint');
const { rules } = require('./e2e-pom');

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

ruleTester.run(
  'no-element-interaction-in-specs',
  rules['no-element-interaction-in-specs'],
  {
    valid: [
      {
        name: 'page object and flow calls, navigation and window helpers',
        code: `
it('sends', async function () {
  await withFixtures({}, async ({ driver }) => {
    await driver.navigate();
    await driver.switchToWindowWithTitle('x');
    const homePage = new HomePage(driver);
    await homePage.startSendFlow();
    await loginWithBalanceValidation(driver);
  });
});`,
      },
      {
        name: 'pure data helper at module scope',
        code: 'function buildFixture() { return { a: 1 }; }',
      },
    ],
    invalid: [
      {
        code: `it('x', async () => { await driver.clickElement('[data-testid="a"]'); });`,
        errors: [{ messageId: 'direct' }],
      },
      {
        code: `it('x', async () => { await driver.fill('#a', 'b'); await driver.findElement('#c'); });`,
        errors: [{ messageId: 'direct' }, { messageId: 'direct' }],
      },
      {
        name: 'module-level UI helper',
        code: `async function openSettings(driver) { await new SettingsPage(driver).open(); }`,
        errors: [{ messageId: 'helper' }],
      },
      {
        name: 'module-level arrow UI helper',
        code: `const openSettings = async (driver) => { const p = new SettingsPage(driver); await p.open(); };`,
        errors: [{ messageId: 'helper' }],
      },
    ],
  },
);

ruleTester.run('no-locators-in-flows', rules['no-locators-in-flows'], {
  valid: [
    {
      name: 'flow spanning two page objects',
      code: `
export const sendFlow = async (driver) => {
  const home = new HomePage(driver);
  const send = new SendTokenPage(driver);
  await home.startSendFlow();
  await send.fillAmount('1');
};`,
    },
    {
      name: 'single page object combined with another flow',
      code: `
import { loginWithoutBalanceValidation } from './login.flow';
export async function unlockAndOpen(driver) {
  await loginWithoutBalanceValidation(driver);
  await new HomePage(driver).checkPageIsLoaded();
}`,
    },
  ],
  invalid: [
    {
      code: `
export const f = async (driver) => {
  await driver.clickElement({ css: '[data-testid="x"]' });
  await new A(driver).a();
  await new BPage(driver).b();
  await new CPage(driver).c();
};`,
      errors: [
        { messageId: 'locator' },
        { messageId: 'locator' },
        { messageId: 'locator' },
      ],
    },
    {
      name: 'flow that only uses one page object',
      code: `
export async function openAccountMenu(driver) {
  const header = new HeaderNavbar(driver);
  await header.openAccountMenu();
  await header.checkMenuOpen();
}`,
      errors: [{ messageId: 'singlePageObject' }],
    },
  ],
});

ruleTester.run('no-hardcoded-delay', rules['no-hardcoded-delay'], {
  valid: [
    {
      code: `
// The animation has no observable end state, so a fixed delay is required.
await driver.delay(500);`,
    },
    { code: 'await driver.waitForSelector(x);' },
    { code: 'setTimeout(cleanup, 10);' },
  ],
  invalid: [
    {
      code: 'await driver.delay(1000);',
      errors: [{ messageId: 'delay' }],
    },
    {
      code: 'await this.driver.delay(veryLargeDelayMs);',
      errors: [{ messageId: 'delay' }],
    },
    {
      code: 'await new Promise((resolve) => setTimeout(resolve, 1000));',
      errors: [{ messageId: 'delay' }],
    },
  ],
});

ruleTester.run(
  'no-page-object-cross-instantiation',
  rules['no-page-object-cross-instantiation'],
  {
    valid: [
      { code: 'class A extends BasePage { constructor(d) { super(d); } }' },
      { code: 'const x = new Map();' },
    ],
    invalid: [
      {
        code: 'class A { async go() { await new SettingsPage(this.driver).open(); } }',
        errors: [{ messageId: 'crossPageObject' }],
      },
      {
        code: 'class A { async go() { const m = new ConfirmModal(this.driver); } }',
        errors: [{ messageId: 'crossPageObject' }],
      },
    ],
  },
);

ruleTester.run(
  'no-try-catch-in-page-objects',
  rules['no-try-catch-in-page-objects'],
  {
    valid: [
      {
        name: 'polling callback inside driver.wait',
        code: `
class A {
  async check() {
    await this.driver.wait(async () => {
      try { return await this.isReady(); } catch { return false; }
    }, 1000);
  }
}`,
      },
    ],
    invalid: [
      {
        code: `
class A {
  async check() {
    try { await this.driver.clickElement(this.button); } catch (e) { console.log(e); }
  }
}`,
        errors: [{ messageId: 'tryCatch' }],
      },
    ],
  },
);
