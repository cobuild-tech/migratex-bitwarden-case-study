import { Injector } from "@angular/core";
import { Outlet, useInRouterContext } from "react-router";

import { RouterOutletHostComponent } from "@bitwarden/angular/react-bridge";
import { useService } from "@bitwarden/react-core";

import { AngularComponentHost } from "./angular-component-host";

/**
 * The `<router-outlet>` of a React page served by `reactRoute()`: renders the route's Angular
 * `children` (which may themselves be `reactRoute()` pages). The outlet is created under the
 * page's node injector, so it binds to this route's child outlet contexts.
 *
 * Under React Router (the flipped shell) the same pages render the route `<Outlet />` instead, so
 * one page serves both builds. Remove this component in u32 together with the Angular host.
 */
export function AngularRouterOutlet() {
  return useInRouterContext() ? <Outlet /> : <AngularRouterOutletHost />;
}

function AngularRouterOutletHost() {
  const injector = useService(Injector);
  return <AngularComponentHost component={RouterOutletHostComponent} elementInjector={injector} />;
}
