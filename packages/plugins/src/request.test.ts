import ts from 'typescript';
import { runInNewContext } from 'vm';
import requestPlugin from './request';

function loadRequest(config = {}) {
  const api = {
    config: {},
    EnableBy: { config: 'config' },
    describe: jest.fn(),
    addRuntimePluginKey: jest.fn(),
    onGenerateFiles: jest.fn(),
    writeTmpFile: jest.fn(),
  };
  requestPlugin(api as any);
  api.onGenerateFiles.mock.calls[0][0]();
  const [file] = api.writeTmpFile.mock.calls.find(
    ([file]) => file.path === 'request.ts',
  );
  const { outputText } = ts.transpileModule(file.content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2019,
      esModuleInterop: true,
    },
  });
  const runtime: Record<string, any> = {};
  runInNewContext(outputText, {
    exports: runtime,
    Array,
    require(id: string) {
      if (id === 'umi') return { ApplyPluginsType: { modify: 'modify' } };
      if (id === '../core/plugin') {
        return {
          getPluginManager: () => ({
            applyPlugins: () => ({
              adapter: async (options) => ({ data: options.url }),
              ...config,
            }),
          }),
        };
      }
      return require(id);
    },
  });
  return runtime;
}

test('overlapping calls keep their own interceptors and share global ones', async () => {
  const { request, getRequestInstance } = loadRequest({
    requestInterceptors: [
      (config) => ({ ...config, url: config.url + '/global' }),
    ],
    responseInterceptors: [(res) => ({ ...res, data: res.data + ':global' })],
  });
  const instance = getRequestInstance();
  instance.interceptors.response.use((res) => ({
    ...res,
    data: res.data + ':instance',
  }));

  const first = request('/first', {
    requestInterceptors: [
      [async (url, options) => ({ url: url + '/local', options })],
    ],
    responseInterceptors: [(res) => ({ ...res, data: res.data + ':local' })],
  });
  const second = request('/second', { getResponse: true });
  const direct = instance.get('/direct');

  await expect(first).resolves.toBe(
    '/first/local/global:global:instance:local',
  );
  await expect(second).resolves.toMatchObject({
    data: '/second/global:global:instance',
  });
  await expect(direct).resolves.toMatchObject({
    data: '/direct/global:global:instance',
  });
});

test.each(['adapter', 'errorThrower'])(
  'only recovers errors from the current call when %s throws',
  async (source) => {
    const errorHandler = jest.fn();
    const { request } = loadRequest({
      adapter: async ({ url }) => {
        if (source === 'adapter') throw new Error(url);
        return { data: { success: false, url } };
      },
      errorConfig: {
        errorThrower: ({ url }) => {
          throw new Error(url);
        },
        errorHandler,
      },
    });
    const recover = jest.fn((error) => ({ data: error.message }));
    const first = request('/first', {
      responseInterceptors: [[(res) => res, recover]],
    });
    await expect(request('/second')).rejects.toThrow('/second');
    await expect(first).resolves.toBe('/first');
    expect(recover).toHaveBeenCalledTimes(1);
    expect(errorHandler).toHaveBeenCalledTimes(1);
    expect(errorHandler.mock.calls[0][0].message).toBe('/second');
  },
);

test('a request started inside an adapter does not inherit response interceptors', async () => {
  const { request, getRequestInstance } = loadRequest();
  await expect(
    request('/outer', {
      adapter: () => getRequestInstance().get('/inner'),
      responseInterceptors: [(res) => ({ ...res, data: res.data + ':outer' })],
    }),
  ).resolves.toBe('/inner:outer');
});

test('a synchronous config error does not leave interceptors behind', async () => {
  const { request } = loadRequest();
  const intercept = jest.fn((config) => config);
  await expect(
    request('/invalid', {
      transitional: { invalid: true },
      requestInterceptors: [intercept],
      responseInterceptors: [intercept],
    }),
  ).rejects.toThrow('Unknown option invalid');
  await request('/next');
  expect(intercept).not.toHaveBeenCalled();
});

test('an error thrown by the global error handler rejects the request', async () => {
  const original = new Error('request failed');
  const replacement = new Error('handled');
  const errorHandler = jest.fn(() => {
    throw replacement;
  });
  const { request } = loadRequest({ errorConfig: { errorHandler } });
  const options = {
    requestInterceptors: [() => Promise.reject(original)],
  };
  await expect(request('/test', options)).rejects.toBe(replacement);
  expect(errorHandler).toHaveBeenCalledWith(
    original,
    options,
    expect.objectContaining({
      errorConfig: { errorHandler },
    }),
  );
});
