/** @jest-environment jsdom */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';
import { runInNewContext } from 'vm';
import initialState from './initial-state';

jest.mock('umi', () => ({ RUNTIME_TYPE_FILE_NAME: 'runtimeConfig.d.ts' }));
jest.mock('umi/plugin-utils', () => ({}));

let root: import('react-dom/client').Root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

function mountModel() {
  const api = {
    EnableBy: { config: 'config' },
    config: { initialState: {} },
    appData: { appJS: { exports: ['getInitialState'] } },
    describe: jest.fn(),
    register: jest.fn(),
    addRuntimePluginKey: jest.fn(),
    addRuntimePlugin: jest.fn(),
    onGenerateFiles: jest.fn(),
    writeTmpFile: jest.fn(),
  };
  initialState(api as any);
  api.onGenerateFiles.mock.calls[0][0]();
  const [file] = api.writeTmpFile.mock.calls.find(
    ([file]) => file.path === '@@initialState.ts',
  );
  const { outputText } = ts.transpileModule(file.content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2019,
    },
  });
  const pending: {
    resolve: (value: string) => void;
    reject: (error: Error) => void;
  }[] = [];
  const getInitialState = () =>
    new Promise<string>((resolve, reject) => {
      pending.push({ resolve, reject });
    });
  const model: Record<string, any> = {};
  runInNewContext(outputText, {
    exports: model,
    require: (id: string) =>
      id === '@/app' ? { getInitialState } : require(id),
  });

  let state: any;
  function App() {
    state = model.default();
    return null;
  }
  act(() => root.render(React.createElement(App)));
  return { pending, current: () => state };
}

test('the first load cannot overwrite a newer refresh', async () => {
  const { pending, current } = mountModel();
  act(() => {
    void current().refresh();
  });
  await act(async () => pending[1].resolve('new'));
  await act(async () => pending[0].resolve('old'));
  expect(current().initialState).toBe('new');
  expect(current().loading).toBe(false);
});

test('only the latest refresh can report an error or stop loading', async () => {
  const { pending, current } = mountModel();
  act(() => {
    void current().refresh();
  });
  await act(async () => pending[0].reject(new Error('old')));
  expect(current().loading).toBe(true);
  expect(current().error).toBeUndefined();
  const error = new Error('current');
  await act(async () => pending[1].reject(error));
  expect(current().loading).toBe(false);
  expect(current().error).toBe(error);
});

test('an in-flight refresh cannot restore a signed-out user', async () => {
  const { pending, current } = mountModel();
  await act(async () => pending[0].resolve('user'));
  act(() => {
    void current().refresh();
  });
  await act(() => current().setInitialState(undefined));
  await act(async () => pending[1].resolve('user'));
  expect(current().initialState).toBeUndefined();
  expect(current().loading).toBe(false);
});
