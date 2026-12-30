import { createPath, type History, parsePath } from 'history';
import React, { PropsWithChildren, useLayoutEffect } from 'react';
import {
  Link,
  LinkProps,
  UNSAFE_LocationContext,
  UNSAFE_NavigationContext,
} from 'react-router-dom';
import { useAppData } from './appContext';
import { keepPathLocal } from './keepPathLocal';
import { useIntersectionObserver } from './useIntersectionObserver';

const viewportOptions = { rootMargin: '100px' };

function getPrefetchPath(
  to: LinkProps['to'],
  basename: string | undefined,
  navigation: React.ContextType<typeof UNSAFE_NavigationContext>,
) {
  const path = typeof to === 'string' ? parsePath(to) : to;
  if (!path?.pathname) return typeof to === 'string' ? to : undefined;
  let { pathname } = path;
  if (!pathname.startsWith('/')) {
    return typeof to === 'string' ? to : createPath(path);
  }
  // React Router collapses repeated slashes when joining a non-root base.
  const routerBase = navigation?.basename ?? '/';
  if (routerBase !== '/') pathname = pathname.replace(/\/{2,}/g, '/');
  // The app owns the loader route tree even inside a separate router.
  pathname = (basename ?? routerBase).replace(/\/+$/, '') + pathname;

  // Only browser history resolves dot segments when it updates the URL.
  const navigator = navigation?.navigator;
  if (
    /\/(?:\.|%2e){1,2}(?:\/|$)/i.test(pathname) &&
    typeof window !== 'undefined' &&
    navigator &&
    !('index' in navigator) &&
    navigator.createHref({ pathname }) === pathname
  ) {
    pathname = new URL(keepPathLocal(pathname), window.location.href).pathname;
  }
  return createPath({ ...path, pathname });
}

export const LinkWithPrefetch = React.forwardRef(
  (
    props: PropsWithChildren<
      {
        prefetch?: boolean | 'intent' | 'render' | 'viewport' | 'none';
        prefetchTimeout?: number;
      } & LinkProps &
        React.RefAttributes<HTMLAnchorElement>
    >,
    forwardedRef,
  ) => {
    const { prefetch: prefetchProp, prefetchTimeout, ...linkProps } = props;
    const { defaultPrefetch, defaultPrefetchTimeout } = (typeof window !==
      'undefined' && // @ts-ignore
      window.__umi_route_prefetch__) || {
      defaultPrefetch: 'none',
      defaultPrefetchTimeout: 50,
    };

    const prefetch =
      (prefetchProp === true
        ? 'intent'
        : prefetchProp === false
        ? 'none'
        : prefetchProp) || defaultPrefetch;
    if (!['intent', 'render', 'viewport', 'none'].includes(prefetch)) {
      throw new Error(
        `Invalid prefetch value ${prefetch} found in Link component`,
      );
    }
    const { basename, preloadRoute } = useAppData();
    const location = React.useContext(UNSAFE_LocationContext)?.location;
    const navigation = React.useContext(UNSAFE_NavigationContext);
    const to =
      prefetch === 'none'
        ? undefined
        : getPrefetchPath(props.to, basename, navigation);
    const lastRenderTarget = React.useRef<string | null>(null);
    const ref = React.useRef<HTMLAnchorElement | null>(null);
    const setRef = React.useCallback(
      (node: HTMLAnchorElement | null) => {
        ref.current = node;
        if (typeof forwardedRef === 'function') {
          // React 19 skips ref(null) when the callback returns a cleanup.
          const cleanup: unknown = forwardedRef(node);
          if (typeof cleanup === 'function') {
            return () => {
              ref.current = null;
              cleanup();
            };
          }
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef],
    );

    // prefetch intent
    const intentTimer = React.useRef<ReturnType<typeof setTimeout> | null>(
      null,
    );
    const cancelIntent = React.useCallback(() => {
      if (intentTimer.current !== null) {
        clearTimeout(intentTimer.current);
        intentTimer.current = null;
      }
    }, []);
    useLayoutEffect(() => cancelIntent, [cancelIntent, prefetch, to]);

    const handleMouseEnter = () => {
      if (prefetch !== 'intent' || !to || intentTimer.current !== null) return;
      intentTimer.current = setTimeout(() => {
        intentTimer.current = null;
        preloadRoute?.(to);
      }, prefetchTimeout ?? defaultPrefetchTimeout);
    };

    const viewport = React.useRef<{ target: string; visible: boolean }>();
    useLayoutEffect(() => {
      viewport.current =
        prefetch === 'viewport' && to
          ? { target: to, visible: false }
          : undefined;
      if (prefetch === 'render' && to && lastRenderTarget.current !== to) {
        preloadRoute?.(to);
        lastRenderTarget.current = to;
      }
    }, [prefetch, to]);

    // Ignore queued entries for a previous target and repeated visibility
    // reports when publishing loader data causes the link to render again.
    const onIntersection = React.useCallback(
      (entry?: IntersectionObserverEntry) => {
        const current = viewport.current;
        if (!current || current.target !== to || !ref.current) return;
        if (!entry?.isIntersecting) {
          current.visible = false;
        } else if (!current.visible) {
          current.visible = true;
          preloadRoute?.(current.target);
        }
      },
      [preloadRoute, to],
    );
    useIntersectionObserver(ref, onIntersection, viewportOptions, {
      disabled: prefetch !== 'viewport' || !to,
    });

    // compatible with old code
    // which to might be undefined
    if (!props.to) return null;

    const link = (
      <Link
        {...linkProps}
        ref={setRef}
        onMouseEnter={(event) => {
          handleMouseEnter();
          linkProps.onMouseEnter?.(event);
        }}
        onMouseLeave={(event) => {
          cancelIntent();
          linkProps.onMouseLeave?.(event);
        }}
      >
        {props.children}
      </Link>
    );

    const inheritsPath =
      typeof props.to === 'string'
        ? /^[?#]/.test(props.to)
        : props.to.pathname == null;
    if (
      !inheritsPath ||
      !location?.pathname.startsWith('//') ||
      navigation?.basename !== '/'
    ) {
      return link;
    }

    const { navigator } = navigation;
    const { pathname } = location;
    // BrowserRouter uses the document location. Memory history exposes an index.
    const usesBrowserHistory =
      typeof window !== 'undefined' &&
      window.location.pathname === pathname &&
      (navigator as Partial<History>).location?.pathname === pathname &&
      !('index' in navigator) &&
      navigator.createHref({ pathname }).startsWith('//');
    const keepTargetLocal = (target: Parameters<History['push']>[0]) =>
      usesBrowserHistory &&
      typeof target !== 'string' &&
      target.pathname === pathname
        ? { ...target, pathname: keepPathLocal(pathname) }
        : target;

    return (
      <UNSAFE_NavigationContext.Provider
        value={{
          ...navigation,
          navigator: {
            go: navigator.go.bind(navigator),
            push: (target, state) =>
              navigator.push(keepTargetLocal(target), state),
            replace: (target, state) =>
              navigator.replace(keepTargetLocal(target), state),
            createHref: (target) => keepPathLocal(navigator.createHref(target)),
          },
        }}
      >
        {link}
      </UNSAFE_NavigationContext.Provider>
    );
  },
);
