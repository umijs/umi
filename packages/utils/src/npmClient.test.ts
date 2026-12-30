import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { getNpmClient } from './npmClient';

jest.mock('chokidar/package.json', () => ({}));

describe('getNpmClient', () => {
  test.each([
    ['package-lock.json', 'https://registry.npmjs.org', 'npm'],
    ['npm-shrinkwrap.json', 'https://registry.npmjs.org', 'npm'],
    [undefined, 'https://registry.npmmirror.com', 'cnpm'],
    ['package-lock.json', 'https://registry.alibaba-inc.example', 'tnpm'],
  ] as const)(
    'detects the client with root lock %s and registry %s',
    (rootLock, registry, expected) => {
      const cwd = mkdtempSync(join(tmpdir(), 'umi-lock-'));
      try {
        mkdirSync(join(cwd, 'node_modules'));
        const lock = JSON.stringify({
          lockfileVersion: 3,
          packages: { 'node_modules/foo': { resolved: registry + '/foo.tgz' } },
        });
        writeFileSync(join(cwd, 'node_modules', '.package-lock.json'), lock);
        if (rootLock) writeFileSync(join(cwd, rootLock), lock);
        expect(getNpmClient({ cwd })).toBe(expected);
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    },
  );
});
