import { EventEmitter } from 'events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { crossSpawn } from 'umi/plugin-utils';
import tailwindcss from './tailwindcss';

jest.mock('umi/plugin-utils', () => ({
  crossSpawn: jest.fn(),
  winPath: (path: string) => path,
}));

const spawn = jest.mocked(crossSpawn);
let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'umi-tailwindcss-'));
  spawn.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
  rmSync(cwd, { recursive: true, force: true });
});

function setup(env = 'development') {
  const pkg = join(cwd, 'node_modules/tailwindcss/package.json');
  mkdirSync(dirname(pkg), { recursive: true });
  writeFileSync(
    pkg,
    JSON.stringify({ version: '3.4.19', bin: { tailwind: 'cli.js' } }),
  );
  const build = new EventEmitter();
  const watcher = new EventEmitter();
  spawn.mockReturnValueOnce(build as any).mockReturnValueOnce(watcher as any);
  const logger = { info: jest.fn(), error: jest.fn() };
  const onBeforeCompiler = jest.fn();
  tailwindcss({
    cwd,
    env,
    paths: { absTmpPath: join(cwd, '.umi') },
    EnableBy: { config: 'config' },
    describe() {},
    modifyConfig() {},
    chainWebpack() {},
    onBeforeCompiler,
    addEntryImports() {},
    logger,
  } as any);
  const output = join(cwd, '.umi/plugin-tailwindcss/tailwind.css');
  return {
    start: onBeforeCompiler.mock.calls[0][0] as () => Promise<void>,
    build,
    watcher,
    logger,
    finish() {
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, '.flex { display: flex; }');
      build.emit('exit', 0, null);
    },
    args: [
      '-c',
      join(cwd, 'tailwind.config.js'),
      '-i',
      join(cwd, 'tailwind.css'),
      '-o',
      output,
    ],
  };
}

test('waits for a slow first build before starting watch mode', async () => {
  jest.useFakeTimers();
  const exit = jest.spyOn(process, 'exit').mockReturnValue(undefined as never);
  try {
    const { start, finish, args } = setup();
    const ready = jest.fn();
    const pending = start().then(ready);
    await jest.advanceTimersByTimeAsync(60 * 1000);
    expect(exit).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0][1]).toEqual(args);

    finish();
    await pending;
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn.mock.calls[1][1]).toEqual([...args, '--watch=always']);
  } finally {
    exit.mockRestore();
  }
});

test.each(['development', 'production'])(
  'rejects when the first build fails in %s',
  async (env) => {
    const { start, build } = setup(env);
    const pending = start();
    build.emit('exit', 1, null);
    await expect(pending).rejects.toThrow('tailwindcss exited with code 1');
    expect(spawn).toHaveBeenCalledTimes(1);
  },
);

test('rejects when the first build exits cleanly without css', async () => {
  const { start, build } = setup();
  const pending = start();
  build.emit('exit', 0, null);
  await expect(pending).rejects.toThrow('exited without generating');
  expect(spawn).toHaveBeenCalledTimes(1);
});

test('rejects when the first build is killed', async () => {
  const { start, build } = setup();
  const pending = start();
  build.emit('exit', null, 'SIGKILL');
  await expect(pending).rejects.toThrow('tailwindcss exited with SIGKILL');
});

test('rejects when the cli cannot be started', async () => {
  const { start, build } = setup();
  const pending = start();
  const error = new Error('spawn ENOENT');
  build.emit('error', error);
  await expect(pending).rejects.toBe(error);
  expect(spawn).toHaveBeenCalledTimes(1);
});

test('logs watcher errors without failing the dev server', async () => {
  const { start, finish, watcher, logger } = setup();
  const pending = start();
  finish();
  await pending;
  watcher.emit('error', new Error('spawn EMFILE'));
  expect(logger.error).toHaveBeenCalledWith(
    expect.stringContaining('spawn EMFILE'),
  );
});

test.each([
  [1, null, 1],
  [0, null, 1],
  [null, 'SIGKILL', 1],
  [null, 'SIGINT', 0],
  [null, 'SIGTERM', 0],
])(
  'reports a watcher that stops on its own (code %s, signal %s)',
  async (code, signal, errors) => {
    const { start, finish, watcher, logger } = setup();
    const pending = start();
    finish();
    await pending;
    watcher.emit('exit', code, signal);
    expect(logger.error).toHaveBeenCalledTimes(errors);
  },
);

test('production builds do not start watch mode', async () => {
  const { start, finish, args } = setup('production');
  const pending = start();
  finish();
  await pending;
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn.mock.calls[0][1]).toEqual(args);
});
