import { distinctUntilChanged, map, Observable, take } from "rxjs";

import {
  AppActivatedRoute,
  AppNavigationExtras,
  AppParamMap,
  AppParams,
  AppRouter,
  AppRouteSnapshot,
  convertToAppParamMap,
} from "@bitwarden/common/platform/navigation";

import { WebRouterRef } from "./web-router-ref";

function splitUrl(url: string): { path: string; query: string; fragment: string | null } {
  const hashIndex = url.indexOf("#");
  const beforeHash = hashIndex < 0 ? url : url.slice(0, hashIndex);
  const fragment = hashIndex < 0 ? null : url.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf("?");
  return {
    path: queryIndex < 0 ? beforeHash : beforeHash.slice(0, queryIndex),
    query: queryIndex < 0 ? "" : beforeHash.slice(queryIndex + 1),
    fragment,
  };
}

function parseQuery(query: string): AppParams {
  const params: AppParams = {};
  for (const pair of query.split("&")) {
    if (pair === "") {
      continue;
    }
    const eq = pair.indexOf("=");
    const key = decodeURIComponent((eq < 0 ? pair : pair.slice(0, eq)).replace(/\+/g, " "));
    const value = eq < 0 ? "" : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " "));
    const existing = params[key];
    if (existing === undefined) {
      params[key] = value;
    } else {
      params[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
    }
  }
  return params;
}

function sameRecord(a: AppParams, b: AppParams): boolean {
  const aKeys = Object.keys(a);
  return (
    aKeys.length === Object.keys(b).length &&
    aKeys.every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]))
  );
}

function currentValue<T>(source: Observable<T>): T {
  let value!: T;
  source.pipe(take(1)).subscribe((v) => (value = v));
  return value;
}

/**
 * The url Angular's `router.navigate(commands, extras)` would reach, for navigations without
 * `relativeTo`. Unlike `commandsToUrl` in `WebRouterRef` this keeps the current path when
 * `commands` is empty (the `navigate([], { queryParams, queryParamsHandling: "merge" })` idiom the
 * vault services use) and lets a `null` query param remove a merged key.
 */
export function buildNavigationUrl(
  currentUrl: string,
  commands: readonly unknown[],
  extras: AppNavigationExtras = {},
): string {
  const current = splitUrl(currentUrl);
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
  const path = commands.length === 0 ? current.path || "/" : "/" + segments.join("/");

  const query = new Map<string, unknown>();
  const handling = extras.queryParamsHandling ?? "";
  if (handling === "merge" || handling === "preserve") {
    for (const [key, value] of Object.entries(parseQuery(current.query))) {
      query.set(key, value);
    }
  }
  if (handling !== "preserve") {
    for (const [key, value] of Object.entries(extras.queryParams ?? {})) {
      if (value == null) {
        query.delete(key);
      } else {
        query.set(key, value);
      }
    }
  }
  const search = [...query.entries()]
    .flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (v) => `${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`,
      ),
    )
    .join("&");

  return path + (search ? "?" + search : "") + (extras.fragment ? "#" + extras.fragment : "");
}

/** {@link AppRouter} over `WebRouterRef` (React Router). */
export class WebAppRouter extends AppRouter {
  readonly navigationEnd$: Observable<string>;

  constructor(private readonly ref: WebRouterRef) {
    super();
    this.navigationEnd$ = ref.navigationEnd$.pipe(map((e) => e.url));
  }

  get url(): string {
    return this.ref.url;
  }

  navigate(commands: readonly unknown[], extras: AppNavigationExtras = {}): Promise<boolean> {
    return this.ref.navigateByUrl(buildNavigationUrl(this.ref.url, commands, extras), {
      replaceUrl: extras.replaceUrl,
      state: extras.state,
    });
  }

  navigateByUrl(
    url: string,
    extras?: Pick<AppNavigationExtras, "replaceUrl" | "state">,
  ): Promise<boolean> {
    return this.ref.navigateByUrl(url, extras);
  }
}

/**
 * {@link AppActivatedRoute} over `WebRouterRef`: the merged params of the matched routes and the
 * query string and fragment of the current url.
 */
export class WebAppActivatedRoute extends AppActivatedRoute {
  readonly params: Observable<AppParams>;
  readonly queryParams: Observable<AppParams>;
  readonly paramMap: Observable<AppParamMap>;
  readonly queryParamMap: Observable<AppParamMap>;
  readonly fragment: Observable<string | null>;

  constructor(ref: WebRouterRef) {
    super();
    // One emission per url change, with params read at that moment (the ref updates params first).
    const state$ = ref.url$.pipe(map((url) => ({ url, params: currentValue(ref.params$) })));
    this.params = state$.pipe(
      map((s): AppParams => s.params),
      distinctUntilChanged(sameRecord),
    );
    this.queryParams = state$.pipe(
      map((s) => parseQuery(splitUrl(s.url).query)),
      distinctUntilChanged(sameRecord),
    );
    this.fragment = state$.pipe(
      map((s) => splitUrl(s.url).fragment),
      distinctUntilChanged(),
    );
    this.paramMap = this.params.pipe(map(convertToAppParamMap));
    this.queryParamMap = this.queryParams.pipe(map(convertToAppParamMap));
  }

  get snapshot(): AppRouteSnapshot {
    const params = currentValue(this.params);
    const queryParams = currentValue(this.queryParams);
    return {
      params,
      queryParams,
      fragment: currentValue(this.fragment),
      paramMap: convertToAppParamMap(params),
      queryParamMap: convertToAppParamMap(queryParams),
    };
  }
}
