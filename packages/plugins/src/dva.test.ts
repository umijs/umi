import 'regenerator-runtime/runtime';
import { createMemoryHistory } from '../../renderer-react/src';
import { create, createRouterMiddleware } from '../libs/dva';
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
    ['replace', { pathname: '/c' }, undefined],
    ['go', -1],
    ['back'],
    ['forward'],
  ]);
  expect(next).not.toHaveBeenCalled();
});

test.each(['push', 'replace'])(
  'routerMiddleware %s keeps the state of both forms',
  (method) => {
    const history = createMemoryHistory();
    const dispatch = createRouterMiddleware(() => history)()(jest.fn());
    const navigate = (...args: any[]) => {
      dispatch({
        type: '@@router/CALL_HISTORY_METHOD',
        payload: { method, args },
      });
      const { pathname, search, state } = history.location;
      return { path: pathname + search, state };
    };
    const state = { id: 42 };

    expect(navigate({ pathname: '/a', search: '?b=1', state })).toEqual({
      path: '/a?b=1',
      state,
    });
    expect(navigate({ pathname: '/c' })).toEqual({ path: '/c', state: null });
    expect(navigate('/d', state)).toEqual({ path: '/d', state });
    expect(navigate('/e')).toEqual({ path: '/e', state: null });
  },
);

test('routerMiddleware other actions are passed on', () => {
  const { calls, dispatch, next } = setupRouter();
  const action = { type: 'count/add' };
  expect(dispatch(action)).toBe(action);
  expect(next).toHaveBeenCalledWith(action);
  expect(calls).toEqual([]);
});

test('a delayed effect navigates its own history after a second app starts', async () => {
  let history = createMemoryHistory({ initialEntries: ['/first'] });
  const first = history;
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });

  function startApp() {
    const app = create(
      {},
      {
        setupMiddlewares(middlewares: Function[]) {
          return [createRouterMiddleware(() => history), ...middlewares];
        },
      },
    );
    app.model({
      namespace: 'orders',
      state: {},
      effects: {
        *open(_: unknown, { put }: any) {
          yield pending;
          yield put({
            type: '@@router/CALL_HISTORY_METHOD',
            payload: { method: 'push', args: ['/orders'] },
          });
        },
      },
    });
    app.start();
    return app;
  }

  const app = startApp();
  const effect = app._store.dispatch({ type: 'orders/open' });
  history = createMemoryHistory({ initialEntries: ['/second'] });
  startApp();
  resume();
  await effect;
  expect(first.location.pathname).toBe('/orders');
  expect(history.location.pathname).toBe('/second');
});
