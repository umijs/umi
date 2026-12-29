/// <reference types="vitest/globals" />

import '../packages/testing/setupFiles/shim';

// Umi plugins and Babel presets can load TypeScript fixtures through require().
if (typeof window === 'undefined') require('tsx/cjs');
