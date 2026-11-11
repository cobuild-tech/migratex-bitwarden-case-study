/** An abstract-class service token, as used by `safeProvider` in libs/angular. */
export type ServiceToken<T> = abstract new (...args: any[]) => T;

/**
 * Resolves Bitwarden client services for React. During the Angular → React migration it is
 * backed by the live Angular injector, so both frameworks share one service graph; after the
 * shell flip (unit u31) it is backed by a plain container.
 */
export interface ServiceLocator {
  get<T>(token: ServiceToken<T>): T;
  /** Like `get`, but returns `null` when nothing provides the token (Angular's `{ optional: true }`). */
  getOptional<T>(token: ServiceToken<T>): T | null;
}
