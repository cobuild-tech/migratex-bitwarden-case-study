import { ServiceContainer } from "./service-container";

abstract class A {}
class DefaultA extends A {}
abstract class B {
  constructor(readonly a?: A) {}
}
class DefaultB extends B {}
abstract class C {}
const MULTI = { _desc: "MULTI" };

describe("ServiceContainer", () => {
  it("builds singletons with deps", () => {
    const c = new ServiceContainer([
      { provide: A, useClass: DefaultA, deps: [] },
      { provide: B, useClass: DefaultB, deps: [A] },
    ]);
    expect(c.get(B)).toBe(c.get(B));
    expect(c.get(B).a).toBe(c.get(A));
  });

  it("lets later providers replace earlier ones", () => {
    class Override extends A {}
    const c = new ServiceContainer([
      { provide: A, useClass: DefaultA, deps: [] },
      { provide: A, useClass: Override, deps: [] },
    ]);
    expect(c.get(A)).toBeInstanceOf(Override);
  });

  it("shares the instance through useExisting", () => {
    const c = new ServiceContainer([
      { provide: A, useClass: DefaultA, deps: [] },
      { provide: B, useExisting: A },
    ]);
    expect(c.get(B) as unknown).toBe(c.get(A));
  });

  it("collects multi providers in order", () => {
    const c = new ServiceContainer([
      { provide: MULTI, useValue: 1, multi: true },
      { provide: MULTI, useFactory: () => 2, deps: [], multi: true },
    ]);
    expect(c.get(MULTI as never)).toEqual([1, 2]);
  });

  it("reports circular dependencies", () => {
    const c = new ServiceContainer([
      { provide: A, useFactory: () => 1, deps: [B] },
      { provide: B, useFactory: () => 1, deps: [A] },
    ]);
    expect(() => c.get(A)).toThrow(/Circular dependency.*A -> B -> A/);
  });

  it("falls back to the host for unknown and decorator-injected tokens", () => {
    const hostA = new DefaultA();
    const host = { get: jest.fn(() => hostA), getOptional: jest.fn(() => hostA) };
    const c = new ServiceContainer(
      [{ provide: B, useClass: DefaultB, useAngularDecorators: true }, DefaultA],
      host as never,
    );
    expect(c.get(C)).toBe(hostA);
    expect(c.get(B)).toBe(hostA);
    expect(c.get(A)).toBe(hostA);
  });

  it("throws or returns null when nothing provides a token", () => {
    const c = new ServiceContainer([]);
    expect(() => c.get(A)).toThrow(/No provider for A/);
    expect(c.getOptional(A)).toBeNull();
  });
});

describe("ServiceContainer host seams", () => {
  it("lists decorator-injected providers for the host and defers until the host is set", () => {
    const { DeferredServiceLocator } = jest.requireActual("./service-container");
    const c = new ServiceContainer([
      { provide: A, useClass: DefaultA, deps: [] },
      { provide: B, useClass: DefaultB, useAngularDecorators: true },
    ]);
    expect(c.hostResolvedProviders().map((d) => d.provide)).toEqual([B]);
    const deferred = new DeferredServiceLocator();
    expect(deferred.getOptional(A)).toBeNull();
    expect(() => deferred.get(A)).toThrow(/not ready/);
  });
});
