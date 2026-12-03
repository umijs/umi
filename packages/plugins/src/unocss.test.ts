import { EventEmitter } from 'events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PassThrough } from 'stream';
import ts from 'typescript';
import { runInNewContext } from 'vm';

let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'umi-unocss-'));
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

function setup(env = 'development') {
  let complete!: () => void;
  let fail!: (error: Error) => void;
  const initialRun = Object.assign(
    new Promise<void>((resolve, reject) => {
      complete = resolve;
      fail = reject;
    }),
    { stdout: new PassThrough() },
  );
  const events = new EventEmitter();
  const watcher = Object.assign(Promise.resolve(), {
    once: events.once.bind(events),
  });
  const spawn = jest
    .fn()
    .mockReturnValueOnce(initialRun)
    .mockReturnValue(watcher);
  const { outputText } = ts.transpileModule(
    readFileSync(join(__dirname, 'unocss.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  );
  const exports: Record<string, any> = {};
  runInNewContext(outputText, {
    exports,
    process,
    require(id: string) {
      if (id === '@umijs/utils') return { execa: { execa: spawn } };
      if (id === 'umi/plugin-utils') return { winPath: (path: string) => path };
      return require(id);
    },
  });
  let start!: () => Promise<void>;
  const logger = { warn: jest.fn(), info: jest.fn(), error: jest.fn() };
  exports.default({
    cwd,
    env,
    paths: { cwd, absTmpPath: cwd },
    config: { unocss: { watch: ['src/**/*.tsx'] } },
    EnableBy: { config: 'config' },
    describe() {},
    onBeforeCompiler(callback: typeof start) {
      start = callback;
    },
    addEntryImports() {},
    logger,
  });
  const output = join(cwd, 'uno.css');
  return {
    start,
    initialRun,
    complete,
    fail,
    spawn,
    output,
    args: ['src/**/*.tsx', '--out-file', output],
    bin: join(cwd, 'node_modules/.bin/unocss'),
  };
}

test('waits for the initial stylesheet write before starting watch mode', async () => {
  const { start, initialRun, complete, spawn, output, args, bin } = setup();
  let ready = false;
  const pending = start().then(() => {
    ready = true;
  });
  initialRun.stdout.emit('data', Buffer.from('UnoCSS v66.6.7\n'));
  writeFileSync(output, '');
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(ready).toBe(false);
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn).toHaveBeenNthCalledWith(1, bin, args, { cwd, stdio: 'pipe' });
  writeFileSync(output, '.text-red-500 { color: red; }');
  complete();
  await pending;
  expect(spawn).toHaveBeenCalledTimes(2);
  expect(spawn).toHaveBeenNthCalledWith(2, bin, [...args, '--watch'], {
    cwd,
    stdio: 'pipe',
  });
});

test('accepts an empty but complete initial stylesheet', async () => {
  const { start, complete, output, spawn } = setup();
  const pending = start();
  writeFileSync(output, '');
  complete();
  await pending;
  expect(spawn).toHaveBeenCalledTimes(2);
});

test('propagates CLI startup failures', async () => {
  const { start, fail, spawn } = setup();
  const error = new Error('unocss executable not found');
  const pending = start();
  fail(error);
  await expect(pending).rejects.toBe(error);
  expect(spawn).toHaveBeenCalledTimes(1);
});

test('rejects a CLI that exits without producing CSS', async () => {
  const { start, complete, spawn } = setup();
  const pending = start();
  complete();
  await expect(pending).rejects.toThrow('UnoCSS exited without generating');
  expect(spawn).toHaveBeenCalledTimes(1);
});

test('production builds only run the one-shot generator', async () => {
  const { start, complete, spawn, args, bin } = setup('production');
  const pending = start();
  complete();
  await pending;
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn).toHaveBeenCalledWith(bin, args, { cwd, stdio: 'inherit' });
});
