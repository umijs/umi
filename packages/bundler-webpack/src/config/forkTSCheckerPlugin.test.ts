import Config from '@umijs/bundler-webpack/compiled/webpack-5-chain';
import { mockRequire } from '../../../../test/lib/mockRequire';
import { Env } from '../types';

describe('addForkTSCheckerPlugin', () => {
  afterEach(() => {
    vi.resetModules();
  });

  it('does not load fork-ts-checker-webpack-plugin when forkTSChecker is not enabled', async () => {
    const loader = vi.fn(() => vi.fn());
    mockRequire({ 'fork-ts-checker-webpack-plugin': loader });
    const { addForkTSCheckerPlugin } = await import('./forkTSCheckerPlugin.js');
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

  it('lazily loads fork-ts-checker-webpack-plugin when forkTSChecker is configured', async () => {
    const MockPlugin = vi.fn();
    const loader = vi.fn(() => MockPlugin);
    mockRequire({ 'fork-ts-checker-webpack-plugin': loader });
    const { addForkTSCheckerPlugin } = await import('./forkTSCheckerPlugin.js');
    const config = new Config();
    const typescript: { enable: boolean; typescriptPath?: string } = {
      enable: true,
    };
    const userConfig = { forkTSChecker: { typescript } };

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
