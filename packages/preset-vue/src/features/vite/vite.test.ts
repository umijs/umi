import type { IApi } from 'umi';

test('does not load Vite-only plugins while registering the feature', async () => {
  const loadedModules: string[] = [];
  const vue = vi.fn(() => ({ name: 'vite:vue' }));
  const vueJsx = vi.fn(() => ({ name: 'vite:vue-jsx' }));

  vi.doMock('../../../compiled/@vitejs/plugin-vue/index.js', () => {
    loadedModules.push('vue');
    return { __esModule: true, default: vue };
  });
  vi.doMock('@vitejs/plugin-vue-jsx', () => {
    loadedModules.push('vue-jsx');
    return { __esModule: true, default: vueJsx };
  });

  const { default: viteFeature } = await vi.importActual<
    typeof import('./vite')
  >('./vite');
  let modifyViteConfig: Function | undefined;
  const api: Partial<IApi> = {
    config: { vue: {} },
    describe: vi.fn(),
    modifyViteConfig(fn) {
      if (typeof fn === 'function') modifyViteConfig = fn;
    },
  };
  viteFeature(api as IApi);

  await vi.dynamicImportSettled();
  expect(loadedModules).toEqual([]);
  expect(modifyViteConfig).toEqual(expect.any(Function));
});
