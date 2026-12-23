const { createConfig } = require('umi/test');

const cwd = process.cwd();

/** @type {import('umi/test').Config.InitialOptions} */
module.exports = {
  ...createConfig(),
  rootDir: cwd,
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  modulePathIgnorePatterns: [
    '<rootDir>/compiled',
    '<rootDir>/fixtures',
    '<rootDir>/bundles',
  ],
  transformIgnorePatterns: ['/node_modules/', '/compiled/'],
  cacheDirectory: `${cwd}/.jest-cache`,
};
