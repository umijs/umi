/** @jest-environment jsdom */

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  HashRouter,
  MemoryRouter,
  useLocation,
} from 'react-router-dom';
import { AppContext } from './appContext';
import { LinkWithPrefetch } from './link';

function CurrentPath() {
  const { pathname, search, hash } = useLocation();
  return React.createElement('output', null, `${pathname}${search}${hash}`);
}

test.each([
  ['memory', '/orders', { search: '?tab=mine' }, '?tab=mine'],
  ['memory', '/orders', { hash: '#items' }, '#items'],
  ['memory', '//orders', { search: '?tab=mine' }, '?tab=mine'],
  ['browser', '//orders', { search: '?tab=mine' }, '?tab=mine'],
  ['browser', '//orders', { hash: '#items' }, '#items'],
  ['hash', '//orders', { hash: '#items' }, '#items'],
] as const)(
  'keeps %s history on %s for a link to %j',
  (type, pathname, to, suffix) => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const preloadRoute = jest.fn();
    const app = {
      routes: {},
      routeComponents: {},
      clientRoutes: [],
      pluginManager: {},
      clientLoaderData: {},
      serverLoaderData: {},
      preloadRoute,
    };
    const { href: originalHref, origin } = window.location;
    window.history.replaceState(
      null,
      '',
      type === 'hash' ? `/#${pathname}` : `/.${pathname}`,
    );

    try {
      const content = React.createElement(
        React.Fragment,
        null,
        React.createElement(
          LinkWithPrefetch,
          { to, prefetch: 'render' },
          'Orders',
        ),
        React.createElement(CurrentPath),
      );
      const router =
        type === 'memory'
          ? React.createElement(
              MemoryRouter,
              { initialEntries: [pathname] },
              content,
            )
          : React.createElement(
              type === 'hash' ? HashRouter : BrowserRouter,
              null,
              content,
            );
      flushSync(() => {
        root.render(
          React.createElement(AppContext.Provider, { value: app }, router),
        );
      });
      const link = container.querySelector('a')!;
      const href = new URL(link.href);
      expect(href.origin).toBe(origin);
      expect(
        type === 'hash'
          ? href.hash.slice(1)
          : `${href.pathname}${href.search}${href.hash}`,
      ).toBe(`${pathname}${suffix}`);
      flushSync(() => link.click());
      expect(container.querySelector('output')?.textContent).toBe(
        `${pathname}${suffix}`,
      );
      expect(preloadRoute).not.toHaveBeenCalled();
    } finally {
      root.unmount();
      window.history.replaceState(null, '', originalHref);
    }
  },
);

test.each([
  { action: 'leave' },
  { action: 'unmount' },
  { action: 'change target' },
  { action: 'disable' },
  { action: 'stay' },
  { action: 'stay', prefetchTimeout: 0 },
  { action: 'stay', handler: 'onMouseEnter' },
  { action: 'leave', handler: 'onMouseLeave' },
])(
  'handles pending intent prefetch on %j',
  ({ action, handler, prefetchTimeout = 50 }) => {
    jest.useFakeTimers();
    const container = document.createElement('div');
    const root = createRoot(container);
    const preloadRoute = jest.fn();
    const app = {
      routes: {},
      routeComponents: {},
      clientRoutes: [],
      pluginManager: {},
      clientLoaderData: {},
      serverLoaderData: {},
      preloadRoute,
    };
    const onHover = jest.fn();
    const hoverProps = handler ? { [handler]: onHover } : {};
    function render(to: string, enabled = true) {
      flushSync(() => {
        root.render(
          React.createElement(
            AppContext.Provider,
            { value: app },
            React.createElement(
              MemoryRouter,
              null,
              React.createElement(
                LinkWithPrefetch,
                { to, prefetch: enabled, prefetchTimeout, ...hoverProps },
                React.createElement('span', null, 'Orders'),
              ),
            ),
          ),
        );
      });
    }

    try {
      render('/orders');
      const link = container.querySelector('a')!;
      const child = link.querySelector('span')!;
      child.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      if (prefetchTimeout) jest.advanceTimersByTime(prefetchTimeout / 2);
      expect(preloadRoute).not.toHaveBeenCalled();

      if (action === 'leave') {
        link.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      } else if (action === 'unmount') {
        flushSync(() => root.render(null));
      } else if (action === 'change target') {
        render('/cart');
      } else if (action === 'disable') {
        render('/orders', false);
      }
      jest.advanceTimersByTime(prefetchTimeout / 2);
      if (handler) {
        expect(onHover).toHaveBeenCalledTimes(1);
      }
      if (action === 'stay') {
        expect(preloadRoute).toHaveBeenCalledTimes(1);
        expect(preloadRoute).toHaveBeenCalledWith('/orders');
      } else {
        expect(preloadRoute).not.toHaveBeenCalled();
      }
    } finally {
      root.unmount();
      jest.useRealTimers();
    }
  },
);

test.each(['/', '/console'])('prefetches once under %s', (basename) => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const preloadRoute = jest.fn();
  const app = {
    routes: {},
    routeComponents: {},
    clientRoutes: [],
    pluginManager: {},
    clientLoaderData: {},
    serverLoaderData: {},
    preloadRoute,
  };

  function render(
    to: string | { pathname: string; search: string; hash: string },
  ) {
    flushSync(() => {
      root.render(
        React.createElement(
          AppContext.Provider,
          { value: app },
          React.createElement(
            MemoryRouter,
            { basename, initialEntries: [basename] },
            React.createElement(
              LinkWithPrefetch,
              { to, prefetch: 'render' },
              'Report',
            ),
          ),
        ),
      );
    });
    return container.querySelector('a')!.getAttribute('href');
  }

  try {
    const to = { pathname: '/report', search: '?page=1', hash: '#details' };
    const first = render(to);
    render({ ...to });
    const second = render({ ...to, search: '?page=2' });
    render('/report?page=2#details');
    const third = render('/orders');
    expect(first).toBe(
      (basename === '/' ? '' : basename) + '/report?page=1#details',
    );
    expect(preloadRoute.mock.calls).toEqual([[first], [second], [third]]);
  } finally {
    root.unmount();
  }
});

test('exposes the anchor during layout and clears its ref on unmount', () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const ref = React.createRef<HTMLAnchorElement>();
  const onLayout = jest.fn();
  function Parent() {
    React.useLayoutEffect(() => {
      onLayout(ref.current);
    }, []);
    return React.createElement(LinkWithPrefetch, { to: '/orders', ref });
  }

  try {
    flushSync(() => {
      root.render(
        React.createElement(MemoryRouter, null, React.createElement(Parent)),
      );
    });
    const anchor = container.querySelector('a')!;
    expect(anchor).not.toBeNull();
    expect(onLayout).toHaveBeenCalledWith(anchor);
  } finally {
    root.unmount();
  }
  expect(ref.current).toBeNull();
});

test('only notifies callback refs when attached or detached', () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const first = jest.fn();
  const second = jest.fn();

  function render(ref: React.RefCallback<HTMLAnchorElement>, to: string) {
    flushSync(() => {
      root.render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(LinkWithPrefetch, { to, ref }),
        ),
      );
    });
  }

  try {
    render(first, '/orders');
    const anchor = container.querySelector('a')!;
    render(first, '/cart');
    render(second, '/cart');
    expect(first.mock.calls).toEqual([[anchor], [null]]);
    expect(second).toHaveBeenCalledWith(anchor);
  } finally {
    root.unmount();
  }
  expect(second).toHaveBeenLastCalledWith(null);
});

test('starts observing a mounted viewport link after a polyfill loads', () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const original = Object.getOwnPropertyDescriptor(
    window,
    'IntersectionObserver',
  );
  const observe = jest.fn();
  const disconnect = jest.fn();
  const render = () => {
    flushSync(() => {
      root.render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(LinkWithPrefetch, {
            to: '/orders',
            prefetch: 'viewport',
          }),
        ),
      );
    });
  };

  try {
    Reflect.deleteProperty(window, 'IntersectionObserver');
    render();
    const anchor = container.querySelector('a');
    expect(anchor).not.toBeNull();

    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: jest.fn(() => ({ observe, disconnect })),
    });
    render();
    expect(observe).toHaveBeenCalledWith(anchor);

    Reflect.deleteProperty(window, 'IntersectionObserver');
    render();
    expect(disconnect).toHaveBeenCalledTimes(1);
  } finally {
    root.unmount();
    if (original) {
      Object.defineProperty(window, 'IntersectionObserver', original);
    } else {
      Reflect.deleteProperty(window, 'IntersectionObserver');
    }
  }
});
