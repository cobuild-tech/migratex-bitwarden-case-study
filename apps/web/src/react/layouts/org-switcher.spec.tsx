import { fireEvent, render } from "@testing-library/react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { SideNavProvider } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { OrgSwitcher } from "./org-switcher";

const org = (id: string, name: string, patch: Record<string, unknown> = {}) => ({
  id,
  name,
  enabled: true,
  productTierType: 3,
  canAccessSecretsManager: true,
  ...patch,
});

describe("OrgSwitcher", () => {
  let vfo1: BehaviorSubject<boolean>;
  let orgs: ReturnType<typeof org>[];

  beforeEach(() => {
    vfo1 = new BehaviorSubject(false);
    orgs = [org("b", "Zeta"), org("a", "Acme"), org("c", "Off", { enabled: false })];
  });

  const renderSwitcher = (
    props: Partial<Parameters<typeof OrgSwitcher>[0]> = {},
    activeOrg = "a",
  ) => {
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "u1" }) }],
      [OrganizationService, { organizations$: () => of(orgs) }],
      [ConfigService, { getFeatureFlag$: () => vfo1 }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) =>
        (token.name === "I18nService" ? { t: (key: string) => key } : services.get(token)) as T,
      getOptional: <T,>() => null as T | null,
    };
    return render(
      <ServicesProvider locator={locator}>
        <NavigationProvider
          navigation={{
            navigate: jest.fn(),
            createHref: (commands) => `#${commands as string}`,
            params$: of({ organizationId: activeOrg }),
            queryParams$: of({}),
            isActive$: () => of(false),
          }}
        >
          <SideNavProvider defaultOpen storageKey={null}>
            <OrgSwitcher basePath="/organizations" {...props} />
          </SideNavProvider>
        </NavigationProvider>
      </ServicesProvider>,
    );
  };
  const labels = () =>
    Array.from(document.querySelectorAll("[aria-label$=' submenu'] bit-nav-item a")).map((a) =>
      a.textContent?.trim(),
    );

  it("lists organizations sorted by name under the active organization", () => {
    renderSwitcher();
    expect(labels().slice(0, 3)).toEqual(["Acme", "Off", "Zeta"]);
    expect(document.querySelector("bit-nav-group > bit-nav-item a")?.textContent).toContain("Acme");
  });

  it("applies the filter and links each organization under the base path", () => {
    renderSwitcher({ filter: (o) => o.enabled, basePath: "/sm" });
    expect(labels().slice(0, 2)).toEqual(["Acme", "Zeta"]);
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("[aria-label$=' submenu'] a"),
    );
    expect(links[0].getAttribute("href")).toBe("#/sm/a");
  });

  it("marks a disabled organization with the warning icon", () => {
    renderSwitcher();
    const off = Array.from(document.querySelectorAll("[aria-label$=' submenu'] a")).find((a) =>
      a.textContent?.includes("Off"),
    )!;
    expect(off.querySelector('[aria-label="organizationIsDisabled"]')).not.toBeNull();
  });

  it("adds the new organization item only without VFO1 and without hideNewButton", () => {
    const first = renderSwitcher();
    expect(document.body.textContent).toContain("newOrganization");
    first.unmount();
    renderSwitcher({ hideNewButton: true });
    expect(document.body.textContent).not.toContain("newOrganization");
  });

  it("drops the new organization item under VFO1", () => {
    vfo1.next(true);
    renderSwitcher();
    expect(document.body.textContent).not.toContain("newOrganization");
  });

  it("renders nothing when the route's organization is not in the list", () => {
    const { container } = renderSwitcher({}, "missing");
    expect(container.querySelector("bit-nav-group")).toBeNull();
  });

  it("gives each row an accessible name that includes the organization", () => {
    renderSwitcher();
    expect(document.querySelector('[aria-label="organization Acme"]')).not.toBeNull();
    fireEvent.click(document.querySelector('[aria-label="organization Zeta"]')!);
  });
});
