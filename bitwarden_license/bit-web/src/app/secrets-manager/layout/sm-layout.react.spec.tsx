import { act, render, waitFor } from "@testing-library/react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { ProjectService } from "../projects/project.service";
import { SecretService } from "../secrets/secret.service";
import { ServiceAccountService } from "../service-accounts/service-account.service";
import { SecretsManagerPortingApiService } from "../settings/services/sm-porting-api.service";
import { CountService } from "../shared/counts/count.service";

import { SmNavigation } from "./sm-layout.react";

jest.mock("@bitwarden/web-vault/react/layouts/layout-hooks", () => ({
  useActiveUserId: () => "user-1",
}));
jest.mock("@bitwarden/web-vault/react/layouts/web-side-nav", () => ({
  WebSideNav: ({ children }: { children: React.ReactNode }) => <nav>{children}</nav>,
}));
jest.mock("@bitwarden/web-vault/react/layouts/layout-logo", () => ({ LayoutLogo: () => null }));
jest.mock("@bitwarden/web-vault/react/layouts/layout-shell", () => ({
  LayoutShell: ({ sideNav }: { sideNav: React.ReactNode }) => <div>{sideNav}</div>,
}));
jest.mock("@bitwarden/web-vault/react/layouts/org-switcher", () => ({
  OrgSwitcher: ({ hideNewButton, basePath }: { hideNewButton: boolean; basePath: string }) => (
    <div data-testid="org-switcher" data-hide-new={String(hideNewButton)} data-base={basePath} />
  ),
}));
jest.mock("@bitwarden/web-vault/react/layouts/nav-tree", () => ({
  NavTree: ({ entries }: { entries: unknown[] }) => (
    <pre data-testid="entries">{JSON.stringify(entries)}</pre>
  ),
}));

const org = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  enabled: true,
  isAdmin: false,
  canAccessSecretsManager: true,
  ...patch,
});

describe("SmNavigation", () => {
  let orgs$: BehaviorSubject<unknown[]>;
  let params$: BehaviorSubject<Record<string, string>>;
  let project$: Subject<unknown>;
  let getOrganizationCounts: jest.Mock;

  beforeEach(() => {
    orgs$ = new BehaviorSubject<unknown[]>([
      org("org-a", { isAdmin: true }),
      org("org-off", { enabled: false }),
    ]);
    params$ = new BehaviorSubject({ organizationId: "org-a" });
    project$ = new Subject();
    getOrganizationCounts = jest
      .fn()
      .mockResolvedValue({ projects: 3, secrets: 12, serviceAccounts: 0 });
  });

  const renderNav = () => {
    const services = new Map<unknown, unknown>([
      [OrganizationService, { organizations$: () => orgs$ }],
      [CountService, { getOrganizationCounts }],
      [ProjectService, { project$ }],
      [SecretService, { secret$: new Subject() }],
      [ServiceAccountService, { serviceAccount$: new Subject() }],
      [SecretsManagerPortingApiService, { imports$: new Subject() }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
      getOptional: <T,>() => null as T | null,
    };
    return render(
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate: jest.fn(), params$, queryParams$: of({}) }}>
          <SmNavigation />
        </NavigationProvider>
      </ServicesProvider>,
    );
  };
  const entries = (): Array<{ id: string; end?: string }> =>
    JSON.parse(document.querySelector('[data-testid="entries"]')!.textContent!);
  const endOf = (id: string) => entries().find((e) => e.id === id)?.end;

  it("loads counts for an enabled organization and shows them in the nav", async () => {
    renderNav();
    await waitFor(() => expect(endOf("projects")).toBe("3"));
    expect(endOf("secrets")).toBe("12");
    expect(endOf("machine-accounts")).toBe("0");
    expect(getOrganizationCounts).toHaveBeenCalledWith("org-a");
  });

  it("hides the Secrets Manager new-organization button and routes the switcher under /sm", () => {
    renderNav();
    const switcher = document.querySelector('[data-testid="org-switcher"]')!;
    expect(switcher.getAttribute("data-hide-new")).toBe("true");
    expect(switcher.getAttribute("data-base")).toBe("/sm");
  });

  it("reloads counts when a project changes", async () => {
    renderNav();
    await waitFor(() => expect(getOrganizationCounts).toHaveBeenCalledTimes(1));
    getOrganizationCounts.mockResolvedValue({ projects: 4, secrets: 12, serviceAccounts: 0 });
    act(() => project$.next({}));
    await waitFor(() => expect(endOf("projects")).toBe("4"));
  });

  it("does not fetch counts for a disabled organization and hides the end slot", async () => {
    renderNav();
    await waitFor(() => expect(endOf("projects")).toBe("3"));
    getOrganizationCounts.mockClear();
    act(() => params$.next({ organizationId: "org-off" }));
    await waitFor(() => expect(entries()[0].id).toBe("projects"));
    expect(getOrganizationCounts).not.toHaveBeenCalled();
    expect(endOf("projects")).toBeUndefined();
  });

  it("shows Trash and Settings for admins only", async () => {
    orgs$.next([org("org-a", { isAdmin: false })]);
    renderNav();
    await waitFor(() => expect(entries().length).toBeGreaterThan(0));
    expect(entries().map((e) => e.id)).not.toContain("trash");
    act(() => params$.next({ organizationId: "org-admin" }));
    orgs$.next([org("org-a"), org("org-admin", { isAdmin: true })]);
    await waitFor(() => expect(entries().map((e) => e.id)).toContain("trash"));
    expect(entries().map((e) => e.id)).toContain("settings");
  });

  it("keeps the first emission for an organization id, like the Angular distinctUntilChanged", async () => {
    renderNav();
    await waitFor(() => expect(entries().map((e) => e.id)).toContain("trash"));
    // The same organization id re-emitting with different flags does not reach the nav.
    act(() => orgs$.next([org("org-a", { isAdmin: false })]));
    expect(entries().map((e) => e.id)).toContain("trash");
  });

  it("renders nothing until the route's organization is known", () => {
    orgs$.next([]);
    const { container } = renderNav();
    expect(container.firstChild).toBeNull();
  });
});
