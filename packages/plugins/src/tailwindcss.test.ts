import { AsyncSeriesWaterfallHook } from '@umijs/bundler-utils/compiled/tapable';
import { EventEmitter } from 'events';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { crossSpawn } from 'umi/plugin-utils';
import tailwindcss from './tailwindcss';

jest.mock('umi/plugin-utils', () => ({
  crossSpawn: jest.fn(),
  winPath: (path: string) => path,
}));

test.each(['development', 'production'])(
  'generates the imported stylesheet before SSR compilation in %s',
  async (env) => {
    const cwd = mkdtempSync(join(tmpdir(), 'umi-tailwindcss-'));
    jest.useFakeTimers();
    try {
      const pkg = join(cwd, 'node_modules/tailwindcss/package.json');
      mkdirSync(dirname(pkg), { recursive: true });
      writeFileSync(
        pkg,
        JSON.stringify({ version: '3.4.19', bin: { tailwind: 'cli.js' } }),
      );
      jest.mocked(crossSpawn).mockImplementationOnce((_, args = []) => {
        const child = new EventEmitter();
        setTimeout(() => {
          const output = args[args.indexOf('-o') + 1];
          mkdirSync(dirname(output), { recursive: true });
          writeFileSync(output, '.flex { display: flex; }');
          if (env === 'production') child.emit('exit', 0);
        }, 1);
        return child as import('child_process').ChildProcess;
      });
      const api = {
        cwd,
        env,
        paths: { absTmpPath: join(cwd, '.umi') },
        EnableBy: { config: 'config' },
        describe: jest.fn(),
        modifyConfig: jest.fn(),
        chainWebpack: jest.fn(),
        onBeforeCompiler: jest.fn(),
        addEntryImports: jest.fn(),
        logger: { info: jest.fn() },
      };
      tailwindcss(api as any);
      const [{ source }] = api.addEntryImports.mock.calls[0][0]();

      // The SSR preset registers its compiler hook before project plugins.
      const compiler = new AsyncSeriesWaterfallHook<number>(['_']);
      compiler.tapPromise('ssr', async (value) => {
        expect(readFileSync(source, 'utf8')).toBe('.flex { display: flex; }');
        return value;
      });
      const hook = api.onBeforeCompiler.mock.calls[0][0];
      const { fn, before, stage } =
        typeof hook === 'function' ? { fn: hook } : hook;
      compiler.tapPromise(
        { name: 'tailwindcss', before, stage },
        async (value) => {
          await fn();
          return value;
        },
      );
      const done = compiler.promise(1);
      jest.advanceTimersByTime(500);
      await done;
    } finally {
      jest.useRealTimers();
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
