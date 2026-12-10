import { createPath, parsePath } from 'history';
// @ts-ignore
import React from 'react';
import {
  generatePath,
  Navigate,
  Outlet,
  useLocation,
  useParams,
} from 'react-router-dom';
import { useAppData, useRouteProps } from './appContext';
import { RouteContext, useRouteData } from './routeContext';
import { IClientRoute, IRoute, IRoutesById } from './types';

export function createClientRoutes(opts: {
  routesById: IRoutesById;
  routeComponents: Record<string, any>;
  parentId?: string;
  loadingComponent?: React.ReactNode;
  reactRouter5Compat?: boolean;
  useStream?: boolean;
}) {
  const { routesById, routeComponents, useStream = true } = opts;
  const childrenByParent = new Map<string | undefined, string[]>();
  for (const id of Object.keys(routesById)) {
    const parent = routesById[id].parentId;
    const siblings = childrenByParent.get(parent);
    if (siblings) siblings.push(id);
    else childrenByParent.set(parent, [id]);
  }

  function buildChildren(parentId?: string): IClientRoute[] {
    return (childrenByParent.get(parentId) || []).map((id) => {
      const route = createClientRoute({
        route: routesById[id],
        routeComponent: routeComponents[id],
        loadingComponent: opts.loadingComponent,
        reactRouter5Compat: opts.reactRouter5Compat,
        ...(opts.reactRouter5Compat && {
          hasChildren: childrenByParent.has(id),
        }),
        useStream,
      });
      const children = buildChildren(route.id);
      if (children.length > 0) {
        route.children = children;
        // compatible with @ant-design/pro-layout
        route.routes = children;
      }
      return route;
    });
  }

  return buildChildren(opts.parentId);
}

function NavigateWithParams(props: { to: string }) {
  const params = useParams();
  let to = generatePath(props.to, params);
  const routeProps = useRouteProps();
  const location = useLocation();
  if (routeProps?.keepQuery) {
    const target = parsePath(to);
    // Keep the original encoding, duplicate keys, and query order.
    const search = [target.search?.slice(1), location.search.slice(1)]
      .filter(Boolean)
      .join('&');
    to = createPath({
      pathname: target.pathname ?? '',
      search,
      hash: target.hash ?? location.hash,
    });
  }
  const propsWithParams = {
    ...props,
    to,
  };
  return <Navigate replace={true} {...propsWithParams} />;
}

function createClientRoute(opts: {
  route: IRoute;
  routeComponent: any;
  loadingComponent?: React.ReactNode;
  hasChildren?: boolean;
  reactRouter5Compat?: boolean;
  useStream?: boolean;
}): IClientRoute {
  const { route, useStream = true } = opts;
  const { redirect, ...props } = route;
  const Remote = opts.reactRouter5Compat
    ? RemoteComponentReactRouter5
    : RemoteComponent;
  return {
    element: redirect ? (
      <NavigateWithParams to={redirect} />
    ) : (
      <RouteContext.Provider
        value={{
          route: opts.route,
        }}
      >
        <Remote
          loader={React.memo(opts.routeComponent)}
          loadingComponent={opts.loadingComponent || DefaultLoading}
          hasChildren={opts.hasChildren}
          useStream={useStream}
        />
      </RouteContext.Provider>
    ),
    ...props,
  };
}

function DefaultLoading() {
  return <div />;
}

function RemoteComponentReactRouter5(props: any) {
  const { route } = useRouteData();
  const { history, clientRoutes } = useAppData();
  const params = useParams();
  const match = {
    params,
    isExact: true,
    path: route.path,
    url: history.location.pathname,
  };

  // staticContext 没有兼容 好像没看到对应的兼容写法
  const Component = props.loader;
  const ComponentProps = {
    location: history.location,
    match,
    history,
    params,
    route,
    routes: clientRoutes,
  };
  return props.useStream ? (
    <React.Suspense fallback={<props.loadingComponent />}>
      <Component {...ComponentProps}>
        {props.hasChildren && <Outlet />}
      </Component>
    </React.Suspense>
  ) : (
    <Component {...ComponentProps}>{props.hasChildren && <Outlet />}</Component>
  );
}

function RemoteComponent(props: any) {
  const Component = props.loader;
  return props.useStream ? (
    <React.Suspense fallback={<props.loadingComponent />}>
      <Component />
    </React.Suspense>
  ) : (
    <Component />
  );
}
