export type QueryParams = Record<string, string | string[]>;

type QueryParamInput = Record<string, string | string[] | number | boolean | null | undefined>;

/**
 * The app URL (`/path?query`) of the navigation a guard is running for: Angular's
 * `RouterStateSnapshot.url`.
 *
 * The React build uses a hash router, so the browser URL is `https://host/#/path?query`. React
 * Router builds `request.url` from its own location (`origin + path + search`, no `#`), so the
 * path is normally already the pathname. A `#/...` fragment is also accepted, in case a caller
 * hands over the raw browser URL, and wins when present.
 */
export function routerPath(request: Request): string {
  const url = new URL(request.url);
  if (url.hash.startsWith("#/")) {
    return url.hash.slice(1);
  }
  return `${url.pathname}${url.search}`;
}

/** {@link routerPath} without its query string. */
export function routerPathname(request: Request): string {
  return routerPath(request).split(/[?#]/)[0];
}

export function requestSearch(request: Request): URLSearchParams {
  const path = routerPath(request);
  const index = path.indexOf("?");
  return new URLSearchParams(index < 0 ? "" : path.slice(index + 1).split("#")[0]);
}

/** Angular's `ActivatedRouteSnapshot.queryParams`: repeated keys become arrays. */
export function requestQueryParams(request: Request): QueryParams {
  const params: QueryParams = {};
  const search = requestSearch(request);
  for (const key of new Set(search.keys())) {
    const values = search.getAll(key);
    params[key] = values.length > 1 ? values : values[0];
  }
  return params;
}

export function requestQueryParam(request: Request, key: string): string | null {
  return requestSearch(request).get(key);
}

/**
 * `Router.createUrlTree(commands, { queryParams, fragment })` without a `relativeTo`, serialized.
 *
 * Like Angular, only the first command is split on `/` (so `../reports` resolves against the
 * root); later commands are single, encoded segments. Null and undefined query values are
 * dropped.
 */
export function buildPath(
  commands: readonly string[],
  options: { queryParams?: QueryParamInput; fragment?: string | null } = {},
): string {
  const segments: string[] = [];
  commands.forEach((command, index) => {
    if (index > 0) {
      segments.push(encodeURIComponent(command));
      return;
    }
    for (const part of command.split("/")) {
      if (part === "" || part === ".") {
        continue;
      }
      if (part === "..") {
        segments.pop();
      } else {
        segments.push(part);
      }
    }
  });

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(options.queryParams ?? {})) {
    if (value == null) {
      continue;
    }
    for (const item of Array.isArray(value) ? value : [value]) {
      search.append(key, String(item));
    }
  }
  const query = search.toString();
  const fragment =
    options.fragment == null || options.fragment === "" ? "" : `#${options.fragment}`;
  return `/${segments.join("/")}${query === "" ? "" : `?${query}`}${fragment}`;
}
