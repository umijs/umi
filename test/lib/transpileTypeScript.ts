import { transformSync } from '@umijs/bundler-utils/compiled/babel/core';

export function transpileTypeScript(
  source: string,
  syntax: 'ts' | 'tsx' = 'ts',
) {
  return transformSync(source, {
    filename: `index.${syntax}`,
    babelrc: false,
    configFile: false,
    presets: [
      [
        require.resolve('@umijs/bundler-utils/compiled/babel/preset-env'),
        { targets: { node: 'current' }, modules: 'commonjs' },
      ],
      require.resolve('@umijs/bundler-utils/compiled/babel/preset-typescript'),
      ...(syntax === 'tsx'
        ? [require.resolve('@umijs/bundler-utils/compiled/babel/preset-react')]
        : []),
    ],
  })!.code!;
}
