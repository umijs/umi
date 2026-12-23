import { runInNewContext } from 'vm';
import { transpileTypeScript } from '../../../test/lib/transpileTypeScript';
import request from './request';

function getFormatResult(dataField?: string) {
  const api = {
    describe: jest.fn(),
    EnableBy: { config: 'config' },
    config: { request: { dataField } },
    addRuntimePluginKey: jest.fn(),
    onGenerateFiles: jest.fn(),
    writeTmpFile: jest.fn(),
  };
  request(api as any);
  api.onGenerateFiles.mock.calls[0][0]();
  const { content } = api.writeTmpFile.mock.calls
    .map(([file]) => file)
    .find((file) => file.path === 'request.ts');
  const outputText = transpileTypeScript(content);

  const runtime = {
    exports: {} as { useRequest: () => (value: unknown) => unknown },
    require: () => ({
      __esModule: true,
      default: (_service: unknown, options: { formatResult: unknown }) =>
        options.formatResult,
    }),
  };
  runInNewContext(outputText, runtime);
  return runtime.exports.useRequest();
}

it.each(['user-name', "owner's key", 'a&b'])(
  'reads the configured response field %s as a literal key',
  (field) => {
    const format = getFormatResult(field);
    expect(format({ [field]: 42 })).toBe(42);
    expect(format(null)).toBeUndefined();
  },
);

it('uses data by default and returns the whole response for an empty field', () => {
  const response = { data: 42 };
  expect(getFormatResult()(response)).toBe(42);
  expect(getFormatResult('')(response)).toBe(response);
});
