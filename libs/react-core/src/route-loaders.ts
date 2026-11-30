import { useEffect, useRef } from "react";
import { LoaderFunctionArgs, redirect, useBlocker } from "react-router-dom";

import type { RouteData } from "./route-table";
import type { ServiceLocator } from "./service-locator";

export type WebGuardContext = LoaderFunctionArgs & {
  routeId: string;
  data: RouteData;
};

/** A path is the framework-neutral equivalent of Angular's UrlTree. */
export type WebGuardResult = boolean | void | string | URL | Response;
export type WebGuard = (context: WebGuardContext) => WebGuardResult | Promise<WebGuardResult>;
export type WebResolver = (context: WebGuardContext) => unknown | Promise<unknown>;

export type WebRouteRuntime = {
  guards: Readonly<Record<string, WebGuard>>;
  resolvers?: Readonly<Record<string, WebResolver>>;
  /** Angular `canMatch`: decides which same-path variant of a match group is served. */
  matchers?: Readonly<Record<string, (context: WebGuardContext) => boolean | Promise<boolean>>>;
  /**
   * Angular `canDeactivate`: id to a factory that builds the check from the app services. A route
   * lists the ids it uses; its page is wrapped so the checks hold navigation while it is mounted.
   */
  deactivators?: Readonly<Record<string, (locator: ServiceLocator) => CanDeactivate>>;
};

/**
 * Signals the one Angular guard outcome React Router cannot represent directly: canceling a
 * navigation without redirecting. An app error boundary keeps the previous shell mounted while
 * swallowing this error. Most Bitwarden guards return a redirect instead.
 */
export class GuardRejectedError extends Error {
  readonly guardName: string;

  constructor(guardName: string) {
    super(`Route guard rejected navigation: ${guardName}`);
    this.name = "GuardRejectedError";
    this.guardName = guardName;
  }
}

function asRedirect(result: string | URL): Response {
  return redirect(result.toString());
}

/** Runs guards in their declared order, then resolvers in declaration order. */
export function createGuardedRouteLoader(
  routeId: string,
  data: RouteData,
  guardNames: readonly string[],
  resolverNames: Readonly<Record<string, string>>,
  runtime: WebRouteRuntime,
  finalLoader?: (args: LoaderFunctionArgs) => unknown | Promise<unknown>,
) {
  const run = async (args: LoaderFunctionArgs) => {
    const context: WebGuardContext = { ...args, routeId, data };

    for (const guardName of guardNames) {
      const guard = runtime.guards[guardName];
      if (guard == null) {
        throw new Error(`No React Router guard registered for "${guardName}"`);
      }

      const result = await guard(context);
      if (result === false) {
        throw new GuardRejectedError(guardName);
      }
      if (typeof result === "string" || result instanceof URL) {
        return asRedirect(result);
      }
      if (typeof Response !== "undefined" && result instanceof Response) {
        return result;
      }
    }

    const resolved: Record<string, unknown> = {};
    for (const [key, resolverName] of Object.entries(resolverNames)) {
      const resolver = runtime.resolvers?.[resolverName];
      if (resolver == null) {
        throw new Error(`No React Router resolver registered for "${resolverName}"`);
      }
      resolved[key] = await resolver(context);
    }

    if (finalLoader != null) {
      const result = await finalLoader(args);
      return Object.keys(resolved).length === 0 ? result : { ...resolved, value: result };
    }

    return resolved;
  };

  return withHandledRejection(run);
}

/**
 * While Angular islands remain (until u32), zone.js patches the global Promise and reports a
 * rejection as unhandled before React Router's own `await` reaches it. A guard rejection is an
 * expected outcome that the route error boundary handles, so mark the loader's promise as handled.
 * React Router still receives the original promise and sees the rejection.
 */
export function withHandledRejection<A extends unknown[], R>(
  loader: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  return (...args: A) => {
    const result = loader(...args);
    result.catch((): void => undefined);
    return result;
  };
}

export type CanDeactivate = () => boolean | Promise<boolean>;

/**
 * React equivalent of canDeactivate. Async checks (including confirmation dialogs) hold the
 * transition in React Router's blocked state and then explicitly proceed or reset it.
 */
export function useCanDeactivate(check: CanDeactivate, enabled = true): void {
  const checkRef = useRef(check);
  const blocker = useBlocker(enabled);

  useEffect(() => {
    checkRef.current = check;
  }, [check]);

  useEffect(() => {
    if (blocker.state !== "blocked") {
      return;
    }

    let cancelled = false;
    void Promise.resolve(checkRef.current()).then((canLeave) => {
      if (cancelled) {
        return;
      }
      if (canLeave) {
        blocker.proceed();
      } else {
        blocker.reset();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [blocker]);
}
