import { Router } from "@angular/router";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BehaviorSubject, of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { ToastService } from "@bitwarden/react-components";

import { VaultScope, VaultScopeType } from "../models/vault-scope";
import { PinnedSharedFoldersService } from "../services/pinned-shared-folders.service";
import { BulkDeleteDialogResult } from "../tokens/bulk-delete-dialog.token";
import { BulkEditCollectionAccessResult } from "../tokens/bulk-edit-collection-access-dialog.token";
import { CollectionDialogOutcome, CollectionDialogTab } from "../tokens/collection-dialog.token";

import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";
import {
  SharedFolderCardGrid,
  SharedFolders,
  SharedFoldersBreadcrumbs,
  SharedFoldersProps,
} from "./shared-folders";

/** `BulkActionsBar` needs `CSS.escape`, which this lib's jest setup nulls out (see vault-batch-bar.spec). */
jest.mock("@bitwarden/react-components", () => {
  const actual = jest.requireActual("@bitwarden/react-components");
  type Action = { id: string; label: string; action: () => void; disabled?: boolean };
  return {
    ...actual,
    BulkActionsBar: (props: { selectedCount: number; onClear: () => void; actions: Action[] }) =>
      props.selectedCount > 0 ? (
        <div>
          <span data-testid="bulk-count">{props.selectedCount}</span>
          <button type="button" onClick={props.onClear}>
            clearSelection
          </button>
          {props.actions.map((a) => (
            <button key={a.id} type="button" disabled={a.disabled} onClick={a.action}>
              {a.label}
            </button>
          ))}
        </div>
      ) : null,
  };
});

const ORG = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa" as OrganizationId;
const OTHER_ORG = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb" as OrganizationId;
const userId = "user-1" as UserId;

const resizeCallbacks: ResizeObserverCallback[] = [];
let measuredWidth = 0;
beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resizeCallbacks.push(callback);
    }
    observe() {}
    disconnect() {}
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => measuredWidth,
  });
});

/** Fires every live observer as if the grid were now `width` px wide. */
function resizeTo(width: number) {
  measuredWidth = width;
  act(() =>
    resizeCallbacks.forEach((cb) =>
      cb(
        [{ contentBoxSize: [{ inlineSize: width }], contentRect: { width } }] as never,
        {} as ResizeObserver,
      ),
    ),
  );
}

function collection(
  id: string,
  name: string,
  overrides: Partial<CollectionView> & { organizationId?: OrganizationId } = {},
) {
  const view = new CollectionView({
    id: id as CollectionId,
    organizationId: overrides.organizationId ?? ORG,
    name,
  });
  Object.assign(view, { manage: true, readOnly: false, hidePasswords: false }, overrides);
  return view;
}

function organization(overrides: Partial<Organization> = {}) {
  return {
    id: ORG,
    name: "Acme",
    productTierType: ProductTierType.Enterprise,
    canCreateNewCollections: true,
    canEditAllCiphers: false,
    canDeleteAnyCollection: false,
    isAdmin: false,
    ...overrides,
  } as unknown as Organization;
}

/** A stand-in for `routerLink`: commands joined into a path. */
const router = {
  createUrlTree: (route: string[]) => route,
  serializeUrl: (route: string[]) => "/" + route.join("/").replace(/^\/+/, ""),
};

type Setup = {
  collections?: CollectionView[];
  organizations?: Organization[];
  pinned?: string[];
  props?: Partial<SharedFoldersProps>;
  ciphers?: unknown[] | null;
};

function setup(options: Setup = {}) {
  const collections$ = new BehaviorSubject(
    options.collections ?? [collection("c1", "Engineering"), collection("c2", "Sales")],
  );
  const ciphers$ = new BehaviorSubject<unknown[] | null>(
    options.ciphers === undefined ? [] : options.ciphers,
  );
  const pinned$ = new BehaviorSubject<string[]>(options.pinned ?? []);
  const pinnedService = {
    pinnedIds$: () => pinned$,
    pin: jest.fn(async (_u: UserId, id: string) => pinned$.next([...pinned$.value, id])),
    unpin: jest.fn(async (_u: UserId, id: string) =>
      pinned$.next(pinned$.value.filter((p) => p !== id)),
    ),
  };
  const toast = { showToast: jest.fn() };
  const collectionDialog = { open: jest.fn().mockResolvedValue(CollectionDialogOutcome.Saved) };
  const bulkDeleteDialog = { open: jest.fn().mockResolvedValue(BulkDeleteDialogResult.Deleted) };
  const bulkEditAccessDialog = {
    open: jest.fn().mockResolvedValue(BulkEditCollectionAccessResult.Saved),
  };
  const props: SharedFoldersProps = {
    collectionDialog,
    bulkDeleteDialog,
    bulkEditAccessDialog,
    ...options.props,
  };
  const result = renderWithServices(
    <SharedFolders {...props} />,
    [
      [AccountService, { activeAccount$: of({ id: userId }) }],
      [CollectionService, { decryptedCollections$: () => collections$ }],
      [CipherService, { cipherListViews$: () => ciphers$ }],
      [
        OrganizationService,
        { organizations$: () => of(options.organizations ?? [organization()]) },
      ],
      [PinnedSharedFoldersService, pinnedService],
      [ToastService, toast],
      [Router, router],
    ],
    { navigation: { params$: of({ vaultId: ORG }) } },
  );
  return {
    ...result,
    collections$,
    ciphers$,
    pinned$,
    pinnedService,
    toast,
    collectionDialog,
    bulkDeleteDialog,
    bulkEditAccessDialog,
  };
}

const dataRows = () =>
  Array.from(document.querySelectorAll('[role="table"] [role="row"]')).slice(1) as HTMLElement[];
const names = () =>
  dataRows().map(
    (row) =>
      row.querySelector<HTMLAnchorElement>('a[id^="shared-folders_link_name-"]')?.textContent,
  );
const rowCheckbox = (index: number) =>
  dataRows()[index].querySelector<HTMLInputElement>('input[type="checkbox"]');
const toggle = (key: string) =>
  document.querySelector<HTMLElement>(`[data-filter-key="${key}"] button`);
const openMenu = (name: string) => fireEvent.click(buttonNamed(`optionsForItem:${name}`));
const menuItem = (action: string, id: string) =>
  document.getElementById(`shared-folders_menu-item_${action}-${id}`);

beforeEach(() => {
  window.location.hash = "";
});

describe("SharedFolders", () => {
  describe("loading the organization's folders", () => {
    it("renders a row per top-level shared folder of this organization", () => {
      setup({
        collections: [
          collection("c1", "Engineering"),
          collection("c2", "Engineering/API"),
          collection("c3", "Other org", { organizationId: OTHER_ORG }),
        ],
      });
      expect(names()).toEqual(["Engineering"]);
      expect(dataRows()[0].textContent).toContain("nestedSharedFolderSingular");
    });

    it("shows the loading state until the ciphers first decrypt", () => {
      const { ciphers$ } = setup({ ciphers: null });
      expect(names()).toEqual([]);
      act(() => ciphers$.next([]));
      expect(names()).toEqual(["Engineering", "Sales"]);
    });

    it("re-renders as the collections stream re-emits", () => {
      const { collections$ } = setup();
      act(() => collections$.next([collection("c3", "Design")]));
      expect(names()).toEqual(["Design"]);
    });

    it("links each folder's name to the drill-in", () => {
      setup();
      expect(document.getElementById("shared-folders_link_name-c1")?.getAttribute("href")).toBe(
        `#/vault/${ORG}/shared-folders/c1`,
      );
    });

    it("renders each permission's translated label", () => {
      setup({ collections: [collection("c1", "Eng", { manage: false, readOnly: true })] });
      expect(dataRows()[0].textContent).toContain("viewItems");
    });
  });

  describe("the empty state", () => {
    it("invites adding when there are no shared folders at all", () => {
      setup({ collections: [] });
      expect(screen.getByText("noSharedFoldersAdded")).toBeTruthy();
      expect(document.getElementById("shared-folders_button_clear-filters")).toBeNull();
    });

    it("switches to no-matches and offers Clear all while a chip is active", async () => {
      setup();
      await userEvent.click(buttonNamed("optionsForItem:Engineering"));
      await userEvent.click(menuItem("pin", "c1")!);
      await userEvent.click(toggle("pinned")!);
      expect(names()).toEqual(["Engineering"]);
      await userEvent.click(buttonNamed("optionsForItem:Engineering"));
      await userEvent.click(menuItem("pin", "c1")!);
      await waitFor(() => expect(screen.getByText("noMatchingItems")).toBeTruthy());
      fireEvent.click(document.getElementById("shared-folders_button_clear-filters")!);
      expect(names()).toEqual(["Engineering", "Sales"]);
    });
  });

  describe("the Pinned toggle and pin icon", () => {
    it("is disabled with a reason while nothing is pinned", () => {
      setup();
      expect(toggle("pinned")!.getAttribute("aria-disabled")).toBe("true");
    });

    it("keeps only the pinned rows while on, and follows pin changes", async () => {
      const { pinned$ } = setup({ pinned: ["c2"] });
      expect(toggle("pinned")!.getAttribute("aria-disabled")).toBeNull();
      await userEvent.click(toggle("pinned")!);
      expect(names()).toEqual(["Sales"]);
      act(() => pinned$.next(["c1", "c2"]));
      expect(names()).toEqual(["Engineering", "Sales"]);
    });

    it("shows the pin icon after a pinned row's name only", () => {
      const { pinned$ } = setup({ pinned: ["c1"] });
      expect(document.getElementById("shared-folders_icon_pinned-c1")).not.toBeNull();
      expect(document.getElementById("shared-folders_icon_pinned-c2")).toBeNull();
      act(() => pinned$.next([]));
      expect(document.getElementById("shared-folders_icon_pinned-c1")).toBeNull();
    });
  });

  describe("the permissions chip", () => {
    it("is omitted for fewer than two distinct permissions", () => {
      setup();
      expect(document.querySelector('[data-filter-key="permissions"]')).toBeNull();
    });

    it("is rendered for more than one distinct permission", () => {
      setup({
        collections: [
          collection("c1", "Engineering"),
          collection("c2", "Sales", { manage: false, readOnly: true }),
        ],
      });
      expect(document.querySelector('[data-filter-key="permissions"]')).not.toBeNull();
    });
  });

  describe("row actions", () => {
    it("pins then unpins from the row menu, toasting after each write", async () => {
      const { pinnedService, toast } = setup();
      openMenu("Engineering");
      expect(menuItem("pin", "c1")!.textContent).toContain("pinToSidebar");
      fireEvent.click(menuItem("pin", "c1")!);
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "success",
          message: "folderPinnedToSidebar:Engineering",
        }),
      );
      expect(pinnedService.pin).toHaveBeenCalledWith(userId, "c1");
      openMenu("Engineering");
      expect(menuItem("pin", "c1")!.textContent).toContain("unpinFromSidebar");
      fireEvent.click(menuItem("pin", "c1")!);
      await waitFor(() => expect(pinnedService.unpin).toHaveBeenCalledWith(userId, "c1"));
    });

    it("puts Pin before Edit, Access and Delete", () => {
      setup();
      openMenu("Engineering");
      const ids = Array.from(document.querySelectorAll('[id^="shared-folders_menu-item_"]')).map(
        (el) => el.id,
      );
      expect(ids).toEqual([
        "shared-folders_menu-item_pin-c1",
        "shared-folders_menu-item_edit-c1",
        "shared-folders_menu-item_access-c1",
        "shared-folders_menu-item_delete-c1",
      ]);
    });

    it("offers only Pin to a client with no collection dialog", () => {
      setup({ props: { collectionDialog: null } });
      openMenu("Engineering");
      expect(menuItem("pin", "c1")).not.toBeNull();
      expect(menuItem("edit", "c1")).toBeNull();
      expect(menuItem("delete", "c1")).toBeNull();
    });

    it("offers only Pin for a folder the member can neither edit nor delete", () => {
      setup({ collections: [collection("c1", "Engineering", { manage: false, readOnly: true })] });
      openMenu("Engineering");
      expect(menuItem("edit", "c1")).toBeNull();
      expect(menuItem("delete", "c1")).toBeNull();
    });

    it("opens the collection dialog on the info and access tabs", () => {
      const { collectionDialog } = setup();
      openMenu("Engineering");
      fireEvent.click(menuItem("edit", "c1")!);
      expect(collectionDialog.open).toHaveBeenCalledWith({
        organizationId: ORG,
        collectionId: "c1",
        initialTab: CollectionDialogTab.Info,
      });
      openMenu("Engineering");
      fireEvent.click(menuItem("access", "c1")!);
      expect(collectionDialog.open).toHaveBeenLastCalledWith(
        expect.objectContaining({ initialTab: CollectionDialogTab.Access }),
      );
    });

    it("deletes a folder through the bulk delete dialog", () => {
      const { bulkDeleteDialog } = setup();
      openMenu("Engineering");
      fireEvent.click(menuItem("delete", "c1")!);
      expect(bulkDeleteDialog.open).toHaveBeenCalledWith({
        organization: expect.objectContaining({ id: ORG }),
        collections: [expect.objectContaining({ id: "c1" })],
      });
    });
  });

  describe("the Add button", () => {
    it("opens the collection dialog for the route's organization", () => {
      const { collectionDialog } = setup();
      fireEvent.click(document.getElementById("shared-folders_button_add")!);
      expect(collectionDialog.open).toHaveBeenCalledWith({ organizationId: ORG });
    });

    it("is withheld from a member who may not create, or with no dialog", () => {
      setup({ organizations: [organization({ canCreateNewCollections: false })] });
      expect(document.getElementById("shared-folders_button_add")).toBeNull();
    });

    it("is withheld from a client with no collection dialog", () => {
      setup({ props: { collectionDialog: null } });
      expect(document.getElementById("shared-folders_button_add")).toBeNull();
    });
  });

  describe("bulk actions", () => {
    it("leaves selection off for a client with neither bulk dialog", () => {
      setup({ props: { bulkDeleteDialog: null, bulkEditAccessDialog: null } });
      expect(rowCheckbox(0)).toBeNull();
    });

    it("shows the count, hands each action the selected collections, and clears", async () => {
      const { bulkDeleteDialog, bulkEditAccessDialog } = setup();
      await userEvent.click(rowCheckbox(0)!);
      await userEvent.click(rowCheckbox(1)!);
      expect(screen.getByTestId("bulk-count").textContent).toBe("2");
      fireEvent.click(buttonNamed("editAccess"));
      expect(bulkEditAccessDialog.open).toHaveBeenCalledWith({
        organizationId: ORG,
        collections: [expect.objectContaining({ id: "c1" }), expect.objectContaining({ id: "c2" })],
      });
      fireEvent.click(buttonNamed("delete"));
      expect(bulkDeleteDialog.open).toHaveBeenCalledWith(
        expect.objectContaining({ collections: expect.arrayContaining([expect.anything()]) }),
      );
      fireEvent.click(buttonNamed("clearSelection"));
      expect(screen.queryByTestId("bulk-count")).toBeNull();
    });

    it("drops Delete for a client with no bulk delete dialog", async () => {
      setup({ props: { bulkDeleteDialog: null } });
      await userEvent.click(rowCheckbox(0)!);
      expect(buttonsNamed("editAccess")).not.toHaveLength(0);
      expect(buttonsNamed("delete")).toHaveLength(0);
    });

    it("re-points the selection at rebuilt rows and drops vanished folders", async () => {
      const { collections$, bulkEditAccessDialog } = setup();
      await userEvent.click(rowCheckbox(0)!);
      await userEvent.click(rowCheckbox(1)!);
      const rebuilt = collection("c1", "Engineering");
      act(() => collections$.next([rebuilt]));
      fireEvent.click(buttonNamed("editAccess"));
      expect(bulkEditAccessDialog.open.mock.calls[0][0].collections).toEqual([rebuilt]);
    });

    it("disables an action once the selection holds a folder it can't act on", async () => {
      setup({
        collections: [
          collection("c1", "Engineering"),
          collection("c2", "Sales", { manage: false, readOnly: true }),
        ],
      });
      await userEvent.click(rowCheckbox(1)!);
      const editAccess = buttonNamed("editAccess");
      expect(editAccess.disabled || editAccess.getAttribute("aria-disabled") === "true").toBe(true);
    });
  });
});

describe("SharedFoldersBreadcrumbs", () => {
  const render = (organizations: Organization[]) =>
    renderWithServices(
      <SharedFoldersBreadcrumbs />,
      [
        [AccountService, { activeAccount$: of({ id: userId }) }],
        [OrganizationService, { organizations$: () => of(organizations) }],
        [Router, router],
      ],
      { navigation: { params$: of({ vaultId: ORG }) } },
    );

  it("links the organization crumb to the vault's all-items page", () => {
    render([organization()]);
    const link = Array.from(document.querySelectorAll("a[href]")).find((a) =>
      a.textContent?.includes("Acme"),
    );
    expect(link?.getAttribute("href")).toBe(`#/vault/${ORG}`);
  });

  it("marks the shared folders crumb active", () => {
    render([organization()]);
    expect(document.querySelector('[aria-current="page"]')?.textContent).toContain("sharedFolders");
  });

  it("renders only the shared folders crumb for a vault the account is not in", () => {
    render([]);
    expect(document.body.textContent).not.toContain("Acme");
    expect(document.body.textContent).toContain("sharedFolders");
  });
});

describe("SharedFolderCardGrid", () => {
  const PARENT = "11111111-1111-4111-8111-111111111111";
  const children = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      collection(`k${String(i).padStart(2, "0")}`, `Eng/Child ${String(i).padStart(2, "0")}`),
    );
  const scope = (collectionId?: string): VaultScope =>
    ({ type: VaultScopeType.Organization, organizationId: ORG, collectionId }) as VaultScope;
  const render = (
    collections: CollectionView[],
    props: Partial<Parameters<typeof SharedFolderCardGrid>[0]> = {},
  ) =>
    renderWithServices(
      <SharedFolderCardGrid collections={collections} scope={scope(PARENT)} {...props} />,
      [[Router, router]],
    );
  const cards = () =>
    Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[id^="shared-folder-card-grid_link"]'),
    );
  const trigger = () =>
    document.getElementById("shared-folder-card-grid_button_toggle-overflow") as HTMLButtonElement;

  beforeEach(() => {
    resizeCallbacks.length = 0;
    measuredWidth = 0;
  });

  const parent = () => collection(PARENT, "Eng");

  it("renders each child as a linked card, titled by the folder in view", () => {
    render([parent(), ...children(2)]);
    expect(cards().map((a) => a.textContent)).toEqual(["Child 00", "Child 01"]);
    expect(cards()[0].getAttribute("href")).toBe(`#/vault/${ORG}/shared-folders/k00`);
    expect(document.body.textContent).toContain("sharedFoldersInParent:Eng");
  });

  it("renders nothing when the folder has no children, or the scope names none", () => {
    const { container } = render([parent()]);
    expect(container.textContent).toBe("");
    render([parent(), ...children(2)], { scope: scope() });
    expect(cards()).toHaveLength(0);
  });

  it("withholds overflow cards until the trigger is used, then focuses the first revealed", async () => {
    render([parent(), ...children(11)]);
    expect(cards()).toHaveLength(9);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().getAttribute("aria-controls")).toBe(
      document.querySelector("ul")!.getAttribute("id"),
    );
    fireEvent.click(trigger());
    expect(cards()).toHaveLength(11);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(cards()[9]));
    fireEvent.click(trigger());
    expect(cards()).toHaveLength(9);
  });

  it("drops rows of cards as the grid narrows", () => {
    render([parent(), ...children(11)]);
    resizeTo(300);
    expect(cards()).toHaveLength(3);
    resizeTo(1000);
    expect(cards()).toHaveLength(9);
  });

  it("reveals the overflow from the first render when asked, without moving focus", () => {
    render([parent(), ...children(11)], { initiallyExpanded: true });
    expect(cards()).toHaveLength(11);
    expect(document.activeElement).toBe(document.body);
  });

  it("renders no trigger when the children fit", () => {
    render([parent(), ...children(9)]);
    expect(trigger()).toBeNull();
  });

  it("shows the child count with the singular sentence for one", () => {
    render([parent(), ...children(1)]);
    expect(document.querySelector("strong")?.textContent).toBe("1");
    expect(document.body.textContent).toContain("sharedFolderSingular");
  });
});
