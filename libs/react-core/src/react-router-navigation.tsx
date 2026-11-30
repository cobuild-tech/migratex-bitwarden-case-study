import { ReactNode, useLayoutEffect, useMemo, useState } from "react";
import {
  useLocation,
  useMatches,
  useNavigate as useReactRouterNavigate,
  useParams as useReactRouterParams,
  useSearchParams,
} from "react-router-dom";
import { BehaviorSubject, distinctUntilChanged, map, Observable } from "rxjs";

import {
  IsActiveOptions,
  NavigateOptions,
  Navigation,
  NavigationCommands,
  NavigationProvider,
  NavigationRouteData,
  RouteParams,
} from "./navigation";

type LocationValue = { pathname: string; search: string; matchPaths: readonly string[] };

function routeParams(values: Readonly<Record<string, string | undefined>>): RouteParams {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(values).flatMap(([key, value]) => (value == null ? [] : [[key, value]])),
    ),
  );
}

function queryParams(values: URLSearchParams): RouteParams {
  return Object.freeze(Object.fromEntries(values));
}

function commandPath(commands: NavigationCommands): string {
  if (typeof commands === "string") {
    return commands;
  }
  return commands.map(String).join("/").replace(/\/+/g, "/");
}

function absolutePath(path: string): string {
  if (path === "") {
    return path;
  }
  return path.startsWith("/") || path.startsWith(".") ? path : `/${path}`;
}

function relativePath(path: string, matches: readonly string[]): string {
  const segments = path.split("/");
  let parents = 0;
  while (segments[0] === ".." || segments[0] === ".") {
    if (segments.shift() === "..") {
      parents += 1;
    }
  }
  const baseIndex = Math.max(0, matches.length - 1 - parents);
  const base = matches[baseIndex] ?? "/";
  return [base.replace(/\/$/, ""), ...segments].filter(Boolean).join("/") || "/";
}

function withQuery(
  pathname: string,
  currentSearch: string,
  options: Pick<NavigateOptions, "queryParams" | "queryParamsHandling">,
): string {
  const current = new URLSearchParams(currentSearch);
  const next =
    options.queryParamsHandling === "preserve"
      ? current
      : options.queryParamsHandling === "merge"
        ? new URLSearchParams(current)
        : new URLSearchParams();

  if (options.queryParamsHandling !== "preserve") {
    for (const [key, value] of Object.entries(options.queryParams ?? {})) {
      if (value == null) {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    }
  }

  const search = next.toString();
  return search === "" ? pathname : `${pathname}?${search}`;
}

function isPathActive(current: string, target: string, exact: boolean): boolean {
  const normalize = (path: string) => (path.length > 1 ? path.replace(/\/$/, "") : path);
  current = normalize(current);
  target = normalize(target);
  return exact
    ? current === target
    : target === "/" || current === target || current.startsWith(`${target}/`);
}

class ReactRouterNavigation implements Navigation {
  readonly params$ = new BehaviorSubject<RouteParams>(Object.freeze({}));
  readonly queryParams$ = new BehaviorSubject<RouteParams>(Object.freeze({}));
  readonly routeData$ = new BehaviorSubject<NavigationRouteData>(Object.freeze({}));
  private readonly location$ = new BehaviorSubject<LocationValue>({
    pathname: "/",
    search: "",
    matchPaths: ["/"],
  });
  private location: LocationValue = { pathname: "/", search: "", matchPaths: ["/"] };

  constructor(
    private readonly routerNavigate: ReturnType<typeof useReactRouterNavigate>,
    location: LocationValue,
    params: RouteParams,
    data: NavigationRouteData,
  ) {
    this.update(location, params, data);
  }

  update(location: LocationValue, params: RouteParams, data: NavigationRouteData): void {
    this.location = location;
    this.location$.next(location);
    this.params$.next(params);
    this.queryParams$.next(queryParams(new URLSearchParams(location.search)));
    this.routeData$.next(data);
  }

  navigate = async (
    commands: NavigationCommands,
    options: NavigateOptions = {},
  ): Promise<boolean> => {
    const rawPath = commandPath(commands);
    const pathname =
      rawPath === ""
        ? this.location.pathname
        : options.relative
          ? relativePath(rawPath, this.location.matchPaths)
          : absolutePath(rawPath);
    const target = withQuery(pathname, this.location.search, options);
    this.routerNavigate(target, {
      replace: options.replaceUrl,
      state:
        options.focusAfterNav === undefined
          ? options.state
          : {
              ...(typeof options.state === "object" ? options.state : {}),
              focusAfterNav: options.focusAfterNav,
            },
    });
    return true;
  };

  createHref = (
    commands: NavigationCommands,
    options: Pick<NavigateOptions, "queryParams" | "queryParamsHandling"> = {},
  ): string => {
    const rawPath = commandPath(commands);
    const pathname = rawPath === "" ? this.location.pathname : absolutePath(rawPath);
    return `#${withQuery(pathname, this.location.search, options)}`;
  };

  isActive$(commands: NavigationCommands, options: IsActiveOptions = {}): Observable<boolean> {
    const rawPath = commandPath(commands);
    return this.location$.pipe(
      map(({ pathname, matchPaths }) => {
        const target =
          rawPath === ""
            ? pathname
            : options.relative
              ? relativePath(rawPath, matchPaths)
              : absolutePath(rawPath);
        return isPathActive(pathname, target, options.exact ?? false);
      }),
      distinctUntilChanged(),
    );
  }
}

/** Selects the React Router implementation of the shared navigation hooks. */
export function ReactRouterNavigationProvider({ children }: { children?: ReactNode }) {
  const routerNavigate = useReactRouterNavigate();
  const params = useReactRouterParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const matches = useMatches();
  const currentParams = useMemo(() => routeParams(params), [params]);
  const matchPaths = useMemo(() => matches.map((match) => match.pathname), [matches]);
  const data = useMemo(
    () =>
      Object.freeze(
        Object.assign(
          {},
          ...matches.map((match) => {
            const handle = match.handle as
              | { data?: NavigationRouteData; resolvers?: Readonly<Record<string, string>> }
              | undefined;
            // Angular merges resolver results into the route's `data`; the guarded loader returns
            // them under the resolver keys.
            const loaderData = (match.data ?? {}) as Record<string, unknown>;
            const resolved = Object.fromEntries(
              Object.keys(handle?.resolvers ?? {})
                .filter((key) => key in loaderData)
                .map((key) => [key, loaderData[key]]),
            );
            return { ...(handle?.data ?? {}), ...resolved };
          }),
        ),
      ),
    [matches],
  );
  const currentLocation = useMemo<LocationValue>(
    () => ({
      pathname: location.pathname,
      search: searchParams.toString() ? `?${searchParams}` : "",
      matchPaths,
    }),
    [location.pathname, matchPaths, searchParams],
  );
  const [adapter] = useState(
    () => new ReactRouterNavigation(routerNavigate, currentLocation, currentParams, data),
  );

  useLayoutEffect(() => {
    adapter.update(currentLocation, currentParams, data);
  }, [adapter, currentLocation, currentParams, data]);

  return <NavigationProvider navigation={adapter}>{children}</NavigationProvider>;
}
