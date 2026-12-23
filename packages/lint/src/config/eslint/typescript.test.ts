import { parseForESLint } from '@typescript-eslint/parser';

test('parses TypeScript and loads the rules used by the Umi ESLint config', () => {
  const { ast } = parseForESLint('const n: number = 1;', {
    warnOnUnsupportedTypeScriptVersion: false,
  });
  expect(ast.body[0]).toMatchObject({
    type: 'VariableDeclaration',
    declarations: [{ id: { typeAnnotation: { type: 'TSTypeAnnotation' } } }],
  });
  expect(
    require('@typescript-eslint/eslint-plugin').rules['no-unused-vars'].create,
  ).toEqual(expect.any(Function));
  expect(
    require('eslint-plugin-jest').rules['no-focused-tests'].create,
  ).toEqual(expect.any(Function));
});
