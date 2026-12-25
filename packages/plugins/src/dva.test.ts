import { createRouterMiddleware } from '../libs/dva';
import { getModelUtil } from './dva';

function isModelValid(opts: { content: string; file: string }) {
  return getModelUtil(null).isModelValid(opts);
}

test('isModelValid empty', () => {
  expect(isModelValid({ content: '', file: 'a.ts' })).toEqual(false);
});

test('isModelValid comment', () => {
  expect(isModelValid({ content: '// @dva-model', file: 'a.ts' })).toEqual(
    true,
  );
});

test('isModelValid export default', () => {
  expect(
    isModelValid({ content: `export default { namespace: '' }`, file: 'a.ts' }),
  ).toEqual(true);
});

test('isModelValid export default + declaration', () => {
  expect(
    isModelValid({
      content: `const foo = { namespace: '' };export default foo;`,
      file: 'a.ts',
    }),
  ).toEqual(true);
});

test('isModelValid with typescript', () => {
  expect(
    isModelValid({
      content: `export default <Model>{ namespace: '' }`,
      file: 'a.ts',
    }),
  ).toEqual(true);
  expect(
    isModelValid({
      content: `export default <Model<SubModel>>{ namespace: '' }`,
      file: 'a.ts',
    }),
  ).toEqual(true);
  expect(
    isModelValid({
      content: `export default { namespace: '' } as Model`,
      file: 'a.ts',
    }),
  ).toEqual(true);
  expect(
    isModelValid({
      content: `const foo: Model = { namespace: '' };export default foo;`,
      file: 'a.ts',
    }),
  ).toEqual(true);
});

test('isModelValid dva-model-extend', () => {
  expect(
    isModelValid({
      content: `import foo from 'dva-model-extend';
export default foo(model, { namespace: 'foo' });`,
      file: 'a.ts',
    }),
  ).toEqual(true);
});

function setupRouter() {
  const calls: any[] = [];
  const record =
    (method: string) =>
    (...args: any[]) =>
      calls.push([method, ...args]);
  const history = {
    push: record('push'),
    replace: record('replace'),
    go: record('go'),
    back: record('back'),
    forward: record('forward'),
  };
  const next = jest.fn((action) => action);
  const dispatch = createRouterMiddleware(() => history)()(next);
  const navigate = (method: string, ...args: any[]) =>
    dispatch({
      type: '@@router/CALL_HISTORY_METHOD',
      payload: { method, args },
    });
  return { calls, dispatch, navigate, next };
}

test('routerMiddleware router actions call history', () => {
  const { calls, navigate, next } = setupRouter();
  navigate('push', '/a', { from: 'b' });
  navigate('replace', { pathname: '/c' });
  navigate('go', -1);
  navigate('goBack');
  navigate('goForward');
  expect(calls).toEqual([
    ['push', '/a', { from: 'b' }],
    ['replace', { pathname: '/c' }],
    ['go', -1],
    ['back'],
    ['forward'],
  ]);
  expect(next).not.toHaveBeenCalled();
});

test('routerMiddleware other actions are passed on', () => {
  const { calls, dispatch, next } = setupRouter();
  const action = { type: 'count/add' };
  expect(dispatch(action)).toBe(action);
  expect(next).toHaveBeenCalledWith(action);
  expect(calls).toEqual([]);
});
