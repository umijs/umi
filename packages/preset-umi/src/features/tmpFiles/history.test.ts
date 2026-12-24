/** @jest-environment jsdom */

import { Mustache, winPath } from '@umijs/utils';
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { join } from 'path';
import ts from 'typescript';
import { runInNewContext } from 'vm';

function loadHistory(historyPath: string) {
  const template = readFileSync(
    join(__dirname, '../../../templates/history.tpl'),
    'utf8',
  );
  const source = Mustache.render(template, { historyPath });
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const mod = { exports: {} as any };
  runInNewContext(outputText, { exports: mod.exports, require });
  return mod.exports;
}

test.each(['/app', '/app/'])(
  'query and hash strings keep the current pathname under %s',
  (basename) => {
    const generated = loadHistory('@umijs/history');
    generated.createHistory({
      type: 'memory',
      basename,
      initialEntries: ['/app/orders/42'],
    });
    const { history } = generated;
    history.push('?tab=items');
    expect(history.location).toMatchObject({
      pathname: '/app/orders/42',
      search: '?tab=items',
    });
    history.replace('#details');
    expect(history.location).toMatchObject({
      pathname: '/app/orders/42',
      hash: '#details',
    });
    history.push('');
    expect(history.location.pathname).toBe('/app/orders/42');
    history.push('/reports');
    expect(history.location.pathname).toBe('/app/reports');
  },
);

test('keeps the basename local to each history instance', () => {
  const generated = loadHistory('@umijs/history');
  generated.createHistory({ type: 'memory', basename: '/app/' });
  const app = generated.history;

  generated.createHistory({ type: 'memory' });
  generated.history.push('/orders');
  expect(generated.history.location.pathname).toBe('/orders');

  generated.createHistory({ type: 'memory', basename: '/admin' });
  app.replace({ pathname: '/profile' });
  expect(app.location.pathname).toBe('/app/profile');
});

test('forwards traversal calls to runtime history overrides', () => {
  const generated = loadHistory('@umijs/history');
  const navigator = generated.createHistory({
    type: 'memory',
    initialEntries: ['/first', '/second', '/third'],
  });
  const back = jest.spyOn(navigator, 'back');
  const forward = jest.spyOn(navigator, 'forward');
  const go = jest.spyOn(navigator, 'go');

  generated.history.back();
  expect(back).toHaveBeenCalledTimes(1);
  expect(generated.history.location.pathname).toBe('/second');

  generated.history.forward();
  expect(forward).toHaveBeenCalledTimes(1);
  expect(generated.history.location.pathname).toBe('/third');

  generated.history.go(-2);
  expect(go).toHaveBeenCalledWith(-2);
  expect(generated.history.location.pathname).toBe('/first');
});

test('keeps traversal methods saved before runtime overrides from recurring', () => {
  const generated = loadHistory('@umijs/history');
  const navigator = generated.createHistory({
    type: 'memory',
    initialEntries: ['/first', '/second', '/third'],
  });
  const { history } = generated;

  const savedBack = history.back;
  let backCalls = 0;
  navigator.back = () => {
    backCalls += 1;
    savedBack();
  };
  history.back();
  expect(backCalls).toBe(1);
  expect(history.location.pathname).toBe('/second');

  const savedForward = history.forward;
  let forwardCalls = 0;
  navigator.forward = () => {
    forwardCalls += 1;
    savedForward();
  };
  history.forward();
  expect(forwardCalls).toBe(1);
  expect(history.location.pathname).toBe('/third');

  const savedGo = history.go;
  let goCalls = 0;
  navigator.go = (delta) => {
    goCalls += 1;
    savedGo(delta);
  };
  history.go(-1);
  expect(goCalls).toBe(1);
  expect(history.location.pathname).toBe('/second');
});

test.each([
  { method: 'back', args: [], pathname: '/second' },
  { method: 'forward', args: [], pathname: '/fourth' },
  { method: 'go', args: [-2], pathname: '/first' },
])(
  'keeps direct overrides of history.$method local to the exported instance',
  ({ method, args, pathname }) => {
    const generated = loadHistory('@umijs/history');
    const navigator = generated.createHistory({
      type: 'memory',
      initialEntries: ['/first', '/second', '/third', '/fourth'],
      initialIndex: 2,
    });
    const { history } = generated;
    const original = navigator[method];
    const override = jest.fn(history[method]);
    history[method] = override;

    history[method](...args);
    expect(override).toHaveBeenCalledTimes(1);
    expect(history.location.pathname).toBe(pathname);
    expect(navigator[method]).toBe(original);

    generated.createHistory({ type: 'memory' });
    expect(generated.history[method]).not.toBe(override);
  },
);

const rendererRequire = createRequire(
  require.resolve('@umijs/renderer-react/package.json'),
);

test.each([
  ['history', 'browser'],
  ['@umijs/history', 'browser'],
  ['history', 'hash'],
  ['@umijs/history', 'hash'],
])(
  'preserves repeated leading slashes with %s in %s history',
  (library, type) => {
    const pathname = '//orders';
    const { href, origin } = window.location;
    window.history.replaceState(
      null,
      '',
      type === 'browser' ? `/.${pathname}` : `/#${pathname}`,
    );

    try {
      const generated = loadHistory(
        library === 'history'
          ? winPath(rendererRequire.resolve(library))
          : library,
      );
      const navigator = generated.createHistory({ type, basename: '/app' });
      generated.history.push('?tab=items');
      expect(generated.history.location).toMatchObject({
        pathname,
        search: '?tab=items',
      });

      navigator.replace({ pathname, hash: '#details' });
      expect(generated.history.location).toMatchObject({
        pathname,
        hash: '#details',
      });
      expect(window.location.origin).toBe(origin);
    } finally {
      window.history.replaceState(null, '', href);
    }
  },
);
