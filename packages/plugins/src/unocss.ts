import { execa } from '@umijs/utils';
import { existsSync } from 'fs';
import { join } from 'path';
import { IApi } from 'umi';
import { winPath } from 'umi/plugin-utils';

export default (api: IApi) => {
  api.describe({
    key: 'unocss',
    config: {
      schema({ zod }) {
        return zod.object({
          watch: zod.array(zod.any()),
        });
      },
    },
    enableBy: api.EnableBy.config,
  });

  const outputPath = 'uno.css';

  api.onBeforeCompiler(async () => {
    if (process.env.IS_UMI_BUILD_WORKER) return;

    /** 由于 @unocss/cli 对设置文件进行了检查，因此加入需要 unocss.config.ts 设置的提示
     * https://github.com/antfu/unocss/blob/main/packages/cli/src/index.ts#L93 */
    if (!existsSync(join(api.paths.cwd, 'unocss.config.ts')))
      api.logger.warn(
        '请在项目目录中添加 unocss.config.ts 文件，并配置需要的 unocss presets，否则插件将没有效果！',
      );

    const generatedPath = join(api.paths.absTmpPath, outputPath);
    const binPath = join(api.cwd, 'node_modules/.bin/unocss');
    const watchDirs = api.config.unocss.watch || [];

    const isDev = api.env === 'development';
    const args = [...watchDirs, '--out-file', generatedPath];

    // Wait for the initial write to finish before the bundler reads the CSS.
    await execa.execa(binPath, args, {
      cwd: api.cwd,
      stdio: isDev ? 'pipe' : 'inherit',
    });
    if (!isDev) return;

    if (!existsSync(generatedPath)) {
      throw new Error(`UnoCSS exited without generating ${generatedPath}`);
    }

    const watcher = execa.execa(binPath, [...args, '--watch'], {
      cwd: api.cwd,
      stdio: 'pipe',
    });
    watcher.once('spawn', () => {
      api.logger.info('unocss watch mode is running!');
    });
    watcher.catch((error) => {
      if (!error.isCanceled && !error.signal) api.logger.error(error);
    });
  });

  /** 将生成的 css 文件加入到 import 中 */
  api.addEntryImports(() => {
    const generatedPath = winPath(join(api.paths.absTmpPath, outputPath));
    return [{ source: generatedPath }];
  });
};
