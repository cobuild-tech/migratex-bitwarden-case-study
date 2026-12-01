import { ActivatedRoute, NavigationEnd, Router } from "@angular/router";
import { filter, map, Observable } from "rxjs";

import {
  AppActivatedRoute,
  AppNavigationExtras,
  AppParamMap,
  AppParams,
  AppRouter,
  AppRouteSnapshot,
} from "@bitwarden/common/platform/navigation";

/** {@link AppRouter} over Angular's `Router`, for the Angular clients (browser, desktop). */
export class AngularAppRouter extends AppRouter {
  readonly navigationEnd$: Observable<string>;

  constructor(private readonly router: Router) {
    super();
    this.navigationEnd$ = router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.url),
    );
  }

  get url(): string {
    return this.router.url;
  }

  navigate(commands: readonly unknown[], extras?: AppNavigationExtras): Promise<boolean> {
    return this.router.navigate([...commands], extras);
  }

  navigateByUrl(
    url: string,
    extras?: Pick<AppNavigationExtras, "replaceUrl" | "state">,
  ): Promise<boolean> {
    return this.router.navigateByUrl(url, extras);
  }
}

/** {@link AppActivatedRoute} over an Angular `ActivatedRoute`. */
export class AngularAppActivatedRoute extends AppActivatedRoute {
  readonly params: Observable<AppParams>;
  readonly queryParams: Observable<AppParams>;
  readonly paramMap: Observable<AppParamMap>;
  readonly queryParamMap: Observable<AppParamMap>;
  readonly fragment: Observable<string | null>;

  constructor(private readonly route: ActivatedRoute) {
    super();
    this.params = route.params;
    this.queryParams = route.queryParams;
    this.paramMap = route.paramMap;
    this.queryParamMap = route.queryParamMap;
    this.fragment = route.fragment;
  }

  get snapshot(): AppRouteSnapshot {
    return this.route.snapshot;
  }
}
