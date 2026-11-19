/**
 * Resolves a service on demand, for providers that must break a dependency cycle by looking a
 * service up after construction. It replaces Angular's `Injector` in provider factories so the
 * shared provider list stays framework-neutral: Angular binds it to the module `Injector`, and the
 * React web container binds it to itself.
 */
export abstract class LazyServiceResolver {
  abstract get<T>(token: abstract new (...args: any[]) => T): T;
}
