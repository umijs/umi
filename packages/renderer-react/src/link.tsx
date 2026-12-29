import { createPath, type History } from 'history';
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
    const appData = useAppData();
    const location = React.useContext(UNSAFE_LocationContext)?.location;
    const navigation = React.useContext(UNSAFE_NavigationContext);
    const target =
      typeof props.to === 'string'
        ? props.to
        : props.to?.pathname
        ? createPath(props.to)
        : undefined;
    // Route matching strips the basename from history paths, not link props.
    const basename = navigation?.basename;
    const to =
      basename && basename !== '/' && target?.startsWith('/')
        ? basename.replace(/\/$/, '') + target
        : target;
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
        appData.preloadRoute?.(to);
      }, prefetchTimeout ?? defaultPrefetchTimeout);
    };

    // prefetch render
    useLayoutEffect(() => {
      if (prefetch === 'render' && to && lastRenderTarget.current !== to) {
        appData.preloadRoute?.(to);
        lastRenderTarget.current = to;
      }
    }, [prefetch, to]);

    // prefetch viewport
    useIntersectionObserver(
      ref,
      (entry) => {
        if (entry?.isIntersecting && to) {
          appData.preloadRoute?.(to);
        }
      },
      { rootMargin: '100px' },
      { disabled: prefetch !== 'viewport' || !to },
    );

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
