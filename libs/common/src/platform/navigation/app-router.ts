import { Observable } from "rxjs";

/** Route or query parameters, keyed by name (Angular's `Params` shape). */
export type AppParams = { [key: string]: any };

/** Read-only access to route or query parameters (Angular's `ParamMap` shape). */
export interface AppParamMap {
  has(name: string): boolean;
  /** The first value of the parameter, or `null` when it is absent. */
  get(name: string): string | null;
  /** Every value of the parameter, or `[]` when it is absent. */
  getAll(name: string): string[];
  readonly keys: string[];
}

/** The navigation options services use (a subset of Angular's `NavigationExtras`, without `relativeTo`). */
export interface AppNavigationExtras {
  queryParams?: AppParams | null;
  /** `"merge"` keeps the current query params, `"preserve"` keeps them and ignores `queryParams`. */
  queryParamsHandling?: "merge" | "preserve" | "" | null;
  fragment?: string;
  replaceUrl?: boolean;
  state?: { [key: string]: any };
}

/**
 * The app's router as seen by framework-free services: the current url, completed navigations and
 * navigation by commands or url. The React web app provides it over React Router; Angular clients
 * provide it over Angular's `Router` (`AngularAppRouter` in `@bitwarden/angular`).
 */
export abstract class AppRouter {
  /** The current url, Angular style: path + query + fragment with a leading slash (`/vault?x=1`). */
  abstract get url(): string;

  /** Emits the url after every completed navigation (Angular's `NavigationEnd.url`). */
  abstract readonly navigationEnd$: Observable<string>;

  /**
   * Navigates like Angular's `router.navigate(commands, extras)` without `relativeTo`: the commands
   * are joined under the root; empty commands keep the current path.
   */
  abstract navigate(commands: readonly unknown[], extras?: AppNavigationExtras): Promise<boolean>;

  /** Navigates to an absolute url such as `/vault?x=1`. */
  abstract navigateByUrl(
    url: string,
    extras?: Pick<AppNavigationExtras, "replaceUrl" | "state">,
  ): Promise<boolean>;
}

/** A point-in-time view of {@link AppActivatedRoute}. */
export interface AppRouteSnapshot {
  readonly params: AppParams;
  readonly queryParams: AppParams;
  readonly paramMap: AppParamMap;
  readonly queryParamMap: AppParamMap;
  readonly fragment: string | null;
}

/**
 * The parameters of the current route (a subset of Angular's `ActivatedRoute`). Every stream emits
 * the current value on subscribe and again when it changes.
 */
export abstract class AppActivatedRoute {
  abstract readonly params: Observable<AppParams>;
  abstract readonly queryParams: Observable<AppParams>;
  abstract readonly paramMap: Observable<AppParamMap>;
  abstract readonly queryParamMap: Observable<AppParamMap>;
  abstract readonly fragment: Observable<string | null>;
  abstract get snapshot(): AppRouteSnapshot;
}

/** Wraps parameters in an {@link AppParamMap} (Angular's `convertToParamMap`). */
export function convertToAppParamMap(params: AppParams): AppParamMap {
  const has = (name: string) => Object.prototype.hasOwnProperty.call(params, name);
  return {
    has,
    get: (name) => {
      if (!has(name)) {
        return null;
      }
      const value = params[name];
      return Array.isArray(value) ? value[0] : value;
    },
    getAll: (name) => {
      if (!has(name)) {
        return [];
      }
      const value = params[name];
      return Array.isArray(value) ? value : [value];
    },
    get keys() {
      return Object.keys(params);
    },
  };
}
