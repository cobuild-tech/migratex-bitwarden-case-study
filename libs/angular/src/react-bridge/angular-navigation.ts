import { NgZone } from "@angular/core";
import {
  ActivatedRoute,
  IsActiveMatchOptions,
  NavigationEnd,
  Params,
  Router,
} from "@angular/router";
import { distinctUntilChanged, filter, map, Observable, startWith } from "rxjs";

import {
  IsActiveOptions,
  NavigateOptions,
  Navigation,
  NavigationCommands,
  RouteParams,
} from "@bitwarden/react-core";

/**
 * Converts Angular params to string params, returning the same object for the same input so
 * every subscriber (and React's snapshot comparison) sees one stable reference per emission.
 */
function toRouteParams(): (params: Params) => RouteParams {
  let lastInput: Params | undefined;
  let lastOutput: RouteParams = {};
  return (params) => {
    if (params !== lastInput) {
      lastInput = params;
      lastOutput = Object.freeze(
        Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])),
      );
    }
    return lastOutput;
  };
}

/** The match options `bit-tab-link` gives `routerLinkActive`. */
const TAB_LINK_MATCH: IsActiveMatchOptions = {
  paths: "subset",
  queryParams: "ignored",
  matrixParams: "ignored",
  fragment: "ignored",
};

/** `EXACT_PATH` in libs/vault: the path matched exactly, everything else ignored. */
const EXACT_MATCH: IsActiveMatchOptions = { ...TAB_LINK_MATCH, paths: "exact" };

/** React's {@link Navigation}, backed by the Angular router and the host route. */
export class AngularNavigation implements Navigation {
  readonly params$: Observable<RouteParams>;
  readonly queryParams$: Observable<RouteParams>;
  readonly routeData$: Observable<Readonly<Record<string, unknown>>>;

  constructor(
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly ngZone: NgZone,
  ) {
    this.params$ = route.params.pipe(map(toRouteParams()));
    this.queryParams$ = route.queryParams.pipe(map(toRouteParams()));
    this.routeData$ = route.data;
  }

  createHref(
    commands: NavigationCommands,
    options: Pick<NavigateOptions, "queryParamsHandling"> = {},
  ): string {
    const segments = typeof commands === "string" ? [commands] : [...commands];
    return `#${this.router.serializeUrl(
      this.router.createUrlTree(segments, { queryParamsHandling: options.queryParamsHandling }),
    )}`;
  }

  navigate(commands: NavigationCommands, options: NavigateOptions = {}): Promise<boolean> {
    const segments = typeof commands === "string" ? [commands] : [...commands];
    // React event handlers can run outside the Angular zone; navigate inside it so the view updates.
    return this.ngZone.run(() =>
      this.router.navigate(segments, {
        queryParams: options.queryParams,
        queryParamsHandling: options.queryParamsHandling,
        replaceUrl: options.replaceUrl,
        relativeTo: options.relative ? this.route : undefined,
        state:
          options.focusAfterNav === undefined
            ? undefined
            : { focusAfterNav: options.focusAfterNav },
      }),
    );
  }

  isActive$(commands: NavigationCommands, options: IsActiveOptions = {}): Observable<boolean> {
    const segments = typeof commands === "string" ? [commands] : [...commands];
    // routerLinkActive re-checks on every NavigationEnd, against a tree built from the commands.
    return this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() =>
        this.router.isActive(
          this.router.createUrlTree(segments, {
            relativeTo: options.relative ? this.route : undefined,
          }),
          options.exact ? EXACT_MATCH : TAB_LINK_MATCH,
        ),
      ),
      distinctUntilChanged(),
    );
  }
}
