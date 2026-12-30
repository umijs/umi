import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { readDirFiles } from './readDirFiles';

test.each([/\.tmp$/g, /^.*\.tmp$/y])(
  'checks every path independently with %s',
  (pattern) => {
    const dir = mkdtempSync(join(tmpdir(), 'umi-exclude-'));
    try {
      mkdirSync(join(dir, 'sub'));
      for (const file of [
        'a.tmp',
        'b.tmp',
        'sub/c.tmp',
        'sub/d.tmp',
        'keep.ts',
        'skip.js',
      ]) {
        writeFileSync(join(dir, file), '');
      }
      pattern.lastIndex = 1;
      const options = { dir, exclude: [pattern, /\.js$/] };
      for (let i = 0; i < 2; i++) {
        expect(readDirFiles(options).map(({ name }) => name)).toEqual([
          'keep.ts',
        ]);
        expect(pattern.lastIndex).toBe(1);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
