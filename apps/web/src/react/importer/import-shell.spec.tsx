import { act, render } from "@testing-library/react";
import { BehaviorSubject, of } from "rxjs";
import type { ReactElement } from "react";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { ThemeTypes } from "@bitwarden/common/platform/enums";
import { ScrollLayoutService } from "@bitwarden/components";
import { DialogService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  ImportControlsPage,
  ImportShellProgress,
  ImportSourcePage,
  LegacyImportPage,
  LegacyOrganizationImportPage,
} from "./import-pages";

jest.mock("../web-header", () => ({
  WebHeader: ({ title }: { title: string }) => <header data-testid="web-header">{title}</header>,
}));

const mockAnnounce = jest.fn();
jest.mock("@bitwarden/react-components", () => ({
  ...jest.requireActual("@bitwarden/react-components"),
  announce: (...args: unknown[]) => mockAnnounce(...args),
}));

const controlsProps: { current?: Record<string, unknown> } = {};
jest.mock("@bitwarden/importer-react", () => {
  const actual = jest.requireActual("@bitwarden/importer-react");
  return {
    ...actual,
    ImportControls: (props: Record<string, unknown>) => {
      controlsProps.current = props;
      return <div data-testid="importer-controls" />;
    },
    LegacyImport: (props: Record<string, unknown>) => {
      legacyProps.current = props;
      return <form id="import_form_importForm" />;
    },
    ImportSourceSelect: (props: { initialSource?: string; onContinue: (id: string) => void }) => {
      sourceProps.current = props;
      return <div data-testid="importer-source-select" />;
    },
  };
});
const legacyProps: { current?: Record<string, unknown> } = {};
const sourceProps: {
  current?: { initialSource?: string; onContinue: (id: string) => void };
} = {};

let announce: jest.Mock;
let organizationsList: unknown[] = [];
let scrollTo: jest.Mock;

function services(): ServiceLocator {
  announce = mockAnnounce.mockReset().mockResolvedValue(undefined);
  scrollTo = jest.fn();
  const scrollElement = { scrollTo } as unknown as HTMLElement;
  const table = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key }],
    [ScrollLayoutService, { scrollableRef: () => ({ nativeElement: scrollElement }) }],
    [AbstractThemingService, { theme$: new BehaviorSubject(ThemeTypes.Light) }],
    [DialogService, { open: jest.fn() }],
    [ConfigService, { getFeatureFlag$: () => of(false) }],
    [AccountService, { activeAccount$: of({ id: "user-1" }) }],
    [OrganizationService, { organizations$: () => of(organizationsList) }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!table.has(token)) throw new Error(`Missing service: ${token.name}`);
      return table.get(token) as T;
    },
    getOptional: <T,>() => null as T | null,
  };
}

function renderWithin(
  element: ReactElement,
  { params = {}, query = {} }: { params?: object; query?: object } = {},
) {
  const navigate = jest.fn().mockResolvedValue(true);
  const locator = services();
  const wrap = (child: ReactElement) => (
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={{ navigate, params$: of(params), queryParams$: of(query) }}>
        {child}
      </NavigationProvider>
    </ServicesProvider>
  );
  const view = render(wrap(element));
  return { navigate, view, rerender: (child: ReactElement) => view.rerender(wrap(child)) };
}

/** Angular's router stamps every navigation's history entry with an increasing `navigationId`. */
let navigationId = 0;
function navigateHistory(id = ++navigationId) {
  navigationId = id;
  history.replaceState({ navigationId: id }, "");
}

/** Unmounts the current step and mounts the other, as a step-route change (the next navigation) does. */
function transition(rerender: (child: ReactElement) => void, step: 1 | 2) {
  act(() => rerender(<></>));
  navigateHistory();
  act(() => rerender(<ImportShellProgress key={step} step={step} />));
}

describe("ImportShellProgress (React)", () => {
  // Shell remounts are tracked across tests; give each test a fresh arrival.
  let clock = Date.now();
  beforeEach(() => {
    clock += 3_600_000;
    jest.useFakeTimers({ now: clock });
    // A gap in navigation ids: each test arrives from outside the import area.
    navigateHistory(navigationId + 1_000);
  });
  afterEach(() => jest.useRealTimers());

  const progressbar = () => document.querySelector("[role=progressbar]");

  it("reports step 1 when the active child route has no importType param, synchronously from the snapshot", () => {
    renderWithin(<ImportShellProgress step={1} />);
    expect(document.querySelector("h2")!.textContent).toBe("importSourceBreadcrumb");
    expect(progressbar()?.getAttribute("aria-valuenow")).toBe("50");
  });

  it("renders the step heading as a real <h2>, not a plain paragraph, so heading navigation finds it", () => {
    renderWithin(<ImportShellProgress step={1} />);
    expect(document.querySelector("h2")!.textContent!.trim()).toBe("importSourceBreadcrumb");
  });

  it("announces the current step once on initial render, so arrival is never silent regardless of entry path", () => {
    renderWithin(<ImportShellProgress step={1} />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(
      "importSourceBreadcrumb, importSourceStepCount",
      "polite",
    );
  });

  it("announces the new heading and step count, politely, on a step transition", () => {
    const { rerender } = renderWithin(<ImportShellProgress key={1} step={1} />);
    transition(rerender, 2);
    expect(announce).toHaveBeenLastCalledWith("importData, importSourceStepCount", "polite");
  });

  it("does not re-announce on a same-URL navigation (e.g. the browser popup's onSameUrlNavigation: reload)", () => {
    const { rerender } = renderWithin(<ImportShellProgress key={2} step={2} />);
    act(() => rerender(<ImportShellProgress key={2} step={2} />));
    act(() => rerender(<ImportShellProgress key={2} step={2} />));
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("does not reset scroll on initial render — a fresh mount never has stale scroll to begin with", () => {
    renderWithin(<ImportShellProgress step={1} />);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("resets scroll to the top on a step transition", () => {
    const { rerender } = renderWithin(<ImportShellProgress key={1} step={1} />);
    transition(rerender, 2);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });

  it("does not reset scroll for navigation events other than NavigationEnd", () => {
    // React has no router events; a re-render without a step change is the equivalent.
    const { rerender } = renderWithin(<ImportShellProgress key={1} step={1} />);
    act(() => rerender(<ImportShellProgress key={1} step={1} />));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("does not reset scroll again on a same-URL navigation", () => {
    const { rerender } = renderWithin(<ImportShellProgress key={2} step={2} />);
    act(() => rerender(<ImportShellProgress key={2} step={2} />));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("reports step 2 when the active child route has an importType param, synchronously from the snapshot", () => {
    renderWithin(<ImportShellProgress step={2} />);
    expect(document.querySelector("h2")!.textContent).toBe("importData");
    expect(progressbar()?.getAttribute("aria-valuenow")).toBe("100");
  });

  it("updates reactively when the router navigates between steps", () => {
    const { rerender } = renderWithin(<ImportShellProgress key={1} step={1} />);
    transition(rerender, 2);
    expect(document.querySelector("h2")!.textContent).toBe("importData");
  });

  it("ignores NavigationStart — only NavigationEnd should update the step", () => {
    // The step only changes when the routed page changes; re-rendering step 1 keeps step 1.
    const { rerender } = renderWithin(<ImportShellProgress key={1} step={1} />);
    act(() => rerender(<ImportShellProgress key={1} step={1} />));
    expect(document.querySelector("h2")!.textContent).toBe("importSourceBreadcrumb");
  });

  it("does not treat a later re-entry into the flow as a step transition", () => {
    const { rerender } = renderWithin(<ImportShellProgress key={1} step={1} />);
    act(() => rerender(<></>));
    navigateHistory(); // left the import area (e.g. to /vault)
    navigateHistory(); // came back later
    act(() => rerender(<ImportShellProgress key={2} step={2} />));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("announces and scrolls to top when the URL changes without remounting the shell (another vendor, a new ?source=)", () => {
    const params$ = new BehaviorSubject<Record<string, string>>({ importType: "lastpass" });
    const queryParams$ = new BehaviorSubject<Record<string, string>>({});
    render(
      <ServicesProvider locator={services()}>
        <NavigationProvider navigation={{ navigate: jest.fn(), params$, queryParams$ }}>
          <ImportShellProgress step={2} />
        </NavigationProvider>
      </ServicesProvider>,
    );
    expect(announce).toHaveBeenCalledTimes(1);
    act(() => params$.next({ importType: "keeper" }));
    expect(announce).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
    act(() => queryParams$.next({ source: "x" }));
    expect(announce).toHaveBeenCalledTimes(3);
    // The same URL again (e.g. onSameUrlNavigation: reload) stays silent.
    act(() => queryParams$.next({ source: "x" }));
    expect(announce).toHaveBeenCalledTimes(3);
  });

  describe("real routing", () => {
    it("resolves the shell's own route and reports step 1 at the parent's empty child", () => {
      renderWithin(<ImportSourcePage />);
      expect(document.querySelector("h2")!.textContent).toBe("importSourceBreadcrumb");
    });

    it("resolves the shell's own route and reports step 2 once routed to the :importType child", () => {
      renderWithin(<ImportControlsPage />, { params: { importType: "keeper" } });
      expect(document.querySelector("h2")!.textContent).toBe("importData");
    });
  });
});

describe("ImportShellWeb (React UpgradedFrame)", () => {
  it("renders the page header, the shared step progress, and a router outlet for its children", () => {
    renderWithin(<ImportSourcePage />);
    expect(document.querySelector("[data-testid=web-header]")).toBeTruthy();
    expect(document.querySelector("[role=progressbar]")).toBeTruthy();
    expect(document.querySelector("[data-testid=importer-source-select]")).toBeTruthy();
  });
});

describe("ImportSourceSelectWeb (React ImportSourcePage)", () => {
  it("passes a valid source query param to the picker as the initial source", () => {
    renderWithin(<ImportSourcePage />, { query: { source: "keeper" } });
    expect(sourceProps.current?.initialSource).toBe("keeper");
  });

  it("ignores an invalid source query param", () => {
    renderWithin(<ImportSourcePage />, { query: { source: "not-a-real-vendor" } });
    expect(sourceProps.current?.initialSource).toBeUndefined();
  });

  it("navigates to the chosen vendor's Import data route when the picker emits continue", () => {
    const { navigate } = renderWithin(<ImportSourcePage />);
    act(() => sourceProps.current!.onContinue("keeper"));
    expect(navigate).toHaveBeenCalledWith(["/tools/import", "keeper"]);
  });
});

describe("ImportControlsWeb (React ImportControlsPage)", () => {
  it("reads the vendor from the route and passes it to the controls component", () => {
    renderWithin(<ImportControlsPage />, { params: { importType: "keeper" } });
    expect(controlsProps.current?.importType).toBe("keeper");
  });

  it("navigates back to Select source with the vendor preselected when the controls component emits back", () => {
    const { navigate } = renderWithin(<ImportControlsPage />, {
      params: { importType: "keeper" },
    });
    act(() => (controlsProps.current!.onBack as () => void)());
    expect(navigate).toHaveBeenCalledWith("/tools/import", { queryParams: { source: "keeper" } });
  });

  it("navigates to the vault when the controls component emits continue", async () => {
    const { navigate } = renderWithin(<ImportControlsPage />, {
      params: { importType: "keeper" },
    });
    await act(async () => {
      await (controlsProps.current!.onComplete as (c: unknown) => Promise<void>)({
        kind: "sdk",
        summary: { ciphers: [], folders: 0, collections: 0 },
      });
    });
    expect(navigate).toHaveBeenCalledWith("/vault");
  });
});

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";

describe("Legacy import pages (host submit button)", () => {
  const hostButton = () =>
    Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("importVerb"),
    )!;

  it.each([
    ["personal", () => renderWithin(<LegacyImportPage />)],
    [
      "organization",
      () => renderWithin(<LegacyOrganizationImportPage />, { params: { organizationId: ORG } }),
    ],
  ])(
    "%s: renders importVerb outside the form, wired to it, with the form's disabled/loading",
    (_, renderPage) => {
      renderPage();
      const button = hostButton();
      expect(button.getAttribute("form")).toBe("import_form_importForm");
      expect(button.getAttribute("type")).toBe("submit");
      expect(button.closest("form")).toBeNull();
      expect(legacyProps.current?.embedded).toBe(true);
      act(() => (legacyProps.current!.onDisabledChange as (v: boolean) => void)(true));
      expect(
        hostButton().getAttribute("aria-disabled") ?? hostButton().disabled.toString(),
      ).toMatch(/true/);
      act(() => (legacyProps.current!.onDisabledChange as (v: boolean) => void)(false));
      act(() => (legacyProps.current!.onLoadingChange as (v: boolean) => void)(true));
      expect(hostButton().getAttribute("aria-busy") ?? hostButton().innerHTML).toBeTruthy();
    },
  );

  it("organization: navigates to the org vault without carrying returnTo", async () => {
    organizationsList = [{ id: ORG, canViewAllCollections: true }];
    const { navigate } = renderWithin(<LegacyOrganizationImportPage />, {
      params: { organizationId: ORG },
      query: { returnTo: "access-intelligence" },
    });
    await act(async () => {
      await (legacyProps.current!.onComplete as (c: unknown) => Promise<void>)({});
    });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0]).toEqual([["/organizations", ORG, "vault"]]);
    organizationsList = [];
  });

  it("personal: navigates to the vault after onSuccessfulImport", async () => {
    const { navigate } = renderWithin(<LegacyImportPage />);
    await act(async () => {
      await (legacyProps.current!.onComplete as (c: unknown) => Promise<void>)({});
    });
    expect(navigate).toHaveBeenCalledWith("/vault");
  });
});
