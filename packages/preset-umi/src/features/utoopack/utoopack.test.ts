import { logger, rimraf } from '@umijs/utils';
import buildCommand from '../../commands/build';
import utoopack, { runBundleAnalyze } from './utoopack';

type IApi = import('../../types').IApi;

vi.mock(import('@umijs/utils'), async (importOriginal) => {
  const originalModule = await importOriginal();
  return {
    ...originalModule,
    logger: {
      ...originalModule.logger,
      event: vi.fn(),
      ready: vi.fn(),
      error: vi.fn(),
    },
  };
});

const mockUtooBundler = {
  analyze: vi.fn(),
  serveAnalyzeReport: vi.fn(),
};

const REPORT_OUTPUT_PATH = '/mock/project/.turbopack/analyze';
const ENV_KEYS = ['ANALYZE', 'ANALYZE_PORT'];
const savedEnv: Record<string, string | undefined> = {};
let originalStdoutIsTTY: boolean | undefined;

beforeEach(() => {
  ENV_KEYS.forEach((key) => {
    savedEnv[key] = process.env[key];
  });
  originalStdoutIsTTY = process.stdout.isTTY;
  mockUtooBundler.analyze.mockReset();
  mockUtooBundler.serveAnalyzeReport.mockReset();
  vi.mocked(logger.event).mockClear();
  vi.mocked(logger.ready).mockClear();
  vi.mocked(logger.error).mockClear();
});

afterEach(() => {
  ENV_KEYS.forEach((key) => {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  });
  setStdoutIsTTY(originalStdoutIsTTY);
  vi.restoreAllMocks();
});

function setStdoutIsTTY(value: boolean | undefined) {
  Object.defineProperty(process.stdout, 'isTTY', {
    value,
    configurable: true,
    writable: true,
    enumerable: true,
  });
}

function createApi() {
  return {
    describe: vi.fn(),
    onCheck: vi.fn(),
    modifyAppData: vi.fn(),
    modifyConfig: vi.fn(),
    onStart: vi.fn(),
    onDevCompileDone: vi.fn(),
    onBuildComplete: vi.fn(),
    addHTMLStyles: vi.fn(),
    addHTMLHeadScripts: vi.fn(),
    config: { publicPath: '/static/' },
    userConfig: { utoopack: {} },
  };
}

// Injectable logger stub for direct runBundleAnalyze calls.
function createTestLogger(overrides: Record<string, any> = {}) {
  return {
    event: vi.fn(),
    ready: vi.fn(),
    error: vi.fn(),
    ...overrides,
  } as any;
}

function mockExit() {
  return vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
}

function mockAnalyzeOk(serverUrl = 'http://127.0.0.1:8888') {
  const server = { url: serverUrl, close: vi.fn(async () => {}) };
  mockUtooBundler.analyze.mockResolvedValue({
    outputPath: REPORT_OUTPUT_PATH,
  });
  mockUtooBundler.serveAnalyzeReport.mockResolvedValue(server);
  return server;
}

test('onDevCompileDone replaces obsolete HTML assets with the current entry assets', () => {
  const api = createApi();
  utoopack(api as unknown as IApi);
  const compile = api.onDevCompileDone.mock.calls[0][0];
  const getStyles = api.addHTMLStyles.mock.calls[0][0];
  const getScripts = api.addHTMLHeadScripts.mock.calls[0][0];
  const stats = (files: string[]) => ({
    entrypoints: {
      umi: { assets: files, chunks: [] },
      admin: { assets: ['admin.js', 'admin.css'], chunks: [] },
    },
    chunks: [],
  });

  compile({
    stats: stats([
      'umi.old.js',
      'umi.old.css',
      'runtime.old.js',
      'runtime.old.js',
      'shared.mjs',
      'chunk.old.css',
      'runtime.hot-update.js',
    ]),
  });
  expect(getScripts()).toEqual([
    { src: '/static/runtime.old.js' },
    { src: '/static/shared.mjs' },
  ]);
  expect(getStyles()).toEqual([{ src: '/static/chunk.old.css' }]);

  compile({ stats: stats(['umi.new.js', 'runtime.new.js']) });
  expect(getScripts()).toEqual([{ src: '/static/runtime.new.js' }]);
  expect(getStyles()).toEqual([]);

  // Repeated output must not add duplicate script tags.
  compile({ stats: stats(['umi.new.js', 'runtime.new.js']) });
  expect(getScripts()).toEqual([{ src: '/static/runtime.new.js' }]);
});

test('onBuildComplete retains assets from earlier production compilations', () => {
  const api = createApi();
  utoopack(api as unknown as IApi);
  const build = api.onBuildComplete.mock.calls[0][0];
  const getStyles = api.addHTMLStyles.mock.calls[0][0];
  const getScripts = api.addHTMLHeadScripts.mock.calls[0][0];
  const stats = (files: string[]) => ({
    entrypoints: { umi: { assets: files, chunks: [] } },
    chunks: [],
  });

  build({ stats: stats(['umi.js', 'client-runtime.js', 'client.css']) });
  build({ stats: stats(['umi.js', 'server-runtime.js', 'server.css']) });

  expect(getScripts()).toEqual([
    { src: '/static/client-runtime.js' },
    { src: '/static/server-runtime.js' },
  ]);
  expect(getStyles()).toEqual([
    { src: '/static/client.css' },
    { src: '/static/server.css' },
  ]);
});

test.each([
  ['utoopack', '1', true],
  ['utoopack', '0', true],
  ['utoopack', '', false],
  ['webpack', '1', false],
])(
  '%s build with ANALYZE=%j uses the expected compiler path',
  async (bundlerName, analyze, analyzeOnly) => {
    setStdoutIsTTY(false);
    process.env.ANALYZE = analyze;
    mockAnalyzeOk();
    vi.spyOn(rimraf, 'sync').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const bundler = {
      ...mockUtooBundler,
      build: vi.fn().mockResolvedValue({ toJson: () => ({}) }),
    };
    const entry = { umi: '/mock/project/.umi-production/umi.ts' };
    const api = {
      registerCommand: vi.fn(),
      applyPlugins: vi.fn(async ({ key, initialValue }: any) => {
        if (key === 'modifyUniBundler') return bundler;
        if (key === 'modifyUniBundlerOpts') return { ...initialValue, entry };
        return initialValue;
      }),
      appData: {
        bundler: bundlerName,
        react: { version: '18.0.0' },
        umi: { version: '4.0.0' },
      },
      config: { mpa: true },
      userConfig: {},
      cwd: '/mock/project',
      paths: { absTmpPath: '/mock/project/.umi-production' },
    };

    buildCommand(api as unknown as IApi);
    await api.registerCommand.mock.calls[0][0].fn();

    expect(api.applyPlugins).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'onBeforeCompiler',
        args: expect.objectContaining({ analyzeOnly }),
      }),
    );
    expect(bundler.analyze).toHaveBeenCalledTimes(Number(analyzeOnly));
    expect(bundler.build).toHaveBeenCalledTimes(Number(!analyzeOnly));
    const compile = analyzeOnly ? bundler.analyze : bundler.build;
    expect(compile).toHaveBeenCalledWith(expect.objectContaining({ entry }));
    const hooks = api.applyPlugins.mock.calls.map(([args]) => args.key);
    expect(hooks.includes('onBuildHtmlComplete')).toBe(!analyzeOnly);
  },
);

test('runBundleAnalyze resolves after starting the Analyzer UI server', async () => {
  setStdoutIsTTY(true);
  process.env.ANALYZE = '1';
  process.env.ANALYZE_PORT = '9999';
  const serverHandle = mockAnalyzeOk('http://127.0.0.1:9999');

  const args = {
    cwd: '/mock/project',
    entry: { index: './src/index.ts' },
  };

  await runBundleAnalyze(mockUtooBundler, args, logger);

  expect(mockUtooBundler.analyze).toHaveBeenCalledTimes(1);
  expect(mockUtooBundler.analyze).toHaveBeenCalledWith(args);
  expect(mockUtooBundler.serveAnalyzeReport).toHaveBeenCalledTimes(1);
  expect(mockUtooBundler.serveAnalyzeReport).toHaveBeenCalledWith(
    REPORT_OUTPUT_PATH,
    9999,
  );
  expect(mockUtooBundler.analyze.mock.invocationCallOrder[0]).toBeLessThan(
    mockUtooBundler.serveAnalyzeReport.mock.invocationCallOrder[0],
  );
  expect(logger.event).toHaveBeenNthCalledWith(1, 'Bundle analyzing...');
  expect(logger.event).toHaveBeenNthCalledWith(
    2,
    `Analyzer report written to ${REPORT_OUTPUT_PATH}`,
  );
  expect(logger.ready).toHaveBeenCalledWith(
    `Bundle Analyzer available at ${serverHandle.url}`,
  );
  expect(serverHandle.close).not.toHaveBeenCalled();
});

test('runBundleAnalyze returns the report without serving it for export', async () => {
  setStdoutIsTTY(true);
  mockAnalyzeOk();

  const outputPath = await runBundleAnalyze(
    mockUtooBundler,
    { cwd: '/mock/project' },
    createTestLogger(),
    true,
  );

  expect(outputPath).toBe(REPORT_OUTPUT_PATH);
  expect(mockUtooBundler.serveAnalyzeReport).not.toHaveBeenCalled();
});

test.each([
  ['abc', 8888],
  ['', 8888],
  ['0', 0],
])('runBundleAnalyze maps ANALYZE_PORT=%j to port %i', async (value, port) => {
  setStdoutIsTTY(true);
  process.env.ANALYZE_PORT = value;
  mockAnalyzeOk();

  await runBundleAnalyze(
    mockUtooBundler,
    { cwd: '/mock/project' },
    createTestLogger(),
  );

  expect(mockUtooBundler.serveAnalyzeReport).toHaveBeenCalledWith(
    REPORT_OUTPUT_PATH,
    port,
  );
});

test('runBundleAnalyze when analyze rejects should log error and exit 1', async () => {
  setStdoutIsTTY(true);
  const exitSpy = mockExit();
  const testLogger = createTestLogger();
  const analyzeError = new Error('analyze boom');
  mockUtooBundler.analyze.mockRejectedValue(analyzeError);

  await runBundleAnalyze(mockUtooBundler, { cwd: '/mock/project' }, testLogger);

  expect(testLogger.event).toHaveBeenCalledWith('Bundle analyzing...');
  expect(testLogger.error).toHaveBeenCalledWith(analyzeError);
  expect(exitSpy).toHaveBeenCalledWith(1);
  expect(mockUtooBundler.serveAnalyzeReport).not.toHaveBeenCalled();
});

test('runBundleAnalyze when bundler lacks analyze fn should fail fast with upgrade hint', async () => {
  const exitSpy = mockExit();
  const testLogger = createTestLogger();
  const legacyBundler = {
    analyze: undefined,
    serveAnalyzeReport: vi.fn(),
  } as any;

  await runBundleAnalyze(legacyBundler, { cwd: '/mock/project' }, testLogger);

  expect(testLogger.event).not.toHaveBeenCalled();
  expect(testLogger.ready).not.toHaveBeenCalled();
  expect(legacyBundler.serveAnalyzeReport).not.toHaveBeenCalled();
  expect(testLogger.error).toHaveBeenCalledWith(
    'Utoopack analyze requires @umijs/bundler-utoopack with analyze support, please align @umijs/preset-umi and @umijs/bundler-utoopack versions',
  );
  expect(exitSpy).toHaveBeenCalledWith(1);
});

test('runBundleAnalyze when serve succeeds but a later step throws should close server and exit 1', async () => {
  setStdoutIsTTY(true);
  const exitSpy = mockExit();
  const serverHandle = mockAnalyzeOk();
  const testLogger = createTestLogger({
    ready: vi.fn(() => {
      throw new Error('logger ready blew up');
    }),
  });

  await runBundleAnalyze(mockUtooBundler, { cwd: '/mock/project' }, testLogger);

  expect(serverHandle.close).toHaveBeenCalledTimes(1);
  expect(serverHandle.close.mock.invocationCallOrder[0]).toBeLessThan(
    exitSpy.mock.invocationCallOrder[0],
  );
  expect(testLogger.error).toHaveBeenCalledWith(
    `Analyzer report written to ${REPORT_OUTPUT_PATH}. Serve the directory with a static HTTP server and open its URL in a browser.`,
  );
  expect(testLogger.error).toHaveBeenCalledWith(
    'Analyzer UI server failed: logger ready blew up. A previous Analyzer process may still be running (Ctrl-C it in its terminal), or set ANALYZE_PORT to use another port.',
  );
  expect(exitSpy).toHaveBeenCalledWith(1);
});

test('runBundleAnalyze with non-tty stdout prints HTTP serving instructions without starting a server', async () => {
  setStdoutIsTTY(false);
  const exitSpy = mockExit();
  const testLogger = createTestLogger();
  mockAnalyzeOk();

  await runBundleAnalyze(mockUtooBundler, { cwd: '/mock/project' }, testLogger);

  expect(mockUtooBundler.analyze).toHaveBeenCalledTimes(1);
  expect(testLogger.event).toHaveBeenCalledWith(
    `Analyzer report written to ${REPORT_OUTPUT_PATH}`,
  );
  expect(testLogger.ready).toHaveBeenCalledWith(
    `Non-interactive terminal detected, skipping Analyzer UI server. Serve ${REPORT_OUTPUT_PATH} with a static HTTP server and open its URL in a browser.`,
  );
  expect(mockUtooBundler.serveAnalyzeReport).not.toHaveBeenCalled();
  expect(exitSpy).not.toHaveBeenCalled();
});

test('runBundleAnalyze when serve rejects should print report path and port hint then exit 1', async () => {
  setStdoutIsTTY(true);
  const exitSpy = mockExit();
  const testLogger = createTestLogger();
  mockUtooBundler.analyze.mockResolvedValue({
    outputPath: REPORT_OUTPUT_PATH,
  });
  mockUtooBundler.serveAnalyzeReport.mockRejectedValue(
    new Error('listen EADDRINUSE 0.0.0.0:8888'),
  );

  await runBundleAnalyze(mockUtooBundler, { cwd: '/mock/project' }, testLogger);

  expect(testLogger.error).toHaveBeenCalledWith(
    `Analyzer report written to ${REPORT_OUTPUT_PATH}. Serve the directory with a static HTTP server and open its URL in a browser.`,
  );
  expect(testLogger.error).toHaveBeenCalledWith(
    'Analyzer UI server failed: listen EADDRINUSE 0.0.0.0:8888. A previous Analyzer process may still be running (Ctrl-C it in its terminal), or set ANALYZE_PORT to use another port.',
  );
  expect(exitSpy).toHaveBeenCalledWith(1);
});
