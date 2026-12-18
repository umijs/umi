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
import { addForkTSCheckerPlugin } from './forkTSCheckerPlugin';

async function getOptions(cwd: string, forkTSChecker = {}) {
  const config = new Config();
  await addForkTSCheckerPlugin({
    cwd,
    config,
    env: Env.production,
    userConfig: { forkTSChecker },
  });
  if (!config.plugins.has('fork-ts-checker-plugin')) return;
  return config.plugin('fork-ts-checker-plugin').get('args')[0];
}

test('skips the plugin when TypeScript checking is disabled', async () => {
  expect(await getOptions(__dirname, { typescript: false })).toBeUndefined();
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
