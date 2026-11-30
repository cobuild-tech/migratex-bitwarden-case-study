import { Injector, signal, WritableSignal } from "@angular/core";
import { act, screen } from "@testing-library/react";

import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { useSignalValue } from "./use-signal.react";

let testInjector: TestInjector;

let renders = 0;

function Probe({ source }: { source: WritableSignal<{ label: string }> }) {
  renders++;
  const value = useSignalValue(source);
  return <span data-testid="value">{value.label}</span>;
}

function setup(initial = { label: "a" }) {
  testInjector = new TestInjector();
  const source = signal(initial);
  renders = 0;
  const result = renderWithServices(<Probe source={source} />, [[Injector, testInjector.injector]]);
  const flush = () => act(() => testInjector.flushEffects());
  return { ...result, source, flush };
}

describe("useSignalValue", () => {
  it("renders the signal's current value", () => {
    setup();
    expect(screen.getByTestId("value").textContent).toBe("a");
  });

  it("re-renders when the signal changes", () => {
    const { source, flush } = setup();
    act(() => source.set({ label: "b" }));
    flush();
    expect(screen.getByTestId("value").textContent).toBe("b");
  });

  it("does not re-render while the signal keeps the same value across change detection", () => {
    const { flush } = setup();
    flush();
    const before = renders;
    for (let i = 0; i < 5; i++) {
      flush();
    }
    expect(renders).toBe(before);
  });

  it("stops notifying after unmount", () => {
    const { source, flush, unmount } = setup();
    unmount();
    const before = renders;
    act(() => source.set({ label: "c" }));
    flush();
    expect(renders).toBe(before);
  });
});
