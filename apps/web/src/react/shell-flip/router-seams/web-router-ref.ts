import { BehaviorSubject, Observable, Subject } from "rxjs";

/** The slice of a React Router data router (`createHashRouter` result) that the ref drives. */
export interface BindableRouter {
  state: {
    location: { pathname: string; search: string; hash: string; key?: string };
    matches?: readonly { params: Readonly<Record<string, string | undefined>> }[];
    navigation?: { state: string };
  };
  subscribe(listener: (state: BindableRouter["state"]) => void): () => void;
  navigate(to: string, opts?: { replace?: boolean; state?: unknown }): Promise<void>;
}

export interface WebNavigationEnd {
  /** The url as Angular's `NavigationEnd.url`: path + search + hash, with a leading slash. */
  url: string;
}

/** Subset of Angular's `NavigationExtras` that services in the container use. */
export interface WebNavigationExtras {
  queryParams?: Record<string, unknown> | null;
  queryParamsHandling?: "merge" | "preserve" | "" | null;
  fragment?: string;
  replaceUrl?: boolean;
  state?: Record<string, unknown>;
}

/**
 * The URL the hash router would start on, derived from `window.location.hash` the way Angular's
 * `HashLocationStrategy` reads it: `#/vault?x=1` becomes `/vault?x=1`.
 */
export function urlFromWindowHash(hash: string): string {
  const path = hash.startsWith("#") ? hash.slice(1) : hash;
  if (path === "") {
    return "/";
  }
  return path.startsWith("/") ? path : "/" + path;
}

function stateToUrl(location: BindableRouter["state"]["location"]): string {
  // The hash router's `pathname` is the part after `#`, so this is already the Angular-style url.
  return (location.pathname || "/") + (location.search ?? "") + (location.hash ?? "");
}

function appendQuery(search: URLSearchParams, params: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(params)) {
    if (value == null) {
      continue;
    }
    for (const v of Array.isArray(value) ? value : [value]) {
      if (v != null) {
        search.append(key, String(v));
      }
    }
  }
}

/**
 * Builds the url Angular's `router.navigate(commands, extras)` would navigate to, for the absolute
 * (no `relativeTo`) case: segments are joined under the root, a `/`-led first segment is the root.
 */
export function commandsToUrl(
  commands: readonly unknown[],
  extras: WebNavigationExtras = {},
  currentUrl = "/",
): string {
  const segments: string[] = [];
  for (const command of commands) {
    if (command == null || typeof command === "object") {
      continue;
    }
    for (const part of String(command).split("/")) {
      if (part !== "") {
        segments.push(encodeURIComponent(part));
      }
    }
  }
  const path = "/" + segments.join("/");

  const [beforeHash, currentFragment] = splitOnce(currentUrl, "#");
  const [, currentSearch] = splitOnce(beforeHash, "?");

  const search = new URLSearchParams();
  if (extras.queryParamsHandling === "merge" || extras.queryParamsHandling === "preserve") {
    appendQuery(search, Object.fromEntries(new URLSearchParams(currentSearch ?? "")));
  }
  if (extras.queryParamsHandling !== "preserve" && extras.queryParams) {
    appendQuery(search, extras.queryParams);
  }
  const query = search.toString();

  const fragment =
    extras.fragment != null
      ? extras.fragment
      : extras.queryParamsHandling === "preserve"
        ? currentFragment
        : undefined;

  return path + (query ? "?" + query : "") + (fragment ? "#" + fragment : "");
}

function splitOnce(value: string, separator: string): [string, string | undefined] {
  const index = value.indexOf(separator);
  return index < 0 ? [value, undefined] : [value.slice(0, index), value.slice(index + 1)];
}

/**
 * A framework-free reference to "the router" for services in the container. React Router owns the
 * URL; `main.tsx` calls `bind(router)` once with the `createHashRouter` result. Until then the
 * ref reports the url in `window.location.hash` and queues navigations, so services built during
 * bootstrap work. Replaces the Angular `Router` for the Router-bound seams (u31 h1e).
 */
export class WebRouterRef {
  private readonly urlSubject: BehaviorSubject<string>;
  private readonly paramsSubject = new BehaviorSubject<Record<string, string>>({});
  private readonly navigationEndSubject = new Subject<WebNavigationEnd>();
  private router: BindableRouter | null = null;
  private pending: { url: string; replace: boolean; state?: unknown }[] = [];
  private lastKey: string | undefined;

  /** Emits the current url immediately and on every change (Angular-style: "/vault?x=1"). */
  readonly url$: Observable<string>;
  /** Merged route params of the matched routes. */
  readonly params$: Observable<Record<string, string>> = this.paramsSubject.asObservable();
  /** Emits after each completed navigation, like Angular's `NavigationEnd`. */
  readonly navigationEnd$: Observable<WebNavigationEnd> = this.navigationEndSubject.asObservable();

  constructor(private readonly win: Pick<Window, "location"> = window) {
    this.urlSubject = new BehaviorSubject(urlFromWindowHash(this.win.location.hash));
    this.url$ = this.urlSubject.asObservable();
  }

  get url(): string {
    return this.urlSubject.value;
  }

  get isBound(): boolean {
    return this.router != null;
  }

  /** Connects the ref to the React Router data router, once. Flushes queued navigations. */
  bind(router: BindableRouter): void {
    if (this.router != null) {
      throw new Error("WebRouterRef is already bound to a router.");
    }
    this.router = router;
    this.lastKey = router.state.location.key;
    this.apply(router.state, false);
    router.subscribe((state) => {
      const idle = state.navigation == null || state.navigation.state === "idle";
      const key = state.location.key;
      const changed = key !== this.lastKey;
      this.apply(state, idle && changed);
      if (idle) {
        this.lastKey = key;
      }
    });
    const queued = this.pending;
    this.pending = [];
    for (const n of queued) {
      void router.navigate(n.url, { replace: n.replace, state: n.state });
    }
  }

  /** `router.navigate(commands, extras)` as Angular callers use it. Resolves true like Angular. */
  async navigate(commands: readonly unknown[], extras: WebNavigationExtras = {}): Promise<boolean> {
    return this.navigateByUrl(commandsToUrl(commands, extras, this.url), extras);
  }

  async navigateByUrl(
    url: string,
    extras: Pick<WebNavigationExtras, "replaceUrl" | "state"> = {},
  ): Promise<boolean> {
    const target = urlFromWindowHash(url);
    const replace = extras.replaceUrl ?? false;
    if (this.router == null) {
      this.pending.push({ url: target, replace, state: extras.state });
      return true;
    }
    await this.router.navigate(target, { replace, state: extras.state });
    return true;
  }

  private apply(state: BindableRouter["state"], emitEnd: boolean): void {
    const url = stateToUrl(state.location);
    const params: Record<string, string> = {};
    for (const match of state.matches ?? []) {
      for (const [k, v] of Object.entries(match.params)) {
        if (v != null) {
          params[k] = v;
        }
      }
    }
    this.paramsSubject.next(params);
    if (url !== this.urlSubject.value) {
      this.urlSubject.next(url);
    }
    if (emitEnd) {
      this.navigationEndSubject.next({ url });
    }
  }
}
