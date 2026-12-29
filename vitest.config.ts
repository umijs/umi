import { join, relative } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

// Package scripts run from packages/<name>, just like the former Turbo tasks.
const root = !relative(__dirname, process.cwd());

export default defineConfig({
  test: {
    globals: true,
    // Windows runners exited without a summary after the native SWC suite.
    // Keep native bindings in separate processes there.
    pool: process.platform === 'win32' ? 'forks' : 'threads',
    isolate: true,
    include: [root ? 'packages/*/src/**/*.test.ts' : 'src/**/*.test.ts'],
    exclude: [...configDefaults.exclude, '**/compiled/**', '**/fixtures/**'],
    setupFiles: [join(__dirname, 'test/setup.ts')],
    // Let Node load bundled CommonJS and workspace build output as-is.
    server: {
      deps: { external: [/\/packages\/[^/]+\/(compiled|dist)\//] },
    },
    testTimeout: 30000,
    hookTimeout: 30000,
    snapshotFormat: { escapeString: false, printBasicPrototype: false },
    coverage: {
      provider: 'v8',
      include: ['**/src/**/*.{ts,tsx}'],
      exclude: [
        '**/node_modules/**',
        '**/.turbo/**',
        '**/*.d.ts',
        '**/examples/**',
        '**/compiled/**',
        '**/fixtures/**',
        'packages/create-umi/templates/**',
      ],
      reporter: ['json', 'text', 'lcov', 'clover'],
    },
  },
});
