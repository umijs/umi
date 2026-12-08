import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as execa from '../compiled/execa';
import installDeps from './installDeps';

jest.mock('../compiled/execa', () => ({ execaCommandSync: jest.fn() }));

let cwd: string;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'umi-install-deps-'));
  jest.spyOn(process, 'cwd').mockReturnValue(cwd);
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  (execa.execaCommandSync as jest.Mock).mockClear();
  rmSync(cwd, { recursive: true, force: true });
});

function lastCommand() {
  const calls = (execa.execaCommandSync as jest.Mock).mock.calls;
  return calls[calls.length - 1][0] as string;
}

test('yarn installs devDependencies with -D', () => {
  writeFileSync(join(cwd, 'yarn.lock'), '');
  installDeps({ opts: { devDependencies: ['jest'] }, cwd });
  expect(lastCommand()).toBe('yarn add -D jest');
});

test('pnpm installs devDependencies with -D', () => {
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), '');
  installDeps({ opts: { devDependencies: ['jest'] }, cwd });
  expect(lastCommand()).toBe('pnpm add -D jest');
});

test('npm installs devDependencies with --save-dev', () => {
  installDeps({ opts: { devDependencies: ['jest'] }, cwd });
  expect(lastCommand()).toBe('npm install --save-dev jest');
});
