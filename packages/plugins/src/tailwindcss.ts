import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { IApi } from 'umi';
import { crossSpawn, winPath } from 'umi/plugin-utils';

export default (api: IApi) => {
  api.describe({
    key: 'tailwindcss',
    config: {
      schema({ zod }) {
        return zod.record(zod.any());
      },
    },
    enableBy: api.EnableBy.config,
  });

  const outputPath = 'plugin-tailwindcss/tailwind.css';

  api.modifyConfig((memo) => {
    if (!memo.utoopack || !isTailwindV4({ cwd: api.cwd })) {
      return memo;
    }

    const ruleKey = '*.css';

    return {
      ...memo,
      utoopack: {
        ...memo.utoopack,
        module: {
          ...memo.utoopack?.module,
          rules: {
            [ruleKey]: {
              condition: {
                path: /(^|[\\\/])tailwind\.css$/,
              },
              loaders: [
                {
                  loader: getTailwindWebpackLoaderPath({ cwd: api.cwd }, api),
                  options: {
                    base: api.cwd,
                  },
                },
              ],
              as: '*.css',
            },
            ...memo.utoopack?.module?.rules,
          },
        },
      },
    };
  });

  api.chainWebpack((memo) => {
    if (!shouldUseTailwindWebpackLoader(api)) {
      return;
    }

    memo.module
      .rule('tailwindcss')
      .enforce('pre')
      .test(/(^|[\\\/])tailwind\.css$/)
      .use('tailwindcss-loader')
      .loader(getTailwindWebpackLoaderPath({ cwd: api.cwd }, api))
      .options({
        base: api.cwd,
      });
  });

  api.onBeforeCompiler(async () => {
    const inputPath = join(api.cwd, 'tailwind.css');
    const generatedPath = join(api.paths.absTmpPath, outputPath);
    const configPath = join(api.cwd, 'tailwind.config.js');

    if (isTailwindV4({ cwd: api.cwd })) {
      return;
    }

    const binPath = getTailwindBinPath({ cwd: api.cwd });

    if (process.env.IS_UMI_BUILD_WORKER) {
      return;
    }

    /** 透过子进程执行 tailwindcss，将生成的 css 写入 generatedPath */
    const run = (...extraArgs: string[]) =>
      crossSpawn(
        binPath,
        ['-c', configPath, '-i', inputPath, '-o', generatedPath, ...extraArgs],
        {
          stdio: 'inherit',
          cwd: process.env.APP_ROOT || api.cwd,
        },
      );

    api.logger.info('waiting for the first tailwindcss build');
    // Wait for the first build to finish before the bundler reads the CSS.
    await new Promise<void>((resolve, reject) => {
      const build = run();
      build.on('error', reject);
      build.on('exit', (code, signal) => {
        if (code === 0) return resolve();
        reject(
          new Error(`tailwindcss exited with ${signal || `code ${code}`}`),
        );
      });
    });
    // The CLI can exit with code 0 after printing a config or CSS error.
    if (!existsSync(generatedPath)) {
      throw new Error(`tailwindcss exited without generating ${generatedPath}`);
    }
    if (api.env !== 'development') return;

    const watcher = run('--watch=always');
    watcher.on('error', (m) => {
      api.logger.error('tailwindcss service encounter an error: ' + m);
    });
    watcher.on('exit', (code, signal) => {
      // stopped together with the dev server
      if (signal === 'SIGINT' || signal === 'SIGTERM') return;
      api.logger.error(
        `tailwindcss service exited with ${
          signal || `code ${code}`
        }, styles are no longer updated`,
      );
    });
    api.logger.info('tailwindcss service started');
  });

  /** 将生成的 css 文件加入到 import 中 */
  api.addEntryImports(() => {
    if (isTailwindV4({ cwd: api.cwd })) {
      return [{ source: winPath(join(api.cwd, 'tailwind.css')) }];
    }

    const generatedPath = winPath(join(api.paths.absTmpPath, outputPath));
    return [{ source: generatedPath }];
  });
};

function isTailwindV4(opts: { cwd: string }) {
  const pkgPath = require.resolve('tailwindcss/package.json', {
    paths: [opts.cwd],
  });
  const tailwind = require(pkgPath);
  return tailwind.version.startsWith('4');
}

function shouldUseTailwindWebpackLoader(api: IApi) {
  if (!isTailwindV4({ cwd: api.cwd })) {
    return false;
  }

  return Boolean(!api.config.utoopack && !api.config.vite && !api.config.mako);
}

function getTailwindBinPath(opts: { cwd: string }) {
  const pkgPath = require.resolve('tailwindcss/package.json', {
    paths: [opts.cwd],
  });
  const tailwindPath = require(pkgPath).bin['tailwind'];
  return join(dirname(pkgPath), tailwindPath);
}

function getTailwindWebpackLoaderPath(opts: { cwd: string }, api: IApi) {
  for (const cwd of [__dirname, opts.cwd]) {
    const loaderPath = tryResolveTailwindWebpackLoader(cwd);
    if (loaderPath) return loaderPath;
  }

  api.logger.error(
    'tailwindcss v4 with webpack or utoopack requires @tailwindcss/webpack',
  );
  process.exit(1);
}

function tryResolveTailwindWebpackLoader(cwd: string) {
  try {
    return require.resolve('@tailwindcss/webpack', {
      paths: [cwd],
    });
  } catch {
    return null;
  }
}
