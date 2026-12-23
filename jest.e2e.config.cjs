const { createConfig } = require('umi/test');

/** @type {import('umi/test').Config.InitialOptions} */
module.exports = {
  ...createConfig(),
  preset: 'jest-playwright-preset',
  setupFilesAfterEnv: ['expect-playwright'],
  testMatch: ['**/*.e2e.ts'],
  transformIgnorePatterns: ['/node_modules/', '/compiled/'],
  modulePathIgnorePatterns: [
    '<rootDir>/packages/.+/compiled',
    '<rootDir>/packages/.+/fixtures',
    '<rootDir>/test/.+/fixtures',
  ],
  moduleNameMapper: {
    'test-utils': '<rootDir>/test/lib/testUtils.ts',
  },
};
