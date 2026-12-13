import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createPrerenderPool } from './prerenderPool';

let cwd: string;
let entry: string;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'umi-prerender-'));
  entry = join(cwd, 'server.cjs');
  writeFileSync(
    entry,
    `
    exports._markupGenerator = async path => {
      if (path === '/error') throw Error('render failed');
      if (path === '/crash') process.exit(23);
      if (path === '/pending') await new Promise(() => {});
      if (path === '/first') await new Promise(resolve => setTimeout(resolve, 30));
      return '<main>' + path + '</main>';
    };
  `,
  );
  writeFileSync(
    join(cwd, 'state.cjs'),
    `
    const seen = [];
    exports.begin = route => { global.current = route.path; };
    exports.capture = route => ({path: global.current, index: route.index});
    exports.restore = (state, route) => {
      if (route.path !== state.path || route.index !== state.index) throw Error('out of order');
      require('fs').appendFileSync(__dirname + '/restored', route.index + ' ' + state.path + '\\n');
    };
  `,
  );
});
afterEach(() => rmSync(cwd, { force: true, recursive: true }));

test('restores isolated worker state in route order and preserves per-route errors', async () => {
  const routes = ['/first', '/other', '/error', '/other'];
  const pool = createPrerenderPool(cwd, entry, routes, {
    count: 2,
    stateModule: './state.cjs',
  });
  try {
    for (const path of routes) {
      const result = await pool.next(path);
      if (path === '/error') {
        expect(result).toMatchObject({
          type: 'render-error',
          error: { message: 'render failed' },
        });
      } else {
        expect(result).toMatchObject({
          type: 'html',
          html: `<main>${path}</main>`,
        });
      }
    }
    expect(require('fs').readFileSync(join(cwd, 'restored'), 'utf8')).toBe(
      '0 /first\n1 /other\n3 /other\n',
    );
  } finally {
    await pool.close();
  }
});

test('rejects on worker crash and cancels outstanding renders', async () => {
  const pool = createPrerenderPool(cwd, entry, ['/pending', '/crash'], {
    count: 2,
  });
  try {
    await expect(pool.next('/pending')).rejects.toThrow(/exited unexpectedly/);
  } finally {
    await pool.close();
  }
});

test('closing the pool settles a pending route and is idempotent', async () => {
  const pool = createPrerenderPool(cwd, entry, ['/pending'], { count: 2 });
  const result = expect(pool.next('/pending')).rejects.toThrow(
    'Prerender pool closed',
  );
  await Promise.all([pool.close(), pool.close(), result]);
});

test('reports adapter failures separately from render failures', async () => {
  writeFileSync(
    join(cwd, 'state.cjs'),
    `exports.capture=()=>{throw Error('capture failed')}; exports.restore=()=>{};`,
  );
  const pool = createPrerenderPool(cwd, entry, ['/a', '/b'], {
    count: 2,
    stateModule: './state.cjs',
  });
  try {
    await expect(pool.next('/a')).rejects.toThrow('capture failed');
  } finally {
    await pool.close();
  }
});

test('rejects when the server entry cannot load', async () => {
  writeFileSync(entry, `throw Error('startup failed');`);
  const pool = createPrerenderPool(cwd, entry, ['/a'], { count: 2 });
  try {
    await expect(pool.next('/a')).rejects.toThrow('startup failed');
  } finally {
    await pool.close();
  }
});

test.each(['module.exports = {};', 'exports._markupGenerator = 42;'])(
  'treats an invalid renderer as a startup failure: %s',
  async (source) => {
    writeFileSync(entry, source);
    const pool = createPrerenderPool(cwd, entry, ['/a'], { count: 2 });
    try {
      await expect(pool.next('/a')).rejects.toThrow(/_markupGenerator/);
    } finally {
      await pool.close();
    }
  },
);

test('rejects a worker exit during the last asynchronous restore', async () => {
  writeFileSync(
    entry,
    `exports._markupGenerator = () => {
       setImmediate(() => process.exit(23));
       return 'html';
     };`,
  );
  writeFileSync(
    join(cwd, 'state.cjs'),
    `exports.capture = () => null;
     exports.restore = () => new Promise(resolve => setTimeout(resolve, 100));`,
  );
  const pool = createPrerenderPool(cwd, entry, ['/a'], {
    count: 2,
    stateModule: './state.cjs',
  });
  try {
    await expect(pool.next('/a')).rejects.toThrow(
      'exited unexpectedly (code 23)',
    );
  } finally {
    await pool.close();
  }
});

test('preserves DOMException messages thrown while rendering', async () => {
  writeFileSync(
    entry,
    `exports._markupGenerator = () => { throw new DOMException('render blocked', 'OperationError'); };`,
  );
  const pool = createPrerenderPool(cwd, entry, ['/a'], { count: 2 });
  try {
    await expect(pool.next('/a')).resolves.toMatchObject({
      type: 'render-error',
      error: {
        message: 'render blocked',
        stack: expect.stringContaining('OperationError: render blocked'),
      },
    });
  } finally {
    await pool.close();
  }
});

test('rejects state that cannot be transferred between threads', async () => {
  writeFileSync(
    join(cwd, 'state.cjs'),
    `exports.capture = () => () => {}; exports.restore = () => {};`,
  );
  const pool = createPrerenderPool(cwd, entry, ['/a'], {
    count: 2,
    stateModule: './state.cjs',
  });
  try {
    await expect(pool.next('/a')).rejects.toThrow(/could not be cloned/);
  } finally {
    await pool.close();
  }
});

test('rejects when asynchronous state restoration fails', async () => {
  writeFileSync(
    join(cwd, 'state.cjs'),
    `exports.capture = () => ({});
     exports.restore = async () => { throw Error('restore failed'); };`,
  );
  const pool = createPrerenderPool(cwd, entry, ['/a'], {
    count: 2,
    stateModule: './state.cjs',
  });
  try {
    await expect(pool.next('/a')).rejects.toThrow('restore failed');
  } finally {
    await pool.close();
  }
});

test.each(['exports.capture = () => {};', 'exports.restore = () => {};'])(
  'rejects incomplete state adapters',
  (source) => {
    writeFileSync(join(cwd, 'state.cjs'), source);
    expect(() =>
      createPrerenderPool(cwd, entry, ['/a'], {
        count: 2,
        stateModule: './state.cjs',
      }),
    ).toThrow('must export capture and restore functions');
  },
);
