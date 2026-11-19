import { Router } from "@angular/router";
import { EMPTY } from "rxjs";

import { WebNavigationExtras, WebRouterRef } from "./web-router-ref";

/**
 * Lets the existing Router-bound classes (`WebEnvironmentService`, `WebLoginComponentService`,
 * `WebVaultPremiumUpgradePromptService`, `RouterService`) run unchanged on `WebRouterRef`. Only the
 * members those classes read are provided: `url`, `navigate`, `navigateByUrl`, and an `events`
 * stream that never emits (consumers that need navigation events subscribe to the ref).
 */
export function angularRouterShim(ref: WebRouterRef): Router {
  const shim = {
    get url() {
      return ref.url;
    },
    events: EMPTY,
    navigate: (commands: unknown[], extras?: WebNavigationExtras) => ref.navigate(commands, extras),
    navigateByUrl: (url: string | { toString(): string }, extras?: WebNavigationExtras) =>
      ref.navigateByUrl(String(url), extras),
  };
  return shim as unknown as Router;
}
