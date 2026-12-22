import Config from '@umijs/bundler-webpack/compiled/webpack-5-chain';
import { Env } from '../types';

describe('addForkTSCheckerPlugin', () => {
  afterEach(() => {
    jest.resetModules();
    jest.dontMock('fork-ts-checker-webpack-plugin');
  });

  it('does not load fork-ts-checker-webpack-plugin when forkTSChecker is not enabled', async () => {
    const loader = jest.fn();
    jest.doMock('fork-ts-checker-webpack-plugin', () => {
      loader();
      return jest.fn();
    });

    await jest.isolateModulesAsync(async () => {
      const { addForkTSCheckerPlugin } = require('./forkTSCheckerPlugin');
      const config = new Config();

      await addForkTSCheckerPlugin({
        config,
        userConfig: {},
        cwd: process.cwd(),
        env: Env.development,
      });

      expect(loader).not.toHaveBeenCalled();
      expect(config.plugins.has('fork-ts-checker-plugin')).toBe(false);
    });
  });

  it('lazily loads fork-ts-checker-webpack-plugin when forkTSChecker is configured', async () => {
    const MockPlugin = jest.fn();
    const loader = jest.fn(() => MockPlugin);
    jest.doMock('fork-ts-checker-webpack-plugin', () => loader());

    await jest.isolateModulesAsync(async () => {
      const { addForkTSCheckerPlugin } = require('./forkTSCheckerPlugin');
      const config = new Config();
      const userConfig = {
        forkTSChecker: {
          typescript: { enable: true },
        },
      };

      await addForkTSCheckerPlugin({
        config,
        userConfig,
        cwd: process.cwd(),
        env: Env.development,
      });

      expect(loader).toHaveBeenCalledTimes(1);
      expect(config.plugins.has('fork-ts-checker-plugin')).toBe(true);
      expect(userConfig.forkTSChecker.typescript.typescriptPath).toBe(
        require.resolve('typescript'),
      );
    });
  });
});
