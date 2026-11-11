import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";

/**
 * A bare `<router-outlet>` that a React page mounts (through `AngularRouterOutlet`) to render
 * its route's Angular `children`. It must be created with the page's node injector as its element
 * injector, so the outlet registers with that route's child outlet contexts.
 */
@Component({
  selector: "bit-react-router-outlet",
  template: "<router-outlet />",
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "tw-contents" },
})
export class RouterOutletHostComponent {}
