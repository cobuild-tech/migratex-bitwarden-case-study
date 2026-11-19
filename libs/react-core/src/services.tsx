import { createContext, ReactNode, useContext, useEffect, useMemo } from "react";

import { ContainerProviderInput, ServiceContainer } from "./service-container";
import { ServiceLocator, ServiceToken } from "./service-locator";

const ServicesContext = createContext<ServiceLocator | null>(null);

export function ServicesProvider({
  locator,
  children,
}: {
  locator: ServiceLocator;
  children?: ReactNode;
}) {
  return <ServicesContext.Provider value={locator}>{children}</ServicesContext.Provider>;
}

/**
 * Resolves a client service by its abstract-class token, e.g. `useService(AccountService)`.
 * The React counterpart of Angular's `inject(AccountService)`.
 */
export function useService<T>(token: ServiceToken<T>): T {
  const locator = useContext(ServicesContext);
  if (locator == null) {
    throw new Error("useService must be used inside a ServicesProvider.");
  }
  return locator.get(token);
}

/**
 * Resolves a client service that may not be provided, returning `null` when it isn't. The React
 * counterpart of `inject(Token, { optional: true })` and `@Optional()`.
 */
export function useOptionalService<T>(token: ServiceToken<T>): T | null {
  const locator = useContext(ServicesContext);
  if (locator == null) {
    throw new Error("useOptionalService must be used inside a ServicesProvider.");
  }
  return locator.getOptional(token);
}

/**
 * The service locator itself, for code that resolves services outside render (event handlers,
 * step side effects). Prefer `useService` in components.
 */
export function useServiceLocator(): ServiceLocator {
  const locator = useContext(ServicesContext);
  if (locator == null) {
    throw new Error("useServiceLocator must be used inside a ServicesProvider.");
  }
  return locator;
}

const pendingDisposals = new WeakMap<ServiceContainer, ReturnType<typeof setTimeout>>();

/**
 * Services that live exactly as long as one routed page: the React counterpart of an Angular
 * route's `providers` (`reactProviders`) and a component's own `providers`. The scope is a child
 * container over the app container, so tokens it does not declare resolve from the parent, and its
 * own instances are created per mount and never shared with another page.
 */
export function RouteScope({
  providers,
  children,
}: {
  providers: readonly ContainerProviderInput[];
  children?: ReactNode;
}) {
  const parent = useServiceLocator();
  const scoped = useMemo(() => new ServiceContainer(providers, parent), [parent, providers]);

  // Dispose on unmount, a tick late: StrictMode's simulated unmount/remount must not end a scope
  // that is still in use, so a remount cancels the pending dispose.
  useEffect(() => {
    return () => {
      const timer = setTimeout(() => scoped.dispose(), 0);
      pendingDisposals.set(scoped, timer);
    };
  }, [scoped]);
  useEffect(() => {
    const pending = pendingDisposals.get(scoped);
    if (pending != null) {
      clearTimeout(pending);
      pendingDisposals.delete(scoped);
    }
  }, [scoped]);
  return <ServicesProvider locator={scoped}>{children}</ServicesProvider>;
}
