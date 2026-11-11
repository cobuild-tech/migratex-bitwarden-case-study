import { StaticProvider, Type } from "@angular/core";
import { Route } from "@angular/router";
import { ComponentType } from "react";

import { devFlagEnabled, devFlagValue } from "@bitwarden/common/platform/misc/flags";

import {
  REACT_COMPONENT_PROVIDERS,
  REACT_PAGE,
  ReactRouteHostComponent,
} from "./react-route-host.component";

export type ReactRouteOptions = Omit<
  Route,
  "component" | "loadComponent" | "loadChildren" | "redirectTo"
> & {
  /** Id listed in the `reactRoutes` dev flag to serve the React page. */
  reactId: string;
  /** The React port. */
  react: ComponentType;
  /** The Angular component it replaces, served while the React page is switched off. */
  angular?: Type<unknown>;
  /**
   * Providers the Angular component brought in through its own `imports`/`providers`, added to
   * the route only while the React page is served, so the React page can resolve them.
   */
  reactProviders?: Route["providers"];
  /**
   * The Angular component's own `providers`. The host creates them in a child of its node
   * injector, as a component's `providers` are, so they inject the page's `ActivatedRoute`
   * rather than the one a route-level provider would see.
   */
  reactComponentProviders?: StaticProvider[];
};

/** Whether the `reactRoutes` dev flag switches this route to its React port. */
export function isReactRouteEnabled(reactId: string): boolean {
  if (!devFlagEnabled("reactRoutes")) {
    return false;
  }
  const reactRoutes = devFlagValue("reactRoutes") as string[];
  return Array.isArray(reactRoutes) && reactRoutes.includes(reactId);
}

/**
 * Declares a route that serves a React page when its id is in the `reactRoutes` dev flag, and the
 * original Angular component otherwise. Spread the result into a `Routes` array; it is empty
 * when the React page is off and there is no Angular component to fall back to.
 *
 * `children` stay Angular routes either way. A React page renders them where it places
 * `<AngularRouterOutlet />`, the counterpart of the Angular component's `<router-outlet>`.
 *
 * @example
 * ...reactRoute({ path: "settings/appearance", reactId: "appearance",
 *   react: AppearancePage, angular: AppearanceComponent }),
 */
export function reactRoute({
  reactId,
  react,
  angular,
  reactProviders,
  reactComponentProviders,
  ...route
}: ReactRouteOptions): Route[] {
  if (isReactRouteEnabled(reactId)) {
    return [
      {
        ...route,
        providers: [...(route.providers ?? []), ...(reactProviders ?? [])],
        component: ReactRouteHostComponent,
        data: {
          ...route.data,
          [REACT_PAGE]: react,
          ...(reactComponentProviders
            ? { [REACT_COMPONENT_PROVIDERS]: reactComponentProviders }
            : {}),
        },
      },
    ];
  }
  return angular == null ? [] : [{ ...route, component: angular }];
}
