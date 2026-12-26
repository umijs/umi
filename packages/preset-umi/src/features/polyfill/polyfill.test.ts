import { existsSync, readFileSync } from 'fs';
import { dirname } from 'path';
import { createContext, runInContext } from 'vm';
import polyfill from './polyfill';

function generateDefaultPolyfillCode(): string {
  let onGenerate: (() => void) | undefined;
  let writtenCode = '';
  const memo = { alias: {} as Record<string, string> };
  const api = {
    config: {} as Record<string, any>,
    describe: () => {},
    onGenerateFiles: (fn: () => void) => {
      onGenerate = fn;
    },
    writeTmpFile: ({ content }: { content: string }) => {
      writtenCode = content;
    },
    addPolyfillImports: () => {},
    modifyConfig: (fn: (memo: Record<string, any>) => void) => {
      fn(memo);
      Object.assign(api.config, memo);
    },
  };

  polyfill(api as any);
  expect(onGenerate).toBeDefined();
  onGenerate!();
  return writtenCode;
}

function runInIsolatedContext(
  entryFile: string,
  setupGlobals: string,
): (expression: string) => Promise<any> {
  const context = createContext({});
  runInContext(setupGlobals, context);

  const cache = new Map<string, any>();
  const loadModule = (filename: string): any => {
    const resolved = require.resolve(filename);
    if (cache.has(resolved)) {
      return cache.get(resolved).exports;
    }
    const module = { exports: {} as any };
    cache.set(resolved, module);
    const source = readFileSync(resolved, 'utf8');
    const wrapper = runInContext(
      `(function (require, module, exports) {\n${source}\n})`,
      context,
      { filename: resolved },
    );
    const localRequire = (request: string) => {
      return loadModule(
        require.resolve(request, {
          paths: [dirname(resolved)],
        }),
      );
    };
    wrapper(localRequire, module, module.exports);
    return module.exports;
  };

  loadModule(entryFile);
  return (expression: string) => runInContext(expression, context);
}

describe('polyfill plugin default imports', () => {
  test('all generated module files exist on disk', () => {
    const code = generateDefaultPolyfillCode();
    const imports = [...code.matchAll(/import\s+["']([^"']+)["'];?/g)].map(
      (m) => m[1],
    );
    expect(imports.length).toBeGreaterThan(0);
    for (const file of imports) {
      expect(existsSync(file)).toBe(true);
    }
  });

  test('generated Promise.try polyfill forwards callback arguments', async () => {
    const code = generateDefaultPolyfillCode();
    const imports = [...code.matchAll(/import\s+["']([^"']+)["'];?/g)].map(
      (m) => m[1],
    );
    const promiseTryModule = imports.find((file) =>
      /(?:es|esnext)\.promise\.try\.js$/.test(file),
    );
    expect(promiseTryModule).toBeTruthy();

    // Case 1: environment without native Promise.try
    const withoutNative = runInIsolatedContext(
      promiseTryModule!,
      `Promise.try = undefined;`,
    );
    expect(
      await withoutNative(
        `Promise.try(function (data) { return data[1]; }, ['id', 'CopyLocalImage'])`,
      ),
    ).toBe('CopyLocalImage');
    expect(
      await withoutNative(
        `Promise.try(function (a, b) { return a + b; }, 20, 22)`,
      ),
    ).toBe(42);

    // Case 2: environment with an older Promise.try implementation that drops extra arguments
    const withBrokenNative = runInIsolatedContext(
      promiseTryModule!,
      `Promise.try = function (fn) { return Promise.resolve().then(function () { return fn(); }); };`,
    );
    expect(
      await withBrokenNative(
        `Promise.try(function (data) { return data[1]; }, ['id', 'CopyLocalImage'])`,
      ),
    ).toBe('CopyLocalImage');
  });
});
