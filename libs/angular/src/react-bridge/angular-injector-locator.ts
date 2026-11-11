import { Injector, ProviderToken } from "@angular/core";

import { DialogService as ReactDialogService } from "@bitwarden/react-components";
import { ServiceLocator, ServiceToken } from "@bitwarden/react-core";

import { ReactDialogBridge } from "./react-dialog-bridge";
import { REACT_SERVICE_ALIASES } from "./react-service-aliases";

/**
 * Resolves React's services from the live Angular injector, so a React page and the Angular app
 * around it share one set of service instances: one session, one copy of the in-memory keys.
 */
export class AngularInjectorLocator implements ServiceLocator {
  private reactDialogBridge?: ReactDialogBridge;

  constructor(private readonly injector: Injector) {}

  get<T>(token: ServiceToken<T>): T {
    if (token === ReactDialogService) {
      return (this.reactDialogBridge ??= this.injector.get(ReactDialogBridge)) as T;
    }
    return this.injector.get<T>(this.resolve(token));
  }

  getOptional<T>(token: ServiceToken<T>): T | null {
    if (token === ReactDialogService) {
      return (this.reactDialogBridge ??= this.injector.get(ReactDialogBridge)) as T;
    }
    return this.injector.get<T | null>(this.resolve(token), null);
  }

  /** React-side tokens for Angular CL services map to the Angular tokens. */
  private resolve<T>(token: ServiceToken<T>): ProviderToken<T> {
    return (REACT_SERVICE_ALIASES.get(token) as ProviderToken<T> | undefined) ?? token;
  }
}
