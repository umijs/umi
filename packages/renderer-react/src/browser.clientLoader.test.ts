/** @vitest-environment jsdom */

import { createMemoryHistory } from 'history';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { useClientLoaderData } from './appContext';
import { renderClient } from './browser';

test('keeps the latest loader result for the same route ID', async () => {
  window.history.replaceState(null, '', '/orders/1');
  const history = createMemoryHistory({ initialEntries: ['/orders/1'] });
  const pending = new Map<string, (value: string) => void>();
  const clientLoader = () =>
    new Promise<string>((resolve) => {
      pending.set(history.location.pathname, resolve);
    });

  function Order() {
    const { data } = useClientLoaderData();
    return React.createElement('span', {}, data ?? 'loading');
  }

  const Browser = renderClient({
    history,
    routes: { order: { id: 'order', path: '/orders/:id', clientLoader } },
    routeComponents: { order: Order },
    pluginManager: { applyPlugins: ({ initialValue }: any) => initialValue },
    components: true,
    __INTERNAL_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: {},
  })!;
  const container = document.createElement('div');
  const root = createRoot(container);
  const globals = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  const previousActEnvironment = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;

  try {
    await React.act(async () => root.render(React.createElement(Browser)));
    await React.act(async () => history.push('/orders/2'));
    await React.act(async () => pending.get('/orders/2')!('order 2'));
    expect(container.textContent).toBe('order 2');

    await React.act(async () => pending.get('/orders/1')!('order 1'));
    expect(container.textContent).toBe('order 2');
  } finally {
    await React.act(async () => root.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
    window.history.replaceState(null, '', '/');
  }
});

test('passes matched route params to clientLoader on initial render and navigation', async () => {
  window.history.replaceState(null, '', '/teams/core/members/42');
  const history = createMemoryHistory({
    initialEntries: ['/teams/core/members/42'],
  });
  const receivedParams: Array<Record<string, string | undefined>> = [];
  const clientLoader = async ({
    params,
  }: {
    params: Record<string, string | undefined>;
  }) => {
    receivedParams.push(params);
    return `${params.teamId}:${params.memberId}`;
  };

  function Member() {
    const { data } = useClientLoaderData();
    return React.createElement('span', {}, data ?? 'loading');
  }

  const Browser = renderClient({
    history,
    routes: {
      member: {
        id: 'member',
        path: '/teams/:teamId/members/:memberId',
        clientLoader,
      },
    },
    routeComponents: { member: Member },
    pluginManager: { applyPlugins: ({ initialValue }: any) => initialValue },
    components: true,
    __INTERNAL_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: {},
  })!;
  const container = document.createElement('div');
  const root = createRoot(container);
  const globals = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  const previousActEnvironment = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;

  try {
    await React.act(async () => root.render(React.createElement(Browser)));
    expect(receivedParams).toEqual([{ teamId: 'core', memberId: '42' }]);
    expect(container.textContent).toBe('core:42');

    await React.act(async () => history.push('/teams/infra/members/7'));
    expect(receivedParams).toEqual([
      { teamId: 'core', memberId: '42' },
      { teamId: 'infra', memberId: '7' },
    ]);
    expect(container.textContent).toBe('infra:7');
  } finally {
    await React.act(async () => root.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
    window.history.replaceState(null, '', '/');
  }
});

test('passes empty params for static routes and strips basename for dynamic routes', async () => {
  window.history.replaceState(null, '', '/app/orders/99');
  const history = createMemoryHistory({ initialEntries: ['/app/orders/99'] });
  const orderParams: Array<Record<string, string | undefined>> = [];
  const aboutParams: Array<Record<string, string | undefined>> = [];

  const Browser = renderClient({
    history,
    basename: '/app',
    routes: {
      order: {
        id: 'order',
        path: '/orders/:id',
        clientLoader: async ({ params }) => {
          orderParams.push(params);
          return `order:${params.id}`;
        },
      },
      about: {
        id: 'about',
        path: '/about',
        clientLoader: async ({ params }) => {
          aboutParams.push(params);
          return 'about';
        },
      },
    },
    routeComponents: {
      order: () => {
        const { data } = useClientLoaderData();
        return React.createElement('span', {}, data ?? 'loading');
      },
      about: () => {
        const { data } = useClientLoaderData();
        return React.createElement('span', {}, data ?? 'loading');
      },
    },
    pluginManager: { applyPlugins: ({ initialValue }: any) => initialValue },
    components: true,
    __INTERNAL_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: {},
  })!;
  const container = document.createElement('div');
  const root = createRoot(container);
  const globals = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  const previousActEnvironment = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;

  try {
    await React.act(async () => root.render(React.createElement(Browser)));
    expect(orderParams).toEqual([{ id: '99' }]);
    expect(container.textContent).toBe('order:99');

    await React.act(async () => history.push('/app/about'));
    expect(aboutParams).toEqual([{}]);
    expect(container.textContent).toBe('about');
  } finally {
    await React.act(async () => root.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
    window.history.replaceState(null, '', '/');
  }
});
