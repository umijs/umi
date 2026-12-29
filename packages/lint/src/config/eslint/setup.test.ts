import { mockRequire } from '../../../../../test/lib/mockRequire';

const patchPath =
  '../../../compiled/@rushstack/eslint-patch/lib/modern-module-resolution.js';
const original = process.env.UMI_UTLINT_MIGRATE;

afterEach(() => {
  if (original === undefined) delete process.env.UMI_UTLINT_MIGRATE;
  else process.env.UMI_UTLINT_MIGRATE = original;
  delete require.cache[require.resolve('./setup')];
});

test.each([undefined, '0', '1'])(
  'only skips the ESLint patch in the explicit migration environment: %s',
  (value) => {
    if (value === undefined) delete process.env.UMI_UTLINT_MIGRATE;
    else process.env.UMI_UTLINT_MIGRATE = value;
    const loadPatch = vi.fn(() => ({}));
    mockRequire({ [patchPath]: loadPatch });
    require('./setup');
    expect(loadPatch).toHaveBeenCalledTimes(value === '1' ? 0 : 1);
  },
);
