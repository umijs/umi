/** @jest-environment jsdom */

import {
  createBrowserHistory,
  createHashHistory,
  createMemoryHistory,
  type History,
} from 'history';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { renderClient } from './browser';
import { LinkWithPrefetch } from './link';

const globals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean;
};
const previousAct = globals.IS_REACT_ACT_ENVIRONMENT;
const previousFetch = globals.fetch;
const requests: string[][] = [];
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState(null, '', '/console/start');
  container = document.createElement('div');
  root = createRoot(container);
  requests.length = 0;
  globals.fetch = async (input) => {
    const url = new URL(String(input), window.location.origin);
    requests.push([
      url.pathname,
      url.searchParams.get('route')!,
      url.searchParams.get('url')!,
    ]);
    return { json: async () => ({ count: requests.length }) } as Response;
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  globals.IS_REACT_ACT_ENVIRONMENT = previousAct;
  globals.fetch = previousFetch;
  window.history.replaceState(null, '', '/');
});

async function mount(
  Start: React.ComponentType,
  {
    history = createBrowserHistory() as History,
    basename = '/console',
    path = '/orders',
    preview = false,
  } = {},
) {
  const Browser = renderClient({
    history,
    basename,
    routes: {
      start: { id: 'start', path: '/start' },
      target: { id: 'target', path, hasServerLoader: true },
      fallback: { id: 'fallback', path: '*', hasServerLoader: true },
    },
    routeComponents: {
      start: preview ? () => null : Start,
      target: () => 'target',
      fallback: () => 'fallback',
    },
    pluginManager: {
      applyPlugins: ({ key, initialValue }: any) =>
        preview && key === 'rootContainer'
          ? React.createElement(
              React.Fragment,
              null,
              initialValue,
              React.createElement(
                MemoryRouter,
                { basename: '/preview', initialEntries: ['/preview'] },
                React.createElement(Start),
              ),
            )
          : initialValue,
    },
    components: true,
    __INTERNAL_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: {},
  })!;
  await act(async () => root.render(React.createElement(Browser)));
  return container.querySelector('a')!;
}

test.each([
  { basename: '/console', to: '//orders', path: '/orders' },
  { basename: '/console/', to: '/orders', path: '/orders' },
  { basename: '/console', to: '/a/../orders', path: '/orders' },
  { basename: '/console', to: '/', path: '/' },
  { basename: '/console', to: '/console/orders', path: '/console/orders' },
  {
    basename: '/console',
    to: {
      pathname: '/orders//detail',
      search: '?next=https://example.com/a//b',
      hash: '#x//y',
    },
    path: '/orders/detail',
  },
])(
  'prefetches the same loader and URL as a click under $basename for $to',
  async ({ basename, to, path }) => {
    const anchor = await mount(
      () => React.createElement(LinkWithPrefetch, { to, prefetch: 'render' }),
      { basename, path },
    );
    const expected = ['/console/__serverLoader', 'target', anchor.href];
    expect(requests).toEqual([expected]);
    await act(async () => anchor.click());
    expect(container.textContent).toBe('target');
    expect(requests).toEqual([expected, expected]);
  },
);

test.each(['hash', 'memory'])(
  'keeps dot segments in %s history',
  async (type) => {
    window.history.replaceState(null, '', '/#/console/start');
    const history =
      type === 'hash'
        ? createHashHistory()
        : createMemoryHistory({ initialEntries: ['/console/start'] });
    const path = '/a/../orders';
    const anchor = await mount(
      () =>
        React.createElement(LinkWithPrefetch, { to: path, prefetch: 'render' }),
      { history, path },
    );
    expect(requests.map(([, id]) => id)).toEqual(['target']);
    await act(async () => anchor.click());
    expect(history.location.pathname).toBe('/console/a/../orders');
    expect(container.textContent).toBe('target');
  },
);

test.each([
  { base: '/console', to: '/orders' },
  { base: '', to: '//orders' },
])(
  'uses the app basename for preloading $to from a separate router',
  async ({ base, to }) => {
    window.history.replaceState(null, '', base + '/start');
    const anchor = await mount(
      () =>
        React.createElement(LinkWithPrefetch, {
          to,
          prefetch: 'render',
        }),
      { preview: true, basename: base || '/' },
    );
    expect(anchor.getAttribute('href')).toBe('/preview/orders');
    expect(requests).toEqual([
      [
        base + '/__serverLoader',
        'target',
        window.location.origin + base + '/orders',
      ],
    ]);
  },
);

test('preloads once per visible target even when the fallback loader publishes data', async () => {
  const original = Object.getOwnPropertyDescriptor(
    window,
    'IntersectionObserver',
  );
  let notify!: (visible: boolean) => void;
  let observations = 0;
  const disconnect = jest.fn();
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: jest.fn((callback) => ({
      observe() {
        notify = (isIntersecting) => callback([{ isIntersecting }]);
        // A new observer reports the current visibility. Bound a possible loop.
        if (++observations <= 2) notify(true);
      },
      disconnect,
    })),
  });
  try {
    let update!: (to: string | null) => void;
    const anchor = await mount(() => {
      const [to, setTo] = React.useState<string | null>('/orders');
      update = setTo;
      return React.createElement(LinkWithPrefetch, {
        to: to ?? '/orders',
        prefetch: to ? 'viewport' : 'none',
      });
    });
    const href = anchor.href;
    await act(async () => notify(true));
    expect(requests.map(([, , url]) => url)).toEqual([href]);
    await act(async () => notify(false));
    await act(async () => notify(true));
    const previous = notify;
    await act(async () => update('/orders?page=2'));
    // Delivery can already be queued when the previous observer disconnects.
    await act(async () => previous(true));
    await act(async () => notify(true));
    await act(async () => update(null));
    await act(async () => notify(true));
    await act(async () => update('/orders'));
    await act(async () => notify(true));
    expect(requests.map(([, , url]) => url)).toEqual([
      href,
      href,
      href + '?page=2',
      href,
    ]);
    await act(async () => root.render(null));
    expect(disconnect).toHaveBeenCalledTimes(observations);
  } finally {
    if (original) {
      Object.defineProperty(window, 'IntersectionObserver', original);
    } else {
      Reflect.deleteProperty(window, 'IntersectionObserver');
    }
  }
});
