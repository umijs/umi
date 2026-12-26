import React from 'react';
// @ts-ignore
import { create, saga, utils } from 'dva-core';
import {
  connect,
  Provider,
  useDispatch,
  useSelector,
  useStore,
} from 'react-redux';
export { bindActionCreators } from 'redux';
export {
  connect,
  create,
  Provider,
  saga,
  useDispatch,
  useSelector,
  useStore,
  utils,
};

// Handles the actions of `routerRedux` from `dva/router`, as dva does itself.
export function createRouterMiddleware(getHistory: () => any) {
  // A later SSR request can replace Umi's exported history while an effect waits.
  const history = getHistory();
  // renamed in history v5
  const renamed: Record<string, string> = {
    goBack: 'back',
    goForward: 'forward',
  };
  return () => (next: any) => (action: any) => {
    if (action?.type !== '@@router/CALL_HISTORY_METHOD') {
      return next(action);
    }
    const { method, args } = action.payload;
    const [to, state = to?.state] = args;
    // history v5 reads state from the second argument only
    const isNavigation = method === 'push' || method === 'replace';
    history[renamed[method] || method](...(isNavigation ? [to, state] : args));
  };
}

export default function dva(opts: any) {
  const app = create(opts, {
    initialReducer: {},
    setupApp() {},
  });
  const oldAppStart = app.start;
  app.router = router;
  app.start = start;
  return app;

  function router(router: any) {
    app._router = router;
  }

  function start(elem: any) {
    // old dva.start() supports passing arguments
    if (typeof elem !== 'undefined') {
      throw new Error('dva.start() should not be called with any arguments.');
    }
    if (!app._store) {
      oldAppStart.call(app);
    }
    const store = app._store;
    const router = app._router;
    return (extraProps: any) => {
      return (
        <Provider store={store}>{router({ app, ...extraProps })}</Provider>
      );
    };
  }
}
