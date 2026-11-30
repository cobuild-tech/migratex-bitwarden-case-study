import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { AnonLayoutWrapper } from "./anon-layout-wrapper";
import { FrontendLayout } from "./frontend-layout";
import { ReportsLayout } from "./reports-layout";

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  Outlet: () => <div data-testid="outlet" />,
}));
jest.mock("../shell-flip/leftover-pages", () => ({
  EnvironmentSelectorPage: () => <div data-testid="environment-selector" />,
}));
const anonProps: { current?: Record<string, unknown> } = {};
jest.mock("@bitwarden/react-components", () => ({
  ...jest.requireActual("@bitwarden/react-components"),
  AnonLayout: (props: Record<string, unknown> & { children: React.ReactNode }) => {
    anonProps.current = props;
    return (
      <div data-testid="anon-layout">
        {props.environmentSelector as React.ReactNode}
        {props.children}
      </div>
    );
  },
}));

function renderLayout(
  element: React.ReactElement,
  options: {
    routeData$?: BehaviorSubject<Record<string, unknown>>;
    dataService?: Record<string, unknown>;
  } = {},
) {
  const services = new Map<unknown, unknown>([
    [PlatformUtilsService, { getApplicationVersion: () => Promise.resolve("2026.11.0") }],
    [AnonLayoutWrapperDataService, options.dataService ?? {}],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) =>
      (token.name === "I18nService"
        ? {
            t: (key: string, ...p: unknown[]) =>
              [key, ...p.filter((v) => v !== undefined)].join(":"),
          }
        : services.get(token)) as T,
    getOptional: <T,>() => null as T | null,
  };
  return render(
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{
          navigate: jest.fn(),
          params$: of({}),
          queryParams$: of({}),
          routeData$: options.routeData$ ?? of({}),
        }}
      >
        {element}
      </NavigationProvider>
    </ServicesProvider>,
  );
}

describe("FrontendLayout", () => {
  afterEach(() => document.body.classList.remove("layout_frontend"));

  it("adds layout_frontend to the body while mounted and removes it on unmount", () => {
    const view = renderLayout(<FrontendLayout />);
    expect(document.body.classList.contains("layout_frontend")).toBe(true);
    view.unmount();
    expect(document.body.classList.contains("layout_frontend")).toBe(false);
  });

  it("renders the page outlet over a footer with the selector, year and version", async () => {
    const view = renderLayout(<FrontendLayout />);
    expect(view.getByTestId("outlet")).toBeDefined();
    expect(view.getByTestId("environment-selector")).toBeDefined();
    expect(view.container.querySelector("footer")?.textContent).toContain(
      `© ${new Date().getFullYear()} Bitwarden Inc.`,
    );
    await waitFor(() =>
      expect(view.container.querySelector("footer")?.textContent).toContain("2026.11.0"),
    );
  });

  it("renders its own children instead of the Angular outlet when given them", () => {
    const view = renderLayout(
      <FrontendLayout>
        <div data-testid="react-outlet" />
      </FrontendLayout>,
    );
    expect(view.queryByTestId("outlet")).toBeNull();
    expect(view.getByTestId("react-outlet")).toBeDefined();
  });
});

describe("ReportsLayout", () => {
  it("is a bare outlet", () => {
    const view = renderLayout(<ReportsLayout />);
    expect(view.getByTestId("outlet")).toBeDefined();
    expect(view.container.children).toHaveLength(1);
  });
});

describe("AnonLayoutWrapper", () => {
  let service$: Subject<Record<string, unknown>>;
  let dataService: { anonLayoutWrapperData$: jest.Mock; cacheRouteData: jest.Mock };

  beforeEach(() => {
    document.body.classList.add("layout_frontend");
    service$ = new Subject();
    dataService = {
      anonLayoutWrapperData$: jest.fn().mockReturnValue(service$),
      cacheRouteData: jest.fn(),
    };
    anonProps.current = undefined;
  });

  it("leaves the layout_frontend body class to the frontend layout above it", () => {
    renderLayout(<AnonLayoutWrapper />, { dataService });
    expect(document.body.classList.contains("layout_frontend")).toBe(true);
  });

  it("passes the route data to the anonymous layout and caches it", () => {
    const routeData = { pageTitle: "Welcome", maxWidth: "2xl", hideCardWrapper: true };
    renderLayout(<AnonLayoutWrapper />, {
      dataService,
      routeData$: new BehaviorSubject(routeData),
    });
    expect(anonProps.current).toMatchObject({
      title: "Welcome",
      maxWidth: "2xl",
      hideCardWrapper: true,
      hidePageIcon: false,
    });
    expect(dataService.cacheRouteData).toHaveBeenCalledWith(routeData);
  });

  it("translates Translation titles with their placeholders", () => {
    renderLayout(<AnonLayoutWrapper />, {
      dataService,
      routeData$: new BehaviorSubject({
        pageSubtitle: { key: "emailIs", placeholders: ["a@b.c"] },
      }),
    });
    expect(anonProps.current?.subtitle).toBe("emailIs:a@b.c");
  });

  it("applies service data over the route data and drops it on the next navigation", () => {
    const routeData$ = new BehaviorSubject<Record<string, unknown>>({ pageTitle: "Route A" });
    renderLayout(<AnonLayoutWrapper />, { dataService, routeData$ });
    act(() => service$.next({ pageTitle: "From service" }));
    expect(anonProps.current?.title).toBe("From service");
    act(() => routeData$.next({ pageTitle: "Route B" }));
    expect(anonProps.current?.title).toBe("Route B");
  });

  it("receives a push the page makes from its mount effect", () => {
    function PushingPage() {
      useEffect(() => service$.next({ pageTitle: "Unable to join" }), []);
      return null;
    }
    renderLayout(
      <AnonLayoutWrapper>
        <PushingPage />
      </AnonLayoutWrapper>,
      { dataService, routeData$: new BehaviorSubject<Record<string, unknown>>({}) },
    );
    expect(anonProps.current?.title).toBe("Unable to join");
  });

  it("puts the secondary outlet in the footer when the route asks for it", () => {
    renderLayout(<AnonLayoutWrapper secondary={<i data-testid="secondary" />} />, {
      dataService,
      routeData$: new BehaviorSubject({ secondaryContentLocation: "footer" }),
    });
    expect(anonProps.current?.secondary).toBeUndefined();
    expect(anonProps.current?.footerSecondary).toBeDefined();
  });

  it("keeps the secondary outlet in the main content by default", () => {
    renderLayout(<AnonLayoutWrapper secondary={<i data-testid="secondary" />} />, { dataService });
    expect(anonProps.current?.secondary).toBeDefined();
    expect(anonProps.current?.footerSecondary).toBeUndefined();
  });

  it("fills the environment-selector slot from the route table's outlet when provided", () => {
    const view = renderLayout(
      <AnonLayoutWrapper environmentSelector={<div data-testid="slot-selector" />} />,
      { dataService },
    );
    expect(view.getByTestId("slot-selector")).toBeDefined();
    expect(view.queryByTestId("environment-selector")).toBeNull();
  });

  it("falls back to the shared environment selector without a slot", () => {
    const view = renderLayout(<AnonLayoutWrapper />, { dataService });
    expect(view.getByTestId("environment-selector")).toBeDefined();
  });
});
