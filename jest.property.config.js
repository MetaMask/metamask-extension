const baseConfig = require('./jest.config');

// The property tests run on release branches only (`yarn test:property`), so
// they are matched here and by no other Jest configuration.
module.exports = {
  ...baseConfig,
  collectCoverageFrom: undefined,
  reporters: ['default'],
  testMatch: ['<rootDir>/test/property/**/*.test.ts'],
  testTimeout: 120000,
};
