import childProcess, { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { getFileCreateInfo, getFileLastModifyInfo } from './getFileGitIno';

const createGitRepo = (cwd: string) => {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)),
  );
  env.GIT_CONFIG_GLOBAL = join(cwd, 'empty.gitconfig');
  env.GIT_CONFIG_NOSYSTEM = '1';
  writeFileSync(env.GIT_CONFIG_GLOBAL, '');
  jest.replaceProperty(process, 'env', env);

  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, env, stdio: 'pipe' });

  const commit = (
    name: string,
    author: string,
    email = 'route@example.com',
  ) => {
    writeFileSync(join(cwd, name), author);
    git('--literal-pathspecs', 'add', '--', name);
    git(
      '-c',
      `user.name=${author}`,
      '-c',
      `user.email=${email}`,
      'commit',
      '--no-gpg-sign',
      '-m',
      author,
    );
  };

  git('init');
  commit('index.ts', 'Umi Test', 'umi-test@example.com');
  return commit;
};

describe('getFileGitIno', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'umijs-utils-git-'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(cwd, { recursive: true, force: true });
  });

  test('preserves pipes in author metadata', async () => {
    const commit = createGitRepo(cwd);
    commit('page.ts', 'Lin | Web Team', 'lin@example.com');
    commit('page.ts', 'Sam | Docs', 'sam@example.com');

    await expect(getFileCreateInfo('page.ts', cwd)).resolves.toMatchObject({
      creator: 'Lin | Web Team',
      creatorEmail: 'lin@example.com',
    });
    await expect(getFileLastModifyInfo('page.ts', cwd)).resolves.toMatchObject({
      modifier: 'Sam | Docs',
      modifierEmail: 'sam@example.com',
    });
  });

  test('gets file create and last modify info', async () => {
    createGitRepo(cwd);

    await expect(getFileCreateInfo('index.ts', cwd)).resolves.toMatchObject({
      creator: 'Umi Test',
      creatorEmail: 'umi-test@example.com',
    });
    await expect(getFileLastModifyInfo('index.ts', cwd)).resolves.toMatchObject(
      {
        modifier: 'Umi Test',
        modifierEmail: 'umi-test@example.com',
      },
    );
  });

  test('keeps bracketed route history separate from matching siblings', async () => {
    const commit = createGitRepo(cwd);
    commit('[i]ndex.ts', 'Route');
    commit('index.ts', 'Later');

    const file = '[i]ndex.ts';
    const { creator } = await getFileCreateInfo(file, cwd);
    const { modifier } = await getFileLastModifyInfo(file, cwd);
    expect({ creator, modifier }).toEqual({
      creator: 'Route',
      modifier: 'Route',
    });
  });

  test.each(['GIT_GLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS'])(
    'reads an absolute file path when inheriting %s',
    async (key) => {
      const commit = createGitRepo(cwd);
      commit('index.ts', 'Later');
      const file = join(cwd, 'index.ts');
      jest.replaceProperty(process, 'env', { ...process.env, [key]: '1' });

      // Jest isolates process.env. Give real child processes the same default.
      const { spawn } = childProcess;
      jest
        .spyOn(childProcess, 'spawn')
        .mockImplementation((cmd, args, opts) =>
          spawn(cmd, args, { env: process.env, ...opts }),
        );

      const { creator } = await getFileCreateInfo(file, cwd);
      const { modifier } = await getFileLastModifyInfo(file, cwd);
      expect({ creator, modifier }).toEqual({
        creator: 'Umi Test',
        modifier: 'Later',
      });
      expect(process.env[key]).toBe('1');
    },
  );

  const testOrSkip = process.platform === 'win32' ? test.skip : test;

  testOrSkip(
    'does not execute shell metacharacters in file paths',
    async () => {
      const marker = join(cwd, 'pwned');
      const payload = `x;touch ${marker};#`;

      await getFileCreateInfo(payload, cwd).catch(() => {});
      expect(existsSync(marker)).toBe(false);

      await getFileLastModifyInfo(payload, cwd).catch(() => {});
      expect(existsSync(marker)).toBe(false);

      if (existsSync(marker)) {
        unlinkSync(marker);
      }
    },
  );
});
