import { ChangeDetectionStrategy, Component, ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { act, createElement, useEffect } from "react";

import { useNavigate, useParams, useService } from "@bitwarden/react-core";

import {
  REACT_COMPONENT_PROVIDERS,
  REACT_PAGE,
  ReactRouteHostComponent,
} from "./react-route-host.component";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

abstract class GreetingService {
  abstract greet(): string;
}

let mounted = false;

function ItemPage() {
  const { id } = useParams();
  const greeting = useService(GreetingService).greet();
  const navigate = useNavigate();
  useEffect(() => {
    mounted = true;
    return () => {
      mounted = false;
    };
  }, []);
  return createElement(
    "button",
    { "data-testid": "page", onClick: () => navigate(["..", "2"], { relative: true }) },
    `${greeting} ${id}`,
  );
}

/** A component-level service that reads the page's own route, like `RoutedVaultFilterService`. */
class RouteIdService {
  constructor(private readonly route: ActivatedRoute) {}
  id(): string | null {
    return this.route.snapshot.paramMap.get("id");
  }
}

function ScopedPage() {
  return createElement(
    "span",
    { "data-testid": "page" },
    `scoped ${useService(RouteIdService).id()}`,
  );
}

function BrokenPage(): null {
  throw new Error("render failed");
}

@Component({ template: "other", changeDetection: ChangeDetectionStrategy.OnPush })
class OtherComponent {}

describe("ReactRouteHostComponent", () => {
  let harness: RouterTestingHarness;
  const handleError = jest.fn();

  /** Navigates, then lets React finish rendering. */
  async function navigate(url: string) {
    await act(async () => {
      await harness.navigateByUrl(url);
    });
  }

  function page() {
    return harness.routeNativeElement?.querySelector("[data-testid=page]");
  }

  beforeEach(async () => {
    mounted = false;
    handleError.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError } },
        provideRouter([
          {
            path: "items/:id",
            component: ReactRouteHostComponent,
            data: { [REACT_PAGE]: ItemPage },
            // Route-level provider: the page must resolve services from the route's injector.
            providers: [{ provide: GreetingService, useValue: { greet: () => "hello" } }],
          },
          {
            path: "scoped/:id",
            component: ReactRouteHostComponent,
            data: {
              [REACT_PAGE]: ScopedPage,
              [REACT_COMPONENT_PROVIDERS]: [
                { provide: RouteIdService, useClass: RouteIdService, deps: [ActivatedRoute] },
              ],
            },
          },
          {
            path: "broken",
            component: ReactRouteHostComponent,
            data: { [REACT_PAGE]: BrokenPage },
          },
          { path: "other", component: OtherComponent },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it("renders the React page with services from the route injector", async () => {
    await navigate("/items/1");

    expect(page()?.textContent).toBe("hello 1");
    expect(mounted).toBe(true);
  });

  it("navigates through the Angular router and keeps the page mounted on param changes", async () => {
    await navigate("/items/1");

    await act(async () => {
      (page() as HTMLButtonElement).click();
      await harness.fixture.whenStable();
    });

    expect(page()?.textContent).toBe("hello 2");
    expect(mounted).toBe(true);
  });

  it("creates component-level providers in the host's node injector, with the page's route", async () => {
    await navigate("/scoped/7");

    expect(page()?.textContent).toBe("scoped 7");
  });

  it("unmounts the React page when the route is left", async () => {
    await navigate("/items/1");

    await navigate("/other");

    expect(mounted).toBe(false);
    expect(harness.routeNativeElement?.textContent).toBe("other");
  });

  it("reports React render errors to the Angular ErrorHandler", async () => {
    // act() rethrows render errors instead of calling onUncaughtError, so render like the app does.
    const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      await harness.navigateByUrl("/broken");
      await new Promise((resolve) => setTimeout(resolve, 50));
    } finally {
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
    }

    expect(handleError).toHaveBeenCalledWith(expect.objectContaining({ message: "render failed" }));
  });
});
