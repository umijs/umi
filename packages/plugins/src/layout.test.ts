import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { runInNewContext } from 'vm';
import access from './access';
import layout from './layout';

async function renderMenu(routes: object, canView: jest.Mock) {
  const files: Record<string, string> = {};
  const api = {
    pkg: {},
    appData: { umi: { importSource: 'umi' }, routes: {} },
    paths: { absSrcPath: __dirname },
    config: { layout: {}, access: {} },
    ConfigChangeType: {},
    EnableBy: {},
    describe: jest.fn(),
    modifyAppData: jest.fn(),
    modifyConfig: jest.fn(),
    addLayouts: jest.fn(),
    addRuntimePluginKey: jest.fn(),
    addRuntimePlugin: jest.fn(),
    addTmpGenerateWatcherPaths: jest.fn(),
    isPluginEnable: jest.fn(),
    onGenerateFiles: jest.fn(),
    writeTmpFile({ path, content }: { path: string; content: string }) {
      files[path] = content;
    },
  };
  layout(api as any);
  access(api as any);
  const { pluginLayout } = api.modifyAppData.mock.calls[0][0](api.appData);
  for (const [generate] of api.onGenerateFiles.mock.calls) await generate();

  function load(file: string, imports: Record<string, any>) {
    const { outputText } = ts.transpileModule(files[file], {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    });
    const exports: Record<string, any> = {};
    runInNewContext(outputText, {
      exports,
      require: (id: string) => (id === 'react' ? React : imports[id]),
    });
    return exports;
  }

  const ProLayout = jest.fn((_props) => null);
  const { default: Layout } = load('Layout.tsx', {
    '@@/plugin-access': load('index.tsx', {
      './context': { AccessContext: React.createContext({ canView }) },
    }),
    [pluginLayout.pkgPath]: { ProLayout },
    './Exception': () => null,
    umi: {
      useLocation: () => ({ pathname: '/' }),
      useNavigate: jest.fn(),
      useAppData: () => ({
        clientRoutes: [{ id: 'ant-design-pro-layout', ...routes }],
        pluginManager: { applyPlugins: () => ({}) },
      }),
      matchRoutes: jest.fn(),
      Outlet: () => null,
    },
  });
  renderToStaticMarkup(React.createElement(Layout));
  return ProLayout.mock.calls[0][0].route;
}

test('maps and checks each nested layout route once', async () => {
  const canView = jest.fn(() => false);
  const page = { path: 'wrapped', originPath: '/orders', access: 'canView' };
  const pages = [page];
  const sections = [{ children: pages, routes: pages }];
  const menu = await renderMenu(
    { children: sections, routes: sections },
    canView,
  );

  expect(canView).toHaveBeenCalledTimes(1);
  expect(menu.routes).toBe(menu.children);
  expect(menu.routes[0].routes).toBe(menu.children[0].children);
  expect(menu.routes[0].routes[0]).toMatchObject({
    path: '/orders',
    unaccessible: true,
  });
  expect(menu.unaccessible).toBe(true);
  expect(page.path).toBe('wrapped');
  expect(page).not.toHaveProperty('unaccessible');
});

test('keeps independent route lists separate', async () => {
  const canView = jest.fn((route) => route.path === '/a');
  const children = [{ path: '/a', access: 'canView' }];
  const routes = [{ path: '/b', access: 'canView' }];
  const menu = await renderMenu({ routes: [{ children, routes }] }, canView);

  expect(canView).toHaveBeenCalledTimes(2);
  expect(menu.routes[0].children[0].unaccessible).toBe(false);
  expect(menu.routes[0].routes[0].unaccessible).toBe(true);
});
