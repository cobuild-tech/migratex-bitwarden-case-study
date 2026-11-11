import { Injector } from "@angular/core";

import { RouterOutletHostComponent } from "@bitwarden/angular/react-bridge";
import { useService } from "@bitwarden/react-core";

import { AngularComponentHost } from "./angular-component-host";

/**
 * The `<router-outlet>` of a React page served by `reactRoute()`: renders the route's Angular
 * `children` (which may themselves be `reactRoute()` pages). The outlet is created under the
 * page's node injector, so it binds to this route's child outlet contexts. Remove it when the
 * shell flips to React Router (u31), where `<Outlet />` takes its place.
 */
export function AngularRouterOutlet() {
  const injector = useService(Injector);
  return <AngularComponentHost component={RouterOutletHostComponent} elementInjector={injector} />;
}
