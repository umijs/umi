import Config from '@umijs/bundler-webpack/compiled/webpack-5-chain';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Env } from '../types';

async function getPlugin(cwd: string, userConfig: import('../types').IConfig) {
  const { addForkTSCheckerPlugin } = require('./forkTSCheckerPlugin');
  const config = new Config();
  await addForkTSCheckerPlugin({
    cwd,
    config,
    env: Env.production,
    userConfig,
  });
  return config.plugins.get('fork-ts-checker-plugin');
}

async function getOptions(cwd: string, forkTSChecker = {}) {
  const plugin = await getPlugin(cwd, { forkTSChecker });
  return plugin.get('args')[0];
}

describe('lazy loading fork-ts-checker-webpack-plugin', () => {
  afterEach(() => {
    jest.resetModules();
    jest.dontMock('fork-ts-checker-webpack-plugin');
  });

  it.each([
    {},
    { forkTSChecker: false },
    { forkTSChecker: { typescript: false } },
  ])('does not load or register the plugin for %j', async (userConfig) => {
    const loader = jest.fn(() => jest.fn());
    jest.doMock('fork-ts-checker-webpack-plugin', loader);

    await jest.isolateModulesAsync(async () => {
      expect(await getPlugin(__dirname, userConfig)).toBeUndefined();
      expect(loader).not.toHaveBeenCalled();
    });
  });

  it.each(['commonjs', 'default'])(
    'loads and registers the %s export when enabled',
    async (format) => {
      const MockPlugin = jest.fn();
      const loader = jest.fn(() =>
        format === 'default' ? { default: MockPlugin } : MockPlugin,
      );
      jest.doMock('fork-ts-checker-webpack-plugin', loader);

      await jest.isolateModulesAsync(async () => {
        const plugin = await getPlugin(__dirname, { forkTSChecker: {} });
        expect(loader).toHaveBeenCalledTimes(1);
        expect(plugin.get('plugin')).toBe(MockPlugin);
      });
    },
  );
});

test('uses the classic compiler for projects on TypeScript 7', async () => {
  const options = await getOptions(__dirname);
  expect(options.typescript.typescriptPath).toBe(
    require.resolve('@typescript/typescript6'),
  );
  expect(require(options.typescript.typescriptPath).readConfigFile).toEqual(
    expect.any(Function),
  );
});

test('prefers the project compiler when it provides the classic API', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'umi-checker-'));
  try {
    const dir = join(cwd, 'node_modules', 'typescript');
    mkdirSync(dir, { recursive: true });
    const compiler = join(dir, 'index.js');
    writeFileSync(join(dir, 'package.json'), '{"version":"5.4.2"}');
    writeFileSync(compiler, 'throw new Error("loaded compiler eagerly");');
    const options = await getOptions(cwd);
    // Windows may use an 8.3 alias for the temporary directory.
    expect(realpathSync.native(options.typescript.typescriptPath)).toBe(
      realpathSync.native(compiler),
    );
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});

test('preserves explicit compiler paths and other checker options', async () => {
  const options = {
    async: false,
    typescript: Object.freeze({
      typescriptPath: '/custom/ts.js',
      memoryLimit: 4096,
    }),
  };
  expect(await getOptions(__dirname, options)).toEqual(options);
});
