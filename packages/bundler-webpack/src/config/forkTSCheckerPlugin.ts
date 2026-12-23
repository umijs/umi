import Config from '@umijs/bundler-webpack/compiled/webpack-5-chain';
import { Env, IConfig } from '../types';

interface IOpts {
  name?: string;
  config: Config;
  userConfig: IConfig;
  cwd: string;
  env: Env;
}

function resolveCheckerTypeScript(cwd: string) {
  const options = { paths: [cwd] };
  try {
    const pkg = require.resolve('typescript/package.json', options);
    if (parseInt(require(pkg).version, 10) < 7) {
      return require.resolve('typescript', options);
    }
  } catch (error: any) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }

  // fork-ts-checker v8 needs the classic API that TypeScript 7 no longer exports.
  return require.resolve('@typescript/typescript6');
}

export async function addForkTSCheckerPlugin(opts: IOpts) {
  const { config, cwd, userConfig } = opts;
  const options = userConfig.forkTSChecker;
  // v8 only accepts an object for `typescript` and has no other checkers.
  if (!options || options.typescript === false) return;

  const forkTSCheckerModule = require('fork-ts-checker-webpack-plugin');
  const ForkTSCheckerPlugin =
    forkTSCheckerModule.default || forkTSCheckerModule;
  config.plugin('fork-ts-checker-plugin').use(ForkTSCheckerPlugin, [
    {
      ...options,
      typescript: {
        ...options.typescript,
        typescriptPath:
          options.typescript?.typescriptPath ?? resolveCheckerTypeScript(cwd),
      },
    },
  ]);
}
