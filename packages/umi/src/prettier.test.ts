import { format } from 'prettier';

test.each(['../../../.prettierrc.js', '../prettier.js'])(
  '%s sorts imports and removes unused names',
  (config) => {
    // The organize-imports plugin silently skips this step on compiler API errors.
    const formatted = format(
      "import { z, unused, a } from './values'; export const items: string[] = [z, a];",
      { ...require(config), parser: 'typescript', filepath: 'sample.ts' },
    );
    expect(formatted).toContain("import { a, z } from './values';");
  },
);
