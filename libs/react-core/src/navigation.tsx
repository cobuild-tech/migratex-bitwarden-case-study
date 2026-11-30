import { createContext, ReactNode, useCallback, useContext, useMemo } from "react";
import { combineLatest, Observable, of } from "rxjs";

import { useObservable } from "./use-observable";

export type RouteParams = Readonly<Record<string, string>>;

/** A path (`"/vault"`, `"settings/account"`) or Angular-style command segments. */
export type NavigationCommands = string | readonly (string | number)[];

/** How `isActive$` matches; see {@link Navigation.isActive$}. */
export interface IsActiveOptions {
  /** Resolve the commands against the current route rather than the root. */
  relative?: boolean;
  /**
   * Match the path exactly (Angular `paths: "exact"`) instead of as a subset, still ignoring query
   * params, matrix params and fragment (the vault nav's `EXACT_PATH`).
   */
  exact?: boolean;
}

export interface NavigateOptions {
  queryParams?: Record<string, string | number | boolean | null | undefined>;
  /** Preserve or merge existing query params, matching Angular route navigation. */
  queryParamsHandling?: "merge" | "preserve";
  replaceUrl?: boolean;
  /** State exposed as `location.state` to the destination route. */
  state?: unknown;
  /** Resolve the commands against the current route rather than the root, like Angular's `relativeTo`. */
  relative?: boolean;
  /**
   * Where focus goes after the navigation, as Angular's router `state.focusAfterNav`
   * (`RouterFocusManagerService`): omitted focuses `<main>`, `false` leaves focus where it is
   * (filters, search), a selector focuses that element.
   */
  focusAfterNav?: boolean | string;
}

/**
 * Routing as seen by React pages. Until the shell flip (unit u31) it is backed by the Angular
 * router; after it, by React Router. Pages use the hooks below, never either router directly.
 */
export interface Navigation {
  navigate(commands: NavigationCommands, options?: NavigateOptions): Promise<boolean>;
  /** Builds the hash href for a router link without navigating. */
  createHref?(
    commands: NavigationCommands,
    options?: Pick<NavigateOptions, "queryParams" | "queryParamsHandling">,
  ): string;
  /** Route params, including those inherited from parent routes. */
  readonly params$: Observable<RouteParams>;
  readonly queryParams$: Observable<RouteParams>;
  /** Data inherited from the currently matched route handles. */
  readonly routeData$?: Observable<NavigationRouteData>;
  /**
   * Whether the commands' URL is active, as `routerLinkActive` with `paths: "subset"` and query
   * params, matrix params and fragment ignored (the options `bit-tab-link` uses), or with
   * `exact` the path matched exactly. Optional: without it, `useIsActive` reports `false`.
   */
  isActive$?(commands: NavigationCommands, options?: IsActiveOptions): Observable<boolean>;
}

const NavigationContext = createContext<Navigation | null>(null);

const NO_PARAMS: RouteParams = Object.freeze({});
export type NavigationRouteData = Readonly<Record<string, unknown>>;
const NO_ROUTE_DATA: NavigationRouteData = Object.freeze({});
const NO_ROUTE_DATA$ = of(NO_ROUTE_DATA);

export function NavigationProvider({
  navigation,
  children,
}: {
  navigation: Navigation;
  children?: ReactNode;
}) {
  return <NavigationContext.Provider value={navigation}>{children}</NavigationContext.Provider>;
}

function useNavigation(): Navigation {
  const navigation = useContext(NavigationContext);
  if (navigation == null) {
    throw new Error("Navigation hooks must be used inside a NavigationProvider.");
  }
  return navigation;
}

/** Returns a stable `navigate` function, safe to list in effect dependencies. */
export function useNavigate(): Navigation["navigate"] {
  const navigation = useNavigation();
  return useMemo(() => navigation.navigate.bind(navigation), [navigation]);
}

/** Current path and query string, updated after each navigation. */
export function useCurrentUrl(): string {
  const navigation = useNavigation();
  const params = useObservable(navigation.queryParams$, NO_PARAMS);
  const href = navigation.createHref?.([], { queryParamsHandling: "preserve" }) ?? "#/";
  void params;
  return href.startsWith("#") ? href.slice(1) : href;
}

/**
 * Builds router-link hrefs while retaining the Angular call-site shape used by the vault nav.
 * Passing `true` is the legacy shorthand for `queryParamsHandling: "preserve"`. `queryParams` are
 * applied like a routerLink's `[queryParams]` (a `null` value removes that key when merging).
 */
export function useRouteHref(): (
  commands: NavigationCommands | undefined,
  queryParamsHandling?: boolean | "preserve" | "merge",
  queryParams?: NavigateOptions["queryParams"],
) => string | undefined {
  const navigation = useNavigation();
  // Keep the caller subscribed so preserved/merged hrefs are rebuilt after query navigation.
  useQueryParams();
  return useCallback(
    (commands, queryParamsHandling, queryParams) =>
      commands == null
        ? undefined
        : navigation.createHref?.(commands, {
            queryParamsHandling:
              queryParamsHandling === true ? "preserve" : queryParamsHandling || undefined,
            ...(queryParams === undefined ? {} : { queryParams }),
          }),
    [navigation],
  );
}

const NEVER_ACTIVE = of(false);

/** Whether a link to `commands` is active; see {@link Navigation.isActive$}. */
export function useIsActive(
  commands: NavigationCommands,
  relative = false,
  exact = false,
): boolean {
  const navigation = useNavigation();
  const key = typeof commands === "string" ? commands : JSON.stringify(commands);
  const active$ = useMemo(
    () => navigation.isActive$?.(commands, { relative, exact }) ?? NEVER_ACTIVE,
    // `commands` is keyed by value so inline arrays don't resubscribe on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, key, relative, exact],
  );
  return useObservable(active$, false);
}

const NO_FLAGS: readonly boolean[] = Object.freeze([]);

/**
 * Whether each of several links is active, in order — {@link useIsActive} for a list whose length
 * varies (hooks can't run in a loop). Every flag is `false` until the router reports.
 */
export function useActiveFlags(
  list: readonly NavigationCommands[],
  options: Omit<IsActiveOptions, "relative"> = {},
): readonly boolean[] {
  const navigation = useNavigation();
  const exact = options.exact ?? false;
  const key = JSON.stringify(list);
  const flags$ = useMemo(
    () =>
      list.length === 0
        ? of(NO_FLAGS)
        : combineLatest(
            list.map((commands) => navigation.isActive$?.(commands, { exact }) ?? NEVER_ACTIVE),
          ),
    // `list` is keyed by value so inline arrays don't resubscribe on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, key, exact],
  );
  const flags = useObservable(flags$, NO_FLAGS);
  return flags.length === list.length ? flags : list.map(() => false);
}

export function useParams(): RouteParams {
  return useObservable(useNavigation().params$, NO_PARAMS);
}

export function useQueryParams(): RouteParams {
  return useObservable(useNavigation().queryParams$, NO_PARAMS);
}

/** Route `data` from Angular today or merged React Router route handles after the shell flip. */
export function useRouteData(): NavigationRouteData {
  return useObservable(useNavigation().routeData$ ?? NO_ROUTE_DATA$, NO_ROUTE_DATA);
}
