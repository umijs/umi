import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { watch } from '../../commands/dev/watch';
import overrides from './overrides';

vi.mock('../../commands/dev/watch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../commands/dev/watch')>()),
  watch: vi.fn(),
}));

test('regenerates CSS for imported Less changes and updates the watched imports', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'umi-less-overrides-'));
  const entry = join(cwd, 'overrides.less');
  const menu = join(cwd, 'menu.less');
  const theme = join(cwd, 'theme.less');
  const watcher = { add: vi.fn(), unwatch: vi.fn() };
  const watchMock = vi.mocked(watch);
  watchMock.mockReturnValue(watcher as any);
  try {
    const api = {
      name: 'dev',
      appData: { overridesCSS: [entry] },
      paths: { absTmpPath: cwd },
      config: {},
      logger: { error: vi.fn() },
      onGenerateFiles: vi.fn(),
      addEntryImports: vi.fn(),
      writeTmpFile: vi.fn(),
    };
    overrides(api as any);
    const generate = api.onGenerateFiles.mock.calls[0][0];
    writeFileSync(entry, "@import './menu.less';");
    writeFileSync(menu, '.menu { color: red; }');
    await generate();
    expect(watcher.add).toHaveBeenCalledWith([menu]);
    const { onChange } = watchMock.mock.calls[0][0];
    writeFileSync(menu, '.menu { color: blue; }');
    await onChange('change', menu);
    expect(api.writeTmpFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('color: blue'),
      }),
    );
    writeFileSync(theme, '.theme { color: green; }');
    writeFileSync(entry, "@import './theme.less';");
    await generate();
    expect(watcher.unwatch).toHaveBeenCalledWith([menu]);
    expect(watcher.add).toHaveBeenCalledWith([theme]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
