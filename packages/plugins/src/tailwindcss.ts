import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { IApi } from 'umi';
import { crossSpawn, winPath } from 'umi/plugin-utils';

const CHECK_INTERVAL = 300;
const CHECK_TIMEOUT = process.env.CHECK_TIMEOUT
  ? parseInt(process.env.CHECK_TIMEOUT, 10)
  : 5;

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

  let tailwind: any = null;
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

  function generateCSS() {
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

    return new Promise<void>((resolve) => {
      /** 透过子进程建立 tailwindcss 服务，将生成的 css 写入 generatedPath */
      tailwind = crossSpawn(
        `${binPath}`,
        [
          '-c',
          configPath,
          '-i',
          inputPath,
          '-o',
          generatedPath,
          api.env === 'development' ? '--watch=always' : '',
        ],
        {
          stdio: 'inherit',
          cwd: process.env.APP_ROOT || api.cwd,
        },
      );
      tailwind.on('error', (m: any) => {
        api.logger.error('tailwindcss service encounter an error: ' + m);
      });
      if (api.env === 'production') {
        tailwind.on('exit', () => {
          api.logger.info('tailwindcss service exited');
          resolve();
        });
      } else {
        api.logger.info('tailwindcss service started');
        // wait for generatedPath to be created by interval
        const interval = setInterval(() => {
          if (existsSync(generatedPath)) {
            clearInterval(interval);
            resolve();
          }
        }, CHECK_INTERVAL);
        // throw error if not generated after 5s
        const timer = setTimeout(() => {
          if (!existsSync(generatedPath)) {
            clearInterval(timer);
            api.logger.error(
              `tailwindcss generate failed after ${CHECK_TIMEOUT} seconds, please check your tailwind.css and tailwind.config.js`,
            );
            process.exit(1);
          }
        }, CHECK_TIMEOUT * 1000);
      }
    });
  }

  // The server entry imports the generated stylesheet on the first build.
  api.onBeforeCompiler({ before: 'ssr', fn: generateCSS });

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
