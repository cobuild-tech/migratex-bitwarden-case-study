import { render, screen } from "@testing-library/react";

import {
  ContainerProviderInput,
  RouteScope,
  ServiceContainer,
  ServicesProvider,
  useService,
} from "@bitwarden/react-core";

abstract class ParentService {
  abstract name(): string;
}

class ScopedCounter {
  static created = 0;
  readonly id = ++ScopedCounter.created;
}

function Probe({ testId }: { testId: string }) {
  const scoped = useService(ScopedCounter);
  const parent = useService(ParentService);
  return (
    <p data-testid={testId}>
      {scoped.id}:{parent.name()}
    </p>
  );
}

describe("RouteScope", () => {
  const providers: ContainerProviderInput[] = [
    { provide: ScopedCounter, useFactory: () => new ScopedCounter(), deps: [] },
  ];

  function renderTwoMounts() {
    const root = new ServiceContainer([
      { provide: ParentService, useValue: { name: () => "root" } },
    ]);
    const first = render(
      <ServicesProvider locator={root}>
        <RouteScope providers={providers}>
          <Probe testId="first" />
        </RouteScope>
      </ServicesProvider>,
    );
    const second = render(
      <ServicesProvider locator={root}>
        <RouteScope providers={providers}>
          <Probe testId="second" />
        </RouteScope>
      </ServicesProvider>,
    );
    return { first, second };
  }

  beforeEach(() => {
    ScopedCounter.created = 0;
  });

  it("gives each mount its own instance of a scoped service", () => {
    renderTwoMounts();

    expect(screen.getByTestId("first").textContent).toMatch(/^1:/);
    expect(screen.getByTestId("second").textContent).toMatch(/^2:/);
    expect(ScopedCounter.created).toBe(2);
  });

  it("still resolves tokens the scope does not declare from the parent", () => {
    renderTwoMounts();

    expect(screen.getByTestId("first").textContent).toContain("root");
    expect(screen.getByTestId("second").textContent).toContain("root");
  });
});
