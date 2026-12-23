/** @jest-environment jsdom */
import { Mustache } from '@umijs/utils';
import { readFileSync } from 'fs';
import { join } from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';
import { runInNewContext } from 'vm';

function loadLocale(useLocalStorage: boolean, separator = '-') {
  const template = readFileSync(
    join(__dirname, '../templates/locale/localeExports.tpl'),
    'utf8',
  );
  const source = Mustache.render(template, {
    DefaultLocale: JSON.stringify(`en${separator}US`),
    UseLocalStorage: useLocalStorage,
    BaseSeparator: separator,
    LocaleList: ['en-US', 'fr-FR'].map((locale) => ({
      name: locale.replace('-', separator),
      locale,
    })),
    EventEmitterPkg: 'event-emitter',
    reactIntlPkgPath: 'react-intl',
    warningPkgPath: 'warning',
  });
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2019,
      esModuleInterop: true,
    },
  });
  const localeExports: Record<string, any> = {};
  runInNewContext(outputText, {
    exports: localeExports,
    window,
    navigator,
    localStorage,
    Event,
    require(id: string) {
      if (id === '../core/plugin') {
        return {
          getPluginManager: () => ({
            applyPlugins: ({ initialValue }: any) => initialValue,
          }),
        };
      }
      return require(id);
    },
  });
  return localeExports;
}

afterEach(() => localStorage.clear());

test('switches languages in both directions without using localStorage', () => {
  localStorage.setItem('umi_locale', 'previous');
  const { setLocale, getLocale, getIntl, event, LANG_CHANGE_EVENT } =
    loadLocale(false);
  const onChange = jest.fn();
  event.on(LANG_CHANGE_EVENT, onChange);
  expect(getLocale()).toBe('en-US');
  setLocale('fr-FR', false);
  expect(getLocale()).toBe('fr-FR');
  expect(getIntl().locale).toBe('fr-FR');
  setLocale('en-US', false);
  expect(getIntl().locale).toBe('en-US');
  expect(onChange.mock.calls).toEqual([['fr-FR'], ['en-US']]);
  expect(localStorage.getItem('umi_locale')).toBe('previous');
});

test('reads and updates the stored language when persistence is enabled', () => {
  localStorage.setItem('umi_locale', 'fr-FR');
  const { setLocale, getLocale } = loadLocale(true);
  expect(getLocale()).toBe('fr-FR');
  setLocale('en-US', false);
  expect(localStorage.getItem('umi_locale')).toBe('en-US');
  expect(getLocale()).toBe('en-US');
});

test.each(['-', '_'])(
  'updates the active locale when adding messages with separator %s',
  (separator) => {
    const { addLocale, setLocale, getIntl, event, LANG_CHANGE_EVENT } =
      loadLocale(false, separator);
    const active = `fr${separator}FR`;
    setLocale(active, false);
    const onChange = jest.fn();
    event.on(LANG_CHANGE_EVENT, onChange);

    addLocale(`en${separator}US`, { greeting: 'Hello' });
    expect(onChange).not.toHaveBeenCalled();
    expect(getIntl().locale).toBe('fr-FR');

    addLocale(active, { greeting: 'Bonjour' });
    expect(onChange.mock.calls).toEqual([[active]]);
    expect(getIntl().messages.greeting).toBe('Bonjour');
  },
);

test('SelectLang follows locale changes made outside the dropdown', () => {
  const locale = loadLocale(false);
  const template = readFileSync(
    join(__dirname, '../templates/locale/SelectLang.tpl'),
    'utf8',
  );
  const source = Mustache.render(template, { Antd: true, ShowSelectLang: true });
  const { outputText } = ts.transpileModule(source, {
    fileName: 'SelectLang.tsx',
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2019,
      esModuleInterop: true,
    },
  });
  const components: Record<string, any> = {};
  let menu: any;
  runInNewContext(outputText, {
    exports: components,
    require(id: string) {
      if (id === './localeExports') return locale;
      if (id === 'antd') {
        return {
          version: '5.0.0',
          Dropdown(props: any) {
            menu = props.menu;
            return props.children;
          },
        };
      }
      return require(id);
    },
  });

  const container = document.createElement('div');
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    act(() => {
      root.render(React.createElement(components.SelectLang, { reload: false }));
    });
    expect(menu.selectedKeys).toEqual(['en-US']);
    act(() => {
      locale.setLocale('fr-FR', false);
    });
    expect(menu.selectedKeys).toEqual(['fr-FR']);
    expect(container.querySelector('i')?.title).toBe('Langue');
    act(() => {
      menu.onClick({ key: 'en-US' });
    });
    expect(menu.selectedKeys).toEqual(['en-US']);
    expect(container.querySelector('i')?.title).toBe('Language');
  } finally {
    act(() => root.unmount());
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
