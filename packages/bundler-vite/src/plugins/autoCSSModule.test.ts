import { execFileSync } from 'child_process';
import autoCSSModulePlugin from './autoCSSModule';

// vite is ESM only and can't be loaded by jest, so ask it in a child process
const script = `
  import { createServer } from 'vite';
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null, ws: false },
  });
  const graph = server.environments.client.moduleGraph;
  const { url } = await graph.ensureEntryFromUrl(process.argv[1]);
  await server.close();
  process.stdout.write(url);
`;

function getViteModuleUrl(url: string) {
  return execFileSync(
    process.execPath,
    ['--input-type=module', '--eval', script, url],
    { cwd: __dirname, encoding: 'utf-8' },
  );
}

test.each(['css', 'less', 'scss'])(
  'keep the css module url of .%s after an HMR update',
  (ext) => {
    const plugin = autoCSSModulePlugin() as any;
    const { code } = plugin.transform(`import styles from '/index.${ext}';`);
    const url = code.match(/'(.+)'/)[1];

    expect(url).toMatch(/\.module\.css$/);
    expect(getViteModuleUrl(url.replace('?', '?t=1700000000000&'))).toBe(url);
  },
);
