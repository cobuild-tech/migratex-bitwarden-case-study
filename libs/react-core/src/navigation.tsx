import { createContext, ReactNode, useContext, useMemo } from "react";
import { Observable, of } from "rxjs";

import { useObservable } from "./use-observable";

export type RouteParams = Readonly<Record<string, string>>;

/** A path (`"/vault"`, `"settings/account"`) or Angular-style command segments. */
export type NavigationCommands = string | readonly (string | number)[];

export interface NavigateOptions {
  queryParams?: Record<string, string | number | boolean | null | undefined>;
  /** Preserve or merge existing query params, matching Angular route navigation. */
  queryParamsHandling?: "merge" | "preserve";
  replaceUrl?: boolean;
  /** Resolve the commands against the current route rather than the root, like Angular's `relativeTo`. */
  relative?: boolean;
}

/**
 * Routing as seen by React pages. Until the shell flip (unit u31) it is backed by the Angular
 * router; after it, by React Router. Pages use the hooks below, never either router directly.
 */
export interface Navigation {
  navigate(commands: NavigationCommands, options?: NavigateOptions): Promise<boolean>;
  /** Route params, including those inherited from parent routes. */
  readonly params$: Observable<RouteParams>;
  readonly queryParams$: Observable<RouteParams>;
  /**
   * Whether the commands' URL is active, as `routerLinkActive` with `paths: "subset"` and query
   * params, matrix params and fragment ignored (the options `bit-tab-link` uses). Optional:
   * without it, `useIsActive` reports `false`.
   */
  isActive$?(
    commands: NavigationCommands,
    options?: Pick<NavigateOptions, "relative">,
  ): Observable<boolean>;
}

const NavigationContext = createContext<Navigation | null>(null);

const NO_PARAMS: RouteParams = Object.freeze({});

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

const NEVER_ACTIVE = of(false);

/** Whether a link to `commands` is active; see {@link Navigation.isActive$}. */
export function useIsActive(commands: NavigationCommands, relative = false): boolean {
  const navigation = useNavigation();
  const key = typeof commands === "string" ? commands : JSON.stringify(commands);
  const active$ = useMemo(
    () => navigation.isActive$?.(commands, { relative }) ?? NEVER_ACTIVE,
    // `commands` is keyed by value so inline arrays don't resubscribe on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, key, relative],
  );
  return useObservable(active$, false);
}

export function useParams(): RouteParams {
  return useObservable(useNavigation().params$, NO_PARAMS);
}

export function useQueryParams(): RouteParams {
  return useObservable(useNavigation().queryParams$, NO_PARAMS);
}
