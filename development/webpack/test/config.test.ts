import { syncBuiltinESMExports } from 'node:module';
import fs from 'node:fs';
import process from 'node:process';
import { describe, it, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert';
import { resolve } from 'node:path';
import packageJson from '../../../package.json' with { type: 'json' };
import { loadBuildTypesConfig } from '../../lib/build-type.ts';
import * as config from '../utils/config.ts';
import { parseArgv } from '../utils/cli.ts';
import { VARIABLES_REQUIRED_IN_PRODUCTION } from '../utils/constants.ts';

const { version } = packageJson;

describe('./utils/config.ts', () => {
  // variables logic is complex, and is "owned" mostly by the other build
  // system, so we don't check for everything, just that the interface is
  // behaving
  describe('variables', () => {
    const originalEnv = { ...process.env };
    const originalReadFileSync = fs.readFileSync;
    function mockRc(
      env: Record<string, string> = {},
      prodEnv: Record<string, string> = {},
    ) {
      mock.method(fs, 'readFileSync', (path: string, options: object) => {
        // mock the rc files as users might have customized it which may break our tests
        if (path === resolve(import.meta.dirname, '../../../.metamaskrc')) {
          return `
            ${Object.entries(env)
              .map(([key, value]) => `${key}=${value}`)
              .join('\n')}
            `;
        } else if (
          path === resolve(import.meta.dirname, '../../../.metamaskprodrc')
        ) {
          return `
            ${Object.entries(prodEnv)
              .map(([key, value]) => `${key}=${value}`)
              .join('\n')}
            `;
        }
        return originalReadFileSync(path, options);
      });
      syncBuiltinESMExports();
    }
    beforeEach(() => {
      process.env = {};
    });

    afterEach(() => {
      process.env = { ...originalEnv };
      mock.restoreAll();
      syncBuiltinESMExports();
    });

    it('should return valid build variables for the default build', () => {
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv([], buildTypes);
      const { variables, safeVariables } = config.getVariables(
        args,
        buildTypes,
      );

      assert.strictEqual(variables.get('METAMASK_VERSION'), version);
      assert.strictEqual(variables.get('IN_TEST'), args.test);
      assert.strictEqual(variables.get('METAMASK_BUILD_TYPE'), args.type);
      assert.strictEqual(variables.get('NODE_ENV'), args.mode);
    });

    it('should prefer .metamaskprodrc over .metamaskrc', () => {
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv([], buildTypes);
      const defaultVars = config.getVariables(args, buildTypes);

      // verify the default value of the main build is false
      assert.strictEqual(defaultVars.variables.get('ALLOW_LOCAL_SNAPS'), false);

      mockRc({ ALLOW_LOCAL_SNAPS: 'false' }, { ALLOW_LOCAL_SNAPS: 'true' });

      const overrides = config.getVariables(args, buildTypes);

      // verify the value of the main build is set to the value in .metamaskprodrc
      assert.strictEqual(overrides.variables.get('ALLOW_LOCAL_SNAPS'), true);
    });

    it('should prefer .metamaskrc variables over builds.yml', () => {
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv([], buildTypes);
      const defaultVars = config.getVariables(args, buildTypes);

      // verify the default value of the main build is false
      assert.strictEqual(defaultVars.variables.get('ALLOW_LOCAL_SNAPS'), false);

      mockRc({ ALLOW_LOCAL_SNAPS: 'true' });

      const overrides = config.getVariables(args, buildTypes);

      // verify the value of the main build is set to the value in .metamaskrc
      assert.strictEqual(overrides.variables.get('ALLOW_LOCAL_SNAPS'), true);
    });

    it('should return valid build variables for a non-default build', () => {
      // required by the `beta` build type
      mockRc({ SEGMENT_BETA_WRITE_KEY: '.' });
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv(
        ['--type', 'beta', '--test', '--mode', 'production'],
        buildTypes,
      );
      const { variables } = config.getVariables(args, buildTypes);
      assert.strictEqual(
        variables.get('METAMASK_VERSION'),
        `${version}-${args.type}.0`,
      );
      assert.strictEqual(variables.get('IN_TEST'), args.test);
      assert.strictEqual(variables.get('METAMASK_BUILD_TYPE'), args.type);
      assert.strictEqual(variables.get('NODE_ENV'), args.mode);
    });

    it("should handle true/false/null/'' in rc", () => {
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv([], buildTypes);

      mockRc({
        TESTING_TRUE: 'true',
        TESTING_FALSE: 'false',
        TESTING_NULL: 'null',
        TESTING_MISC: 'MISC',
        TESTING_EMPTY_STRING: '',
      });

      const { variables } = config.getVariables(args, buildTypes);

      assert.strictEqual(variables.get('TESTING_TRUE'), true);
      assert.strictEqual(variables.get('TESTING_FALSE'), false);
      assert.strictEqual(variables.get('TESTING_NULL'), null);
      assert.strictEqual(variables.get('TESTING_MISC'), 'MISC');
      assert.strictEqual(variables.get('TESTING_EMPTY_STRING'), null);
    });

    it('includes null values and omits undefined values in safeVariables', () => {
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv(['--mode', 'production'], buildTypes);

      mockRc({
        TESTING_NULL: 'null',
        TESTING_EMPTY_STRING: '',
      });

      const { variables, safeVariables } = config.getVariables(
        args,
        buildTypes,
      );

      assert.strictEqual(variables.get('TESTING_NULL'), null);
      assert.strictEqual(variables.get('TESTING_EMPTY_STRING'), null);
      assert.strictEqual(variables.get('DEBUG'), undefined);
      assert.strictEqual(safeVariables.TESTING_NULL, 'null');
      assert.strictEqual(safeVariables.TESTING_EMPTY_STRING, 'null');
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(safeVariables, 'DEBUG'),
        false,
      );
    });

    it('should return buildEnvVarDeclarations with keys from activeBuild.env and buildConfig.env', () => {
      mockRc();
      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv([], buildTypes);
      const { buildEnvVarDeclarations } = config.getVariables(args, buildTypes);

      // Verify it includes keys from the main build type's env (e.g., INFURA_PROD_PROJECT_ID)
      assert.ok(
        buildEnvVarDeclarations.has('INFURA_PROD_PROJECT_ID'),
        'should include build type specific env vars',
      );

      // Verify it includes keys from the global buildConfig.env (e.g., SENTRY_DSN)
      assert.ok(
        buildEnvVarDeclarations.has('SENTRY_DSN'),
        'should include global config env vars',
      );
    });

    it('should throw when production environment is missing required variables', () => {
      const rcVars: Record<string, string> = {};
      mockRc(rcVars);
      // Some variables require more specific values because
      // setEnvironmentVariables resolves them before webpack's generic
      // production validation runs.
      rcVars.INFURA_PROD_PROJECT_ID = 'dd98248f370d4063b81c0299f919dc11';
      rcVars.INFURA_ENV_KEY_REF = 'INFURA_PROD_PROJECT_ID';
      rcVars.SEGMENT_WRITE_KEY_REF = 'SEGMENT_PROD_WRITE_KEY';
      rcVars.SEGMENT_PROD_WRITE_KEY = 'SEGMENT_PROD_WRITE_KEY';

      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv(
        ['--env', 'production', '--validateEnv'],
        buildTypes,
      );

      assert.throws(
        () => config.getVariables(args, buildTypes),
        (error: Error) => {
          assert.ok(
            error.message.includes(
              'Some variables required to build production target are not defined',
            ),
          );
          return true;
        },
      );
    });

    it('should not throw when production environment is missing required variables if --validateEnv is false', () => {
      const rcVars: Record<string, string> = {};
      mockRc(rcVars);
      // Some variables require definitions because of additional validation
      // happening in setEnvironmentVariables
      rcVars.SEEDLESS_ONBOARDING_ENABLED = 'false';
      rcVars.INFURA_PROD_PROJECT_ID = 'dd98248f370d4063b81c0299f919dc11';
      rcVars.INFURA_ENV_KEY_REF = 'INFURA_PROD_PROJECT_ID';
      rcVars.SEGMENT_WRITE_KEY_REF = 'SEGMENT_PROD_WRITE_KEY';
      rcVars.SEGMENT_PROD_WRITE_KEY = 'SEGMENT_PROD_WRITE_KEY';

      const buildTypes = loadBuildTypesConfig();
      const { args } = parseArgv(
        ['--env', 'production', '--validateEnv', 'false'],
        buildTypes,
      );

      assert.doesNotThrow(() => config.getVariables(args, buildTypes));
    });

    it('should not throw when all required production variables are defined', () => {
      const requiredVars = VARIABLES_REQUIRED_IN_PRODUCTION.main;
      const buildTypes = loadBuildTypesConfig();

      const rcVars: Record<string, string> = {};
      for (const varName of requiredVars) {
        rcVars[varName] = 'test-value';
      }

      mockRc(rcVars);

      const { args } = parseArgv(
        ['--env', 'production', '--validateEnv'],
        buildTypes,
      );

      assert.doesNotThrow(() => config.getVariables(args, buildTypes));
    });

    it('should not validate production variables when environment is not production', () => {
      mockRc();
      const buildTypes = loadBuildTypesConfig();

      const { args: devArgs } = parseArgv([], buildTypes);
      assert.doesNotThrow(() => config.getVariables(devArgs, buildTypes));

      const { args: stagingArgs } = parseArgv(['--env', 'staging'], buildTypes);
      assert.doesNotThrow(() => config.getVariables(stagingArgs, buildTypes));
    });

    it('resolves Braze dev, prod, test, and override config from builds.yml', () => {
      const prodRequiredVars: Record<string, string> = {};
      for (const varName of [
        ...VARIABLES_REQUIRED_IN_PRODUCTION.main,
        ...VARIABLES_REQUIRED_IN_PRODUCTION.beta,
      ]) {
        prodRequiredVars[varName] = 'test-value';
      }
      mockRc(prodRequiredVars);
      const buildTypes = loadBuildTypesConfig();

      const devVars = config.getVariables(
        parseArgv([], buildTypes).args,
        buildTypes,
      ).variables;
      assert.strictEqual(
        devVars.get('BRAZE_WEB_API_KEY'),
        '08ba0dad-971b-40fb-98ad-4db2fcc481d9',
      );
      assert.strictEqual(
        devVars.get('BRAZE_SDK_ENDPOINT'),
        'sdk.iad-07.braze.com',
      );

      const prVars = config.getVariables(
        parseArgv(['--mode', 'production', '--env', 'pull-request'], buildTypes)
          .args,
        buildTypes,
      ).variables;
      assert.strictEqual(
        prVars.get('BRAZE_WEB_API_KEY'),
        '08ba0dad-971b-40fb-98ad-4db2fcc481d9',
      );

      const betaProdVars = config.getVariables(
        parseArgv(
          ['--type', 'beta', '--mode', 'production', '--env', 'production'],
          buildTypes,
        ).args,
        buildTypes,
      ).variables;
      assert.strictEqual(
        betaProdVars.get('BRAZE_WEB_API_KEY'),
        '08ba0dad-971b-40fb-98ad-4db2fcc481d9',
      );

      const prodVars = config.getVariables(
        parseArgv(['--mode', 'production', '--env', 'production'], buildTypes)
          .args,
        buildTypes,
      ).variables;
      assert.strictEqual(
        prodVars.get('BRAZE_WEB_API_KEY'),
        '2a7bbe23-0317-4017-a7d6-7f85d39cf888',
      );
      assert.strictEqual(
        prodVars.get('BRAZE_SDK_ENDPOINT'),
        'sdk.iad-07.braze.com',
      );

      const rcVars = config.getVariables(
        parseArgv(
          ['--mode', 'production', '--env', 'release-candidate'],
          buildTypes,
        ).args,
        buildTypes,
      ).variables;
      assert.strictEqual(
        rcVars.get('BRAZE_WEB_API_KEY'),
        '2a7bbe23-0317-4017-a7d6-7f85d39cf888',
      );

      const testVars = config.getVariables(
        parseArgv(['--test', '--mode', 'production'], buildTypes).args,
        buildTypes,
      ).variables;
      assert.strictEqual(testVars.get('BRAZE_WEB_API_KEY'), null);
      assert.strictEqual(testVars.get('BRAZE_SDK_ENDPOINT'), null);

      mockRc({ BRAZE_WEB_API_KEY: '' });
      const disabledVars = config.getVariables(
        parseArgv([], buildTypes).args,
        buildTypes,
      ).variables;
      assert.strictEqual(disabledVars.get('BRAZE_WEB_API_KEY'), null);
    });
  });
});
