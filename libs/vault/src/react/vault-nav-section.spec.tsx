import { Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { act, fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject, map, of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { SideNavProvider } from "@bitwarden/react-components";
import { NavigationCommands, RouteParams } from "@bitwarden/react-core";

import { CoachmarkStepId } from "../components/coachmark/coachmark-step";
import { CoachmarkService } from "../components/coachmark/coachmark.service";
import {
  VaultNavItemType,
  VaultNavItemViewModel,
  VaultsNavViewModel,
} from "../models/vault-nav-view-model";
import { PinnedSharedFoldersService } from "../services/pinned-shared-folders.service";
import { VaultNavService } from "../services/vault-nav.service";

import { renderWithServices } from "./spec-kit";
import { VaultNavSection, VaultPinnedNav } from "./vault-nav-section";

const userId = "user-id" as UserId;

const personalItem: VaultNavItemViewModel = {
  id: userId,
  label: "My vault",
  icon: "bwi-user",
  color: "#175ddc",
  type: VaultNavItemType.Personal,
  enabled: true,
};
const orgA: VaultNavItemViewModel = {
  id: "org-a",
  label: "Acme corporation",
  icon: "bwi-business",
  type: VaultNavItemType.Organization,
  enabled: true,
};
const family: VaultNavItemViewModel = {
  id: "org-b",
  label: "Smith family",
  icon: "bwi-family",
  type: VaultNavItemType.Family,
  enabled: true,
};
const personalOnly: VaultsNavViewModel = {
  vaults: [personalItem],
  organizationDataOwnership: false,
};
const withOrgs: VaultsNavViewModel = {
  vaults: [personalItem, orgA, family],
  organizationDataOwnership: false,
};
const orgDataOwnership: VaultsNavViewModel = {
  vaults: [{ ...orgA, defaultUserCollectionId: "col-a" as CollectionId }],
  organizationDataOwnership: true,
};

const pinnedId = "22222222-2222-4222-8222-222222222222" as CollectionId;
const otherId = "33333333-3333-4333-8333-333333333333" as CollectionId;
const childId = "44444444-4444-4444-8444-444444444444" as CollectionId;
const collection = (id: string, name: string, organizationId = "org-a") =>
  new CollectionView({
    id: id as CollectionId,
    organizationId: organizationId as OrganizationId,
    name,
  });

const segments = (path: string) => path.split("/").filter((s) => s.length > 0);

/**
 * A stand-in for the Angular router behind `AngularNavigation`: one URL, `isActive$` with the
 * subset/exact path match, and `routerLink` hrefs that keep the query string under "preserve".
 */
function fakeRouting(initial = "/vault") {
  const url$ = new BehaviorSubject(initial);
  const path = (url: string) => url.split("?")[0];
  const query = (url: string) => url.split("?")[1];
  const isActive$ = (commands: NavigationCommands, options: { exact?: boolean } = {}) =>
    url$.pipe(
      map((url) => {
        const current = segments(path(url));
        const target = segments(typeof commands === "string" ? commands : commands.join("/"));
        const prefix = target.every((segment, index) => current[index] === segment);
        return options.exact ? prefix && current.length === target.length : prefix;
      }),
    );
  const queryParams$ = url$.pipe(
    map((url): RouteParams => Object.fromEntries(new URLSearchParams(query(url) ?? ""))),
  );
  const router = {
    createUrlTree: (route: string[], extras: { queryParamsHandling?: string } = {}) => ({
      route,
      preserve: extras.queryParamsHandling === "preserve",
    }),
    serializeUrl: (tree: { route: string[]; preserve: boolean }) => {
      const target = "/" + segments(tree.route.join("/")).join("/");
      const q = query(url$.value);
      return tree.preserve && q ? `${target}?${q}` : target;
    },
  };
  return { url$, isActive$, queryParams$, router };
}

describe("VaultNavSection", () => {
  let routing: ReturnType<typeof fakeRouting>;
  let viewModel$: BehaviorSubject<VaultsNavViewModel>;
  let pinnedIds$: BehaviorSubject<CollectionId[]>;
  let collections$: BehaviorSubject<CollectionView[]>;
  const activeStepId = signal<CoachmarkStepId | null>(null);

  beforeEach(() => {
    routing = fakeRouting();
    viewModel$ = new BehaviorSubject(personalOnly);
    pinnedIds$ = new BehaviorSubject<CollectionId[]>([]);
    collections$ = new BehaviorSubject<CollectionView[]>([]);
    activeStepId.set(null);
  });

  const render = (
    props: Parameters<typeof VaultNavSection>[0] = {},
    model: VaultsNavViewModel = withOrgs,
  ) => {
    viewModel$.next(model);
    return renderWithServices(
      <SideNavProvider defaultOpen storageKey={null}>
        <VaultNavSection {...props} />
      </SideNavProvider>,
      [
        [Injector, TestBed.inject(Injector)],
        [AccountService, { activeAccount$: of({ id: userId }) }],
        [VaultNavService, { viewModel$: () => viewModel$ }],
        [CoachmarkService, { activeStepId }],
        [Router, routing.router],
        [CollectionService, { decryptedCollections$: () => collections$ }],
        [
          // Nothing pinned by default and the hint dismissed, as in the Angular spec.
          PinnedSharedFoldersService,
          {
            pinnedIds$: () => pinnedIds$,
            emptyStateDismissed$: () => of(true),
            dismissEmptyState: jest.fn(),
          },
        ],
      ],
      { navigation: { isActive$: routing.isActive$, queryParams$: routing.queryParams$ } },
    );
  };

  const navigateTo = (url: string) => act(() => routing.url$.next(url));

  const link = (name: string, root: ParentNode = document) =>
    Array.from(root.querySelectorAll<HTMLAnchorElement>("bit-nav-item a")).find(
      (a) => a.textContent?.trim() === name,
    )!;
  const isLit = (name: string, root?: ParentNode) =>
    link(name, root).getAttribute("aria-current") === "page";
  const group = (label: string) =>
    Array.from(document.querySelectorAll("bit-nav-group")).find((g) =>
      g.querySelector(`[aria-label="${label} submenu"]`),
    )!;
  const groupBody = (label: string) =>
    document.querySelector<HTMLElement>(`[aria-label="${label} submenu"]`)!;
  const topLevelText = () =>
    Array.from(document.querySelectorAll("bit-nav-item, bit-nav-group, bit-nav-section"))
      .filter((el) => el.parentElement?.closest("bit-nav-group") == null)
      .map((el) =>
        el.tagName.toLowerCase() === "bit-nav-section"
          ? el.querySelector("[role=group] > div")?.textContent?.trim()
          : el.querySelector("a, button")?.textContent?.trim(),
      )
      .filter((text, index, all) => all.indexOf(text) === index);

  describe("a single personal vault", () => {
    it("renders My vault as a plain item with no All items or Vaults header", () => {
      render({}, personalOnly);
      expect(topLevelText()).toEqual(["My vault"]);
      expect(screen.queryByText("allItems")).toBeNull();
      expect(screen.queryByText("vaults")).toBeNull();
    });

    it("links the lone vault to the unscoped vault, matching it exactly", () => {
      render({}, personalOnly);
      expect(link("My vault").getAttribute("href")).toBe("#/vault");
      expect(isLit("My vault")).toBe(true);
      navigateTo("/vault/my-vault");
      expect(isLit("My vault")).toBe(false);
    });
  });

  describe("account with organization vaults", () => {
    it("renders All items above a Vaults section listing every vault in order", () => {
      render();
      expect(topLevelText()).toEqual([
        "allItems",
        "vaults",
        "My vault",
        "Acme corporation",
        "Smith family",
      ]);
    });

    it("links My vault, All items and each organization's entries to their routes", () => {
      render();
      expect(link("My vault").getAttribute("href")).toBe("#/vault/my-vault");
      expect(link("allItems").getAttribute("href")).toBe("#/vault");
      expect(link("allVaultItems", groupBody("Acme corporation")).getAttribute("href")).toBe(
        "#/vault/org-a",
      );
      expect(link("allVaultItems", groupBody("Smith family")).getAttribute("href")).toBe(
        "#/vault/org-b",
      );
      expect(link("sharedFolders", groupBody("Acme corporation")).getAttribute("href")).toBe(
        "#/vault/org-a/shared-folders",
      );
    });

    it("matches All items exactly", () => {
      render();
      expect(isLit("allItems")).toBe(true);
      navigateTo("/vault/org-a");
      expect(isLit("allItems")).toBe(false);
    });

    it("lights only All vault items on the vault's own route", () => {
      render();
      navigateTo("/vault/org-a");
      const body = groupBody("Acme corporation");
      expect(isLit("allVaultItems", body)).toBe(true);
      expect(isLit("sharedFolders", body)).toBe(false);
    });

    it("lights only Shared folders on the shared folders route", () => {
      render();
      navigateTo("/vault/org-a/shared-folders");
      const body = groupBody("Acme corporation");
      expect(isLit("sharedFolders", body)).toBe(true);
      expect(isLit("allVaultItems", body)).toBe(false);
    });

    it("lights Shared folders on a shared folder drill-in", () => {
      render();
      navigateTo(`/vault/org-a/shared-folders/${otherId}`);
      expect(isLit("sharedFolders", groupBody("Acme corporation"))).toBe(true);
    });

    it("leaves All vault items unlit on the My items route", () => {
      render();
      navigateTo("/vault/org-a/my-items");
      expect(isLit("allVaultItems", groupBody("Acme corporation"))).toBe(false);
    });

    it("lights Shared folders under only the organization whose route is active", () => {
      render();
      navigateTo("/vault/org-b/shared-folders");
      expect(isLit("sharedFolders", groupBody("Smith family"))).toBe(true);
      expect(isLit("sharedFolders", groupBody("Acme corporation"))).toBe(false);
    });

    it("leaves Shared folders unlit under another organization on a drill-in", () => {
      render();
      navigateTo(`/vault/org-a/shared-folders/${otherId}`);
      expect(isLit("sharedFolders", groupBody("Smith family"))).toBe(false);
      expect(isLit("allVaultItems", groupBody("Smith family"))).toBe(false);
    });
  });

  describe("a pinned shared folder", () => {
    beforeEach(() => {
      pinnedIds$.next([pinnedId]);
      collections$.next([collection(pinnedId, "Pinned one"), collection(otherId, "Other")]);
    });

    it("lights the pinned folder and leaves Shared folders unlit while it is in view", () => {
      render();
      navigateTo(`/vault/org-a/shared-folders/${pinnedId}`);
      const body = groupBody("Acme corporation");
      expect(isLit("Pinned one", body)).toBe(true);
      expect(isLit("sharedFolders", body)).toBe(false);
    });

    it("keeps a pinned folder with nested folders lit", () => {
      collections$.next([
        collection(pinnedId, "Pinned one"),
        collection(childId, "Pinned one/Child"),
      ]);
      render();
      navigateTo(`/vault/org-a/shared-folders/${pinnedId}`);
      const body = groupBody("Acme corporation");
      expect(isLit("Pinned one", body)).toBe(true);
      expect(isLit("sharedFolders", body)).toBe(false);
    });

    it("still lights Shared folders on a folder that is not pinned", () => {
      render();
      navigateTo(`/vault/org-a/shared-folders/${otherId}`);
      expect(isLit("sharedFolders", groupBody("Acme corporation"))).toBe(true);
    });

    it("lights Shared folders on its own page", () => {
      render();
      navigateTo("/vault/org-a/shared-folders");
      expect(isLit("sharedFolders", groupBody("Acme corporation"))).toBe(true);
    });
  });

  describe("coachmark expansion", () => {
    it("keeps groups closed outside a tour", () => {
      render();
      expect(groupBody("Acme corporation").hidden).toBe(true);
    });

    it("opens the first organization's group for the whole tour", () => {
      render();
      act(() => {
        activeStepId.set("vaultList");
        TestBed.tick();
      });
      expect(groupBody("Acme corporation").hidden).toBe(false);
      expect(groupBody("Smith family").hidden).toBe(true);
    });
  });

  describe("organization data ownership", () => {
    it("renders the org vault, open, with no Vaults header or personal vault", () => {
      render({}, orgDataOwnership);
      expect(topLevelText()).toEqual(["Acme corporation"]);
      expect(groupBody("Acme corporation").hidden).toBe(false);
    });

    it("links My items to the organization's collection by the sentinel segment", () => {
      render({}, orgDataOwnership);
      expect(link("myItemsV2").getAttribute("href")).toBe("#/vault/org-a/my-items");
      navigateTo("/vault/org-a/my-items");
      expect(isLit("myItemsV2")).toBe(true);
    });

    it("omits My items for an organization with no default user collection", () => {
      render();
      expect(screen.queryByText("myItemsV2")).toBeNull();
    });
  });

  describe("a suspended organization", () => {
    const suspended: VaultsNavViewModel = {
      ...withOrgs,
      vaults: [personalItem, { ...orgA, enabled: false }, family],
    };

    it("marks the suspended organization with a labelled icon, and only that one", () => {
      render({}, suspended);
      const icons = document.querySelectorAll('[aria-label="organizationIsDisabled"]');
      expect(icons).toHaveLength(1);
      expect(group("Acme corporation").contains(icons[0])).toBe(true);
      expect(icons[0].getAttribute("role")).toBe("img");
      expect(icons[0].getAttribute("title")).toBe("organizationIsDisabled");
    });

    it("marks no organization when every vault is enabled", () => {
      render();
      expect(document.querySelectorAll('[aria-label="organizationIsDisabled"]')).toHaveLength(0);
    });
  });

  describe("organization options", () => {
    const renderOrganizationOptions = (organizationId: OrganizationId) => (
      <span data-testid="org-options">{organizationId}</span>
    );

    it("renders one menu per organization, given that organization's id", () => {
      render({ renderOrganizationOptions });
      expect(screen.getAllByTestId("org-options").map((el) => el.textContent)).toEqual([
        "org-a",
        "org-b",
      ]);
    });

    it("places each menu in its group's row, hidden until hover or focus", () => {
      render({ renderOrganizationOptions });
      const menu = screen.getAllByTestId("org-options")[0];
      const row = group("Acme corporation").querySelector("bit-nav-item")!;
      expect(row.contains(menu)).toBe(true);
      expect(menu.parentElement!.className).toContain("tw-opacity-0");
      expect(menu.parentElement!.className).toContain("group-hover:tw-opacity-100");
    });

    it("renders no menu for the personal vault", () => {
      const options = jest.fn(renderOrganizationOptions);
      render({ renderOrganizationOptions: options });
      expect(options.mock.calls.map(([id]) => id)).not.toContain(personalItem.id);
      expect(screen.getAllByTestId("org-options")).toHaveLength(2);
    });

    it("renders no menu when the client provides none", () => {
      render();
      expect(screen.queryAllByTestId("org-options")).toHaveLength(0);
    });
  });

  describe("the entry for the page in view", () => {
    const withFilters = "/vault/org-a?vault.sort=name&vault.direction=asc";

    it("keeps the page's query params in its link", () => {
      render();
      navigateTo(withFilters);
      expect(link("allVaultItems", groupBody("Acme corporation")).getAttribute("href")).toBe(
        "#" + withFilters,
      );
    });

    it("carries no query params onto another entry's page", () => {
      render();
      navigateTo(withFilters);
      expect(link("allItems").getAttribute("href")).toBe("#/vault");
    });

    it("links up from a drill-in rather than holding the entry's own page", () => {
      render();
      navigateTo(`/vault/org-a/shared-folders/${otherId}?vault.sort=name`);
      expect(link("sharedFolders", groupBody("Acme corporation")).getAttribute("href")).toBe(
        "#/vault/org-a/shared-folders",
      );
    });
  });
});

describe("VaultPinnedNav", () => {
  const orgId = "org-a" as OrganizationId;
  let routing: ReturnType<typeof fakeRouting>;
  let pinnedIds$: BehaviorSubject<CollectionId[]>;
  let dismissed$: BehaviorSubject<boolean>;
  let collections$: BehaviorSubject<CollectionView[]>;
  let dismissEmptyState: jest.Mock;

  beforeEach(() => {
    routing = fakeRouting("/vault/org-a");
    pinnedIds$ = new BehaviorSubject<CollectionId[]>([]);
    dismissed$ = new BehaviorSubject(false);
    collections$ = new BehaviorSubject<CollectionView[]>([]);
    dismissEmptyState = jest.fn(async () => dismissed$.next(true));
  });

  const render = (onFolderInViewChange?: (inView: boolean) => void) =>
    renderWithServices(
      <SideNavProvider defaultOpen storageKey={null}>
        <VaultPinnedNav organizationId={orgId} onFolderInViewChange={onFolderInViewChange} />
      </SideNavProvider>,
      [
        [AccountService, { activeAccount$: of({ id: userId }) }],
        [Router, routing.router],
        [CollectionService, { decryptedCollections$: () => collections$ }],
        [
          PinnedSharedFoldersService,
          {
            pinnedIds$: () => pinnedIds$,
            emptyStateDismissed$: () => dismissed$,
            dismissEmptyState,
          },
        ],
      ],
      { navigation: { isActive$: routing.isActive$, queryParams$: routing.queryParams$ } },
    );

  describe("with nothing pinned", () => {
    it("shows the Pinned heading and the empty state", () => {
      render();
      expect(screen.getByText("pinned")).toBeTruthy();
      expect(screen.getByText("pinToSidebar")).toBeTruthy();
    });

    it("hides the empty state once it is dismissed, for the active user", async () => {
      const { container } = render();
      await act(async () => fireEvent.click(screen.getByLabelText("Close")));
      expect(dismissEmptyState).toHaveBeenCalledWith(userId);
      expect(container.textContent).toBe("");
    });

    it("renders nothing while the dismissal state is unknown", () => {
      dismissed$ = new BehaviorSubject(true);
      const { container } = render();
      expect(container.textContent).toBe("");
    });

    it("shows the empty state for an organization with no shared folders", () => {
      collections$.next([collection(otherId, "Other", "org-b")]);
      render();
      expect(screen.getByText("pinToSidebar")).toBeTruthy();
    });
  });

  describe("with folders pinned", () => {
    it("replaces the empty state with the pinned folders, and never brings it back", () => {
      collections$.next([collection(pinnedId, "Pinned one")]);
      render();
      act(() => pinnedIds$.next([pinnedId]));
      expect(screen.queryByText("pinToSidebar")).toBeNull();
      expect(screen.getByText("Pinned one")).toBeTruthy();
    });

    it("links a leaf folder to its folder in the organization's vault", () => {
      collections$.next([collection(pinnedId, "Pinned one")]);
      pinnedIds$.next([pinnedId]);
      render();
      expect(screen.getByText("Pinned one").closest("a")!.getAttribute("href")).toBe(
        `#/vault/org-a/shared-folders/${pinnedId}`,
      );
    });

    it("renders a folder with nested folders as a group that the row links, not toggles", () => {
      collections$.next([
        collection(pinnedId, "Pinned one"),
        collection(childId, "Pinned one/Child"),
      ]);
      pinnedIds$.next([pinnedId]);
      render();
      const row = screen.getByText("Pinned one").closest("a")!;
      expect(row.getAttribute("href")).toBe(`#/vault/org-a/shared-folders/${pinnedId}`);
      const body = document.querySelector<HTMLElement>('[aria-label="Pinned one submenu"]')!;
      fireEvent.click(row);
      expect(body.hidden).toBe(true);
    });

    it("expands the nested folders from the chevron", () => {
      collections$.next([
        collection(pinnedId, "Pinned one"),
        collection(childId, "Pinned one/Child"),
      ]);
      pinnedIds$.next([pinnedId]);
      render();
      const chevron = document.querySelector<HTMLButtonElement>(
        'button[aria-controls][aria-label="Pinned one"]',
      )!;
      fireEvent.click(chevron);
      expect(chevron.getAttribute("aria-expanded")).toBe("true");
      const body = document.querySelector<HTMLElement>('[aria-label="Pinned one submenu"]')!;
      expect(body.hidden).toBe(false);
      expect(body.textContent).toContain("Child");
    });

    it("hides ids that resolve to nothing, without unpinning them", () => {
      collections$.next([collection(pinnedId, "Pinned one")]);
      pinnedIds$.next([pinnedId, otherId]);
      render();
      expect(document.querySelectorAll("bit-nav-item")).toHaveLength(1);
      expect(pinnedIds$.value).toEqual([pinnedId, otherId]);
    });

    it("ignores folders pinned in another organization", () => {
      collections$.next([collection(pinnedId, "Elsewhere", "org-b")]);
      pinnedIds$.next([pinnedId]);
      render();
      expect(screen.queryByText("Elsewhere")).toBeNull();
    });

    it("reports whether one of its folders is the page in view", () => {
      collections$.next([collection(pinnedId, "Pinned one")]);
      pinnedIds$.next([pinnedId]);
      const onChange = jest.fn();
      render(onChange);
      expect(onChange).toHaveBeenLastCalledWith(false);
      act(() => routing.url$.next(`/vault/org-a/shared-folders/${pinnedId}`));
      expect(onChange).toHaveBeenLastCalledWith(true);
    });
  });
});
