import { Variables } from '../lib/variables';
import { ENVIRONMENT } from './constants';
import { setEnvironmentVariables } from './set-environment-variables';

const SET_ENVIRONMENT_VARIABLES_DECLARED_VARIABLES = [
  'DEBUG',
  'IN_TEST',
  'INFURA_PROJECT_ID',
  'INFURA_ENV_KEY_REF',
  'INFURA_PROD_PROJECT_ID',
  'METAMASK_DEBUG',
  'SENTRY_DISTRIBUTED_TRACING_DISABLED',
  'METAMASK_BUILD_NAME',
  'METAMASK_BUILD_APP_ID',
  'METAMASK_BUILD_ICON',
  'METAMASK_ENVIRONMENT',
  'METAMASK_VERSION',
  'METAMASK_BUILD_TYPE',
  'NODE_ENV',
  'PHISHING_WARNING_PAGE_URL',
  'SEGMENT_WRITE_KEY',
  'SEGMENT_WRITE_KEY_REF',
  'SEGMENT_PROD_WRITE_KEY',
  'TEST_GAS_FEE_FLOWS',
  'CANONICAL_DEEP_LINK_HOST',
  'DEEP_LINK_HOSTS',
  'DEEP_LINK_PUBLIC_KEY',
  'SEEDLESS_ONBOARDING_ENABLED',
  'METAMASK_SHIELD_ENABLED',
  'PERPS_ENABLED',
  'QR_SYNC_ENABLED',
  'MM_MONEY_MPC_ADDRESS',
  'MM_MONEY_MPC_KEYRING_ENABLED',
  'COMPLIANCE_API_URL',
  'BRAZE_WEB_API_KEY',
  'BRAZE_DEV_WEB_API_KEY',
  'BRAZE_PROD_WEB_API_KEY',
  'BRAZE_SDK_ENDPOINT',
];

function getVariablesForSetEnvironmentVariables() {
  const variables = new Variables(SET_ENVIRONMENT_VARIABLES_DECLARED_VARIABLES);

  variables.set({
    DEBUG: false,
    INFURA_PROJECT_ID: 'direct-infura-project-id',
    INFURA_ENV_KEY_REF: 'INFURA_PROD_PROJECT_ID',
    INFURA_PROD_PROJECT_ID: 'prod-infura-project-id',
    METAMASK_DEBUG: false,
    SENTRY_DISTRIBUTED_TRACING_DISABLED: false,
    PHISHING_WARNING_PAGE_URL: 'https://example.test/',
    SEGMENT_WRITE_KEY: 'direct-segment-write-key',
    SEGMENT_WRITE_KEY_REF: 'SEGMENT_PROD_WRITE_KEY',
    SEGMENT_PROD_WRITE_KEY: 'prod-segment-write-key',
    TEST_GAS_FEE_FLOWS: false,
    CANONICAL_DEEP_LINK_HOST: 'deep-link.example.test',
    DEEP_LINK_HOSTS: 'deep-link.example.test,deep-link-alt.example.test',
    DEEP_LINK_PUBLIC_KEY: 'public-key',
    SEEDLESS_ONBOARDING_ENABLED: 'false',
    METAMASK_SHIELD_ENABLED: 'false',
    PERPS_ENABLED: 'false',
    QR_SYNC_ENABLED: 'false',
    MM_MONEY_MPC_ADDRESS: '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B',
    MM_MONEY_MPC_KEYRING_ENABLED: 'false',
    COMPLIANCE_API_URL: 'https://compliance.example.test',
    BRAZE_DEV_WEB_API_KEY: 'dev-braze-web-api-key',
    BRAZE_PROD_WEB_API_KEY: 'prod-braze-web-api-key',
    BRAZE_SDK_ENDPOINT: 'sdk.iad-07.braze.com',
  });

  return variables;
}

describe('setEnvironmentVariables', () => {
  it('does not inject OAuth client ID env vars', () => {
    const variables = getVariablesForSetEnvironmentVariables();

    variables.set('SEEDLESS_ONBOARDING_ENABLED', 'true');

    expect(() =>
      setEnvironmentVariables({
        buildName: 'MetaMask',
        isDevBuild: true,
        isTestBuild: false,
        buildType: 'main',
        environment: ENVIRONMENT.DEVELOPMENT,
        variables,
        version: '1.0.0',
      }),
    ).not.toThrow();

    expect(variables.isDeclared('GOOGLE_CLIENT_ID')).toBe(false);
    expect(variables.isDeclared('APPLE_CLIENT_ID')).toBe(false);
    expect(variables.isDeclared('TELEGRAM_CLIENT_ID')).toBe(false);
    expect(variables.get('METAMASK_BUILD_NAME')).toBe('MetaMask');
    expect(variables.get('METAMASK_BUILD_TYPE')).toBe('main');
  });

  it('enables Add Device Sync in test builds', () => {
    const variables = getVariablesForSetEnvironmentVariables();

    setEnvironmentVariables({
      buildName: 'MetaMask',
      isDevBuild: false,
      isTestBuild: true,
      buildType: 'main',
      environment: ENVIRONMENT.TESTING,
      variables,
      version: '1.0.0',
    });

    expect(variables.get('QR_SYNC_ENABLED')).toBe('true');
    expect(variables.get('IN_TEST')).toBe(true);
  });

  it('respects QR_SYNC_ENABLED from config for non-test builds', () => {
    const variables = getVariablesForSetEnvironmentVariables();

    variables.set('QR_SYNC_ENABLED', 'true');

    setEnvironmentVariables({
      buildName: 'MetaMask',
      isDevBuild: true,
      isTestBuild: false,
      buildType: 'main',
      environment: ENVIRONMENT.DEVELOPMENT,
      variables,
      version: '1.0.0',
    });

    expect(variables.get('QR_SYNC_ENABLED')).toBe('true');
  });

  for (const environment of [
    ENVIRONMENT.PRODUCTION,
    ENVIRONMENT.RELEASE_CANDIDATE,
  ]) {
    it(`uses the prod Braze key for main builds in ${environment}`, () => {
      const variables = getVariablesForSetEnvironmentVariables();

      setEnvironmentVariables({
        buildName: 'MetaMask',
        isDevBuild: false,
        isTestBuild: false,
        buildType: 'main',
        environment,
        variables,
        version: '1.0.0',
      });

      expect(variables.get('BRAZE_WEB_API_KEY')).toBe('prod-braze-web-api-key');
      expect(variables.get('BRAZE_SDK_ENDPOINT')).toBe('sdk.iad-07.braze.com');
    });
  }

  for (const { buildType, environment } of [
    { buildType: 'main', environment: ENVIRONMENT.DEVELOPMENT },
    { buildType: 'main', environment: ENVIRONMENT.PULL_REQUEST },
    { buildType: 'main', environment: ENVIRONMENT.STAGING },
    { buildType: 'main', environment: ENVIRONMENT.OTHER },
    { buildType: 'beta', environment: ENVIRONMENT.PRODUCTION },
    { buildType: 'flask', environment: ENVIRONMENT.PRODUCTION },
    { buildType: 'experimental', environment: ENVIRONMENT.PRODUCTION },
  ]) {
    it(`uses the dev Braze key for ${buildType} builds in ${environment}`, () => {
      const variables = getVariablesForSetEnvironmentVariables();

      setEnvironmentVariables({
        buildName: 'MetaMask',
        isDevBuild: environment === ENVIRONMENT.DEVELOPMENT,
        isTestBuild: false,
        buildType,
        environment,
        variables,
        version: '1.0.0',
      });

      expect(variables.get('BRAZE_WEB_API_KEY')).toBe('dev-braze-web-api-key');
      expect(variables.get('BRAZE_SDK_ENDPOINT')).toBe('sdk.iad-07.braze.com');
    });
  }

  it('disables Braze in test builds even if BRAZE_WEB_API_KEY is set', () => {
    const variables = getVariablesForSetEnvironmentVariables();
    variables.set('BRAZE_WEB_API_KEY', 'custom-braze-key');

    setEnvironmentVariables({
      buildName: 'MetaMask',
      isDevBuild: false,
      isTestBuild: true,
      buildType: 'main',
      environment: ENVIRONMENT.TESTING,
      variables,
      version: '1.0.0',
    });

    expect(variables.get('BRAZE_WEB_API_KEY')).toBeNull();
    expect(variables.get('BRAZE_SDK_ENDPOINT')).toBeNull();
  });

  it('respects an explicit BRAZE_WEB_API_KEY override in non-test builds', () => {
    const variables = getVariablesForSetEnvironmentVariables();
    variables.set('BRAZE_WEB_API_KEY', 'custom-braze-key');

    setEnvironmentVariables({
      buildName: 'MetaMask',
      isDevBuild: true,
      isTestBuild: false,
      buildType: 'main',
      environment: ENVIRONMENT.DEVELOPMENT,
      variables,
      version: '1.0.0',
    });

    expect(variables.get('BRAZE_WEB_API_KEY')).toBe('custom-braze-key');

    const disabledVariables = getVariablesForSetEnvironmentVariables();
    disabledVariables.set('BRAZE_WEB_API_KEY', null);

    setEnvironmentVariables({
      buildName: 'MetaMask',
      isDevBuild: true,
      isTestBuild: false,
      buildType: 'main',
      environment: ENVIRONMENT.DEVELOPMENT,
      variables: disabledVariables,
      version: '1.0.0',
    });

    expect(disabledVariables.get('BRAZE_WEB_API_KEY')).toBeNull();
  });
});
