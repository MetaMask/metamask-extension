import { strict as assert } from 'assert';
import { test as pwTest } from '@playwright/test';
import { E2E_DRIVER } from '../../constants';
import FixtureBuilderV2 from '../../fixtures/fixture-builder-v2';
import { withFixtures } from '../../helpers';
import { getManifestVersion } from '../../set-manifest-flags';
import { PAGES } from '../../webdriver/driver';

const lavamoatTestScript = 'return globalThis.stateHooks.hasConsoleAccess();';

pwTest.describe('lavamoat', () => {
  pwTest(
    'the UI environment enforces the lavamoat policy',
    async (
      // eslint-disable-next-line no-empty-pattern
      {},
      testInfo,
    ) => {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
          driverType: E2E_DRIVER.PLAYWRIGHT,
          title: testInfo.titlePath.join(' '),
        },
        async ({ driver }) => {
          await driver.navigate(PAGES.HOME);
          assert.strictEqual(
            await driver.executeScript(lavamoatTestScript),
            false,
            'Expected LavaMoat to deny console access to @metamask/dummy-package in the UI',
          );
        },
      );
    },
  );

  pwTest(
    'the background environment enforces the lavamoat policy',
    async (
      // eslint-disable-next-line no-empty-pattern
      {},
      testInfo,
    ) => {
      await withFixtures(
        {
          fixtures: new FixtureBuilderV2().build(),
          driverType: E2E_DRIVER.PLAYWRIGHT,
          title: testInfo.titlePath.join(' '),
        },
        async ({ driver }) => {
          if (getManifestVersion() === 3) {
            // TODO: Offscreen support
            // await driver.navigate(PAGES.OFFSCREEN);
            // await assert.rejects(
            //   driver.executeScript(lavamoatErrorScript),
            //  lavamoatErrorPattern,
            // );

            await driver.navigate(PAGES.HOME);
            assert.strictEqual(
              await driver.executeScriptInExtensionServiceWorker(
                lavamoatTestScript,
              ),
              false,
              'Expected LavaMoat to deny console access to @metamask/dummy-package in the service worker',
            );
          } else {
            await driver.navigate(PAGES.BACKGROUND);
            assert.strictEqual(
              await driver.executeScript(lavamoatTestScript),
              false,
              'Expected LavaMoat to deny console access to @metamask/dummy-package in the background page',
            );
          }
        },
      );
    },
  );
});
