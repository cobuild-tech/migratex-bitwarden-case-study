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

  it("rejects class providers that rely on decorator metadata", () => {
    expect(() => new ServiceContainer([DefaultA])).toThrow(/must declare explicit deps/);
    expect(() => new ServiceContainer([{ provide: B, useClass: DefaultB }])).toThrow(
      /must declare explicit deps/,
    );
  });

  it("throws or returns null when nothing provides a token", () => {
    const c = new ServiceContainer([]);
    expect(() => c.get(A)).toThrow(/No provider for A/);
    expect(c.getOptional(A)).toBeNull();
  });
});
