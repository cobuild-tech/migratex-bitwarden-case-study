import { createContext, ReactNode, useContext } from "react";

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
