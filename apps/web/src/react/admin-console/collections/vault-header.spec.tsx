import { Router, UrlTree } from "@angular/router";
import { act, fireEvent, screen } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import {
  CollectionAdminView,
  Unassigned,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { DialogService as AngularDialogService, DialogRef } from "@bitwarden/components";
import { All, RoutedVaultFilterModel } from "@bitwarden/vault";

import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog";
import { renderWithServices } from "../../billing/billing-test-utils";

import { VaultHeader, VaultHeaderProps } from "./vault-header";
import {
  breadcrumbCollections,
  canCreateCipher,
  canCreateCollection,
  canDeleteCollection,
  canEditCollection,
  canViewCollectionInfo,
  headerIcon,
  headerTitle,
  showBreadcrumbs,
} from "./vault-header-data";

type MenuProps = {
  canCreateCipher?: boolean;
  canCreateCollection?: boolean;
  disabled?: boolean;
  onCipherAdded: (type: CipherType) => void;
  onCollectionAdded: () => void;
  onAddItemDialog: () => void;
};
let lastHost: MenuProps | undefined;
jest.mock("@bitwarden/vault-react", () => ({
  NewCipherMenu: (props: MenuProps) => {
    lastHost = props;
    return <div data-testid="new-cipher-menu" />;
  },
}));
jest.mock("../../web-header", () => ({
  WebHeader: (props: {
    title: string;
    icon?: string;
    breadcrumbs?: unknown;
    titleSuffix?: unknown;
    children?: unknown;
  }) => (
    <div>
      <h1 data-icon={props.icon}>{props.title}</h1>
      <nav>{props.breadcrumbs as never}</nav>
      {props.titleSuffix as never}
      {props.children as never}
    </div>
  ),
}));

const userId = "test-user-id" as UserId;
const orgId = "org-1" as OrganizationId;

const map: Record<string, string> = {
  collections: "Collections",
  sharedFolders: "Shared folders",
  unassigned: "Unassigned",
  upgradeOrganization: "Upgrade Organization",
  freeOrgMaxCollectionReachedManageBilling: "Max collections reached (billing)",
  freeOrgMaxCollectionReachedNoManageBilling: "Max collections reached",
  freeOrgMaxSharedFolderReachedManageBilling: "Max shared folders reached (billing)",
  freeOrgMaxSharedFolderReachedNoManageBilling: "Max shared folders reached",
  upgrade: "Upgrade",
  ok: "Ok",
};
const t = (key: string) => map[key] ?? key;

function makeOrg(overrides: Partial<Organization> = {}): Organization {
  return {
    id: orgId,
    name: "Acme Corp",
    enabled: true,
    canCreateNewCollections: true,
    canEditAnyCollection: true,
    canDeleteAnyCollection: true,
    maxCollections: 5,
    productTierType: ProductTierType.Teams,
    isProviderUser: false,
    isMember: true,
    isAdmin: false,
    canEditSubscription: true,
    permissions: { editAnyCollection: false, manageUsers: false, manageGroups: false },
    ...overrides,
  } as unknown as Organization;
}

function makeCollection(
  name: string,
  overrides: Partial<CollectionAdminView> = {},
): CollectionAdminView {
  const col = new CollectionAdminView({ id: "col-1" as CollectionId, organizationId: orgId, name });
  col.manage = true;
  col.assigned = true;
  Object.assign(col, overrides);
  return col;
}

const node = (col: CollectionAdminView, parent?: TreeNode<CollectionAdminView>) =>
  new TreeNode<CollectionAdminView>(col, parent as TreeNode<CollectionAdminView>);

const rootFilter = { organizationId: orgId } as RoutedVaultFilterModel;

describe("org VaultHeader (React)", () => {
  describe("title", () => {
    it("returns collection name when a collection is selected", () => {
      expect(
        headerTitle(t, false, rootFilter, makeOrg(), node(makeCollection("Engineering"))),
      ).toBe("Engineering");
    });

    it("returns 'Unassigned' when filter.collectionId === Unassigned", () => {
      expect(
        headerTitle(
          t,
          false,
          { organizationId: orgId, collectionId: Unassigned },
          makeOrg(),
          undefined,
        ),
      ).toBe("Unassigned");
    });

    it("returns '<OrgName> collections' at org root with a named org", () => {
      expect(headerTitle(t, false, rootFilter, makeOrg(), undefined)).toBe("Acme Corp collections");
    });

    it("returns 'Collections' when org has no name", () => {
      expect(headerTitle(t, false, rootFilter, makeOrg({ name: "" }), undefined)).toBe(
        "Collections",
      );
    });

    it("collection name takes priority over Unassigned filter", () => {
      expect(
        headerTitle(
          t,
          false,
          { organizationId: orgId, collectionId: Unassigned },
          makeOrg(),
          node(makeCollection("Special")),
        ),
      ).toBe("Special");
    });

    it("uses the shared folders term alone when VFO1 is on", () => {
      expect(headerTitle(t, true, rootFilter, makeOrg(), undefined)).toBe("Shared folders");
    });
  });

  describe("icon", () => {
    it("returns 'bwi-collection-shared' when a collectionId is set", () => {
      expect(
        headerIcon({ organizationId: orgId, collectionId: "col-1" as CollectionId }, false),
      ).toBe("bwi-collection-shared");
    });

    it("returns undefined when no collectionId is set", () => {
      expect(headerIcon(rootFilter, false)).toBeUndefined();
    });
  });

  describe("showBreadcrumbs", () => {
    it("is true when collectionId is set and not All", () => {
      expect(
        showBreadcrumbs({ organizationId: orgId, collectionId: "col-1" as CollectionId }),
      ).toBe(true);
    });

    it("is false when collectionId is undefined", () => {
      expect(showBreadcrumbs(rootFilter)).toBe(false);
    });

    it("is false when collectionId equals All", () => {
      expect(showBreadcrumbs({ organizationId: orgId, collectionId: All })).toBe(false);
    });
  });

  describe("collections (breadcrumb chain)", () => {
    it("returns empty array when no collection is selected", () => {
      expect(breadcrumbCollections(undefined)).toEqual([]);
    });

    it("returns empty array for a root-level collection", () => {
      expect(breadcrumbCollections(node(makeCollection("Root")))).toEqual([]);
    });

    it("returns ancestor chain excluding the selected collection", () => {
      const root = makeCollection("Root", { id: "root" as CollectionId });
      const child = makeCollection("Child", { id: "child" as CollectionId });
      const grandchild = makeCollection("Grandchild", { id: "grandchild" as CollectionId });
      const rootNode = node(root);
      const chain = breadcrumbCollections(node(grandchild, node(child, rootNode)));
      expect(chain).toHaveLength(2);
      expect(chain[0]).toBe(root);
      expect(chain[1]).toBe(child);
    });
  });

  describe("permissions", () => {
    it("canEditCollection: false without collection", () => {
      expect(canEditCollection(undefined, makeOrg())).toBe(false);
    });
    it("canEditCollection: true when org.canEditAnyCollection", () => {
      expect(canEditCollection(node(makeCollection("T")), makeOrg())).toBe(true);
    });
    it("canEditCollection: false without org permission or manage", () => {
      expect(
        canEditCollection(
          node(makeCollection("T", { manage: false })),
          makeOrg({ canEditAnyCollection: false }),
        ),
      ).toBe(false);
    });
    it("canDeleteCollection: false without collection", () => {
      expect(canDeleteCollection(undefined, makeOrg())).toBe(false);
    });
    // A collectionId that is not in the tree gives null (ServiceUtils.getTreeNodeObjectFromList).
    it("is false, not a crash, for a null collection (unknown collectionId)", () => {
      expect(canEditCollection(null, makeOrg())).toBe(false);
      expect(canDeleteCollection(null, makeOrg())).toBe(false);
      expect(canViewCollectionInfo(null, makeOrg())).toBe(false);
    });
    it("canDeleteCollection: true when org.canDeleteAnyCollection", () => {
      expect(canDeleteCollection(node(makeCollection("T")), makeOrg())).toBe(true);
    });
    it("canDeleteCollection: false without org permission or manage", () => {
      expect(
        canDeleteCollection(
          node(makeCollection("T", { manage: false })),
          makeOrg({ canDeleteAnyCollection: false }),
        ),
      ).toBe(false);
    });
    it("canViewCollectionInfo: false without collection", () => {
      expect(canViewCollectionInfo(undefined, makeOrg())).toBe(false);
    });
    it("canViewCollectionInfo: true when manage", () => {
      expect(canViewCollectionInfo(node(makeCollection("T")), makeOrg())).toBe(true);
    });
    it("canViewCollectionInfo: true when org.isAdmin", () => {
      expect(
        canViewCollectionInfo(
          node(makeCollection("T", { manage: false })),
          makeOrg({ isAdmin: true } as Partial<Organization>),
        ),
      ).toBe(true);
    });
    it("canViewCollectionInfo: false for unassigned pseudo-collection", () => {
      const col = new CollectionAdminView({
        id: Unassigned as CollectionId,
        organizationId: orgId,
        name: "Unassigned",
      });
      expect(canViewCollectionInfo(node(col), makeOrg())).toBe(false);
    });
    it("canCreateCollection follows org.canCreateNewCollections", () => {
      expect(canCreateCollection(makeOrg({ canCreateNewCollections: true }))).toBe(true);
      expect(canCreateCollection(makeOrg({ canCreateNewCollections: false }))).toBe(false);
    });
    it("canCreateCipher: true for a regular member", () => {
      expect(canCreateCipher(makeOrg())).toBe(true);
    });
    it("canCreateCipher: false for provider user who is not a member", () => {
      expect(canCreateCipher(makeOrg({ isProviderUser: true, isMember: false }))).toBe(false);
    });
    it("canCreateCipher: true for provider user who is also a member", () => {
      expect(canCreateCipher(makeOrg({ isProviderUser: true, isMember: true }))).toBe(true);
    });
    it("canCreateCipher: false when org is suspended", () => {
      expect(canCreateCipher(makeOrg({ enabled: false }))).toBe(false);
    });
  });

  describe("component", () => {
    let dialogs: MockProxy<AngularDialogService>;
    let collectionAdmin: MockProxy<CollectionAdminService>;
    let accounts: ReturnType<typeof mockAccountServiceWith>;
    let router: MockProxy<Router>;
    let vfo1: boolean;

    beforeEach(() => {
      lastHost = undefined;
      vfo1 = false;
      dialogs = mock<AngularDialogService>();
      collectionAdmin = mock<CollectionAdminService>();
      accounts = mockAccountServiceWith(userId);
      router = mock<Router>();
      router.createUrlTree.mockImplementation(
        (_c, extras) => JSON.stringify(extras?.queryParams) as unknown as UrlTree,
      );
      router.serializeUrl.mockImplementation((tree) => `/vault?${tree as unknown as string}`);
    });

    const renderHeader = (props: Partial<VaultHeaderProps> = {}) => {
      const config = { getFeatureFlag$: () => of(vfo1) };
      return renderWithServices(
        <VaultHeader filter={rootFilter} organization={makeOrg()} {...props} />,
        [
          [ConfigService, config],
          [AngularDialogService, dialogs],
          [CollectionAdminService, collectionAdmin],
          [AccountService, accounts],
          [Router, router],
        ],
      );
    };

    const openMenu = () =>
      fireEvent.click(document.querySelector('[aria-label="editCollection"]')!);

    it("renders breadcrumbs as routerLink-style anchors with merged query params", () => {
      const root = makeCollection("Root", { id: "root" as CollectionId });
      const child = makeCollection("Child", { id: "child" as CollectionId });
      renderHeader({
        filter: { organizationId: orgId, collectionId: "child" as CollectionId },
        collection: node(child, node(root)),
      });
      const links = [...document.querySelectorAll("bit-breadcrumbs a")].map((a) => [
        a.textContent?.replace(/\s+/g, " ").trim(),
        a.getAttribute("href"),
      ]);
      expect(links).toEqual([
        [
          "Acme Corp collections",
          '#/vault?{"organizationId":"org-1","collectionId":null,"sharedFolderId":null}',
        ],
        ["Root", '#/vault?{"collectionId":"root","sharedFolderId":null}'],
      ]);
      expect(document.querySelector("bit-breadcrumbs button:not([aria-label])")).toBeNull();
      expect(router.createUrlTree).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParamsHandling: "merge" }),
      );
    });

    it("renders title, icon and the React New menu with the computed inputs", () => {
      renderHeader({ organization: makeOrg({ enabled: false }) });
      expect(screen.getByText("Acme Corp collections")).toBeTruthy();
      expect({
        canCreateCipher: lastHost?.canCreateCipher,
        canCreateCollection: lastHost?.canCreateCollection,
        disabled: lastHost?.disabled,
      }).toEqual({
        canCreateCipher: false,
        canCreateCollection: true,
        disabled: true,
      });
    });

    it("hides the New menu in trash and on Unassigned", () => {
      renderHeader({ filter: { organizationId: orgId, type: "trash" } });
      expect(screen.queryByTestId("new-cipher-menu")).toBeNull();
      renderHeader({ filter: { organizationId: orgId, collectionId: Unassigned } });
      expect(screen.queryByTestId("new-cipher-menu")).toBeNull();
    });

    it("forwards cipherAdded and the add-item dialog", () => {
      const onAddCipher = jest.fn();
      const onOpenAddItemDialog = jest.fn();
      renderHeader({ onAddCipher, onOpenAddItemDialog });
      act(() => lastHost!.onCipherAdded(CipherType.Login));
      act(() => lastHost!.onAddItemDialog());
      expect(onAddCipher).toHaveBeenCalledWith(CipherType.Login);
      expect(onOpenAddItemDialog).toHaveBeenCalled();
    });

    it("breadcrumb links target the org root and ancestors (VFO1 key)", () => {
      vfo1 = true;
      const parent = node(makeCollection("Parent", { id: "p" as CollectionId }));
      renderHeader({
        filter: { organizationId: orgId, collectionId: "c" as CollectionId },
        collection: node(makeCollection("Child", { id: "c" as CollectionId }), parent),
      });
      expect(screen.getByText("Parent").closest("a")?.getAttribute("href")).toBe(
        '#/vault?{"sharedFolderId":"p","collectionId":null}',
      );
      expect(screen.getByText("Acme Corp").closest("a")?.getAttribute("href")).toBe(
        '#/vault?{"organizationId":"org-1","collectionId":null,"sharedFolderId":null}',
      );
    });

    it("collection menu emits edit (info/access) and delete for an editor", () => {
      const onEditCollection = jest.fn();
      const onDeleteCollection = jest.fn();
      renderHeader({
        filter: { organizationId: orgId, collectionId: "col-1" as CollectionId },
        collection: node(makeCollection("Eng")),
        onEditCollection,
        onDeleteCollection,
      });
      openMenu();
      fireEvent.click(screen.getByText("editInfo"));
      openMenu();
      fireEvent.click(screen.getByText("access"));
      openMenu();
      fireEvent.click(screen.getByText("delete"));
      expect(onEditCollection).toHaveBeenNthCalledWith(1, {
        tab: CollectionDialogTabType.Info,
        readonly: false,
      });
      expect(onEditCollection).toHaveBeenNthCalledWith(2, {
        tab: CollectionDialogTabType.Access,
        readonly: false,
      });
      expect(onDeleteCollection).toHaveBeenCalled();
    });

    it("collection menu offers read-only view entries when the user can only view", () => {
      const onEditCollection = jest.fn();
      renderHeader({
        organization: makeOrg({
          canEditAnyCollection: false,
          canDeleteAnyCollection: false,
          isAdmin: true,
        } as Partial<Organization>),
        collection: node(makeCollection("Eng", { manage: false })),
        onEditCollection,
      });
      openMenu();
      expect(screen.queryByText("delete")).toBeNull();
      fireEvent.click(screen.getByText("viewAccess"));
      expect(onEditCollection).toHaveBeenCalledWith({
        tab: CollectionDialogTabType.Access,
        readonly: true,
      });
    });

    it("shows search only for provider users who are not members", () => {
      const onSearchTextChange = jest.fn();
      renderHeader({ onSearchTextChange });
      expect(document.querySelector('input[type="search"]')).toBeNull();
      renderHeader({
        organization: makeOrg({ isProviderUser: true, isMember: false }),
        onSearchTextChange,
      });
      fireEvent.change(document.querySelector('input[type="search"]')!, {
        target: { value: "hello" },
      });
      expect(onSearchTextChange).toHaveBeenCalledWith("hello");
    });

    describe("add collection", () => {
      const freeAtLimit = (canEditSubscription: boolean) =>
        makeOrg({ productTierType: ProductTierType.Free, maxCollections: 2, canEditSubscription });

      const atLimit = () =>
        collectionAdmin.collectionAdminViews$.mockReturnValue(
          of([
            makeCollection("A", { id: "a" as CollectionId }),
            makeCollection("B", { id: "b" as CollectionId }),
          ]),
        );

      const closeWith = (value: unknown) => {
        const closed = new BehaviorSubject<unknown>(value);
        dialogs.openSimpleDialogRef.mockReturnValue({ closed } as unknown as DialogRef<boolean>);
      };

      const add = async () => {
        await act(async () => {
          lastHost!.onCollectionAdded();
          await Promise.resolve();
        });
      };

      it("emits immediately for a non-free org", async () => {
        const onAddCollection = jest.fn();
        renderHeader({ onAddCollection });
        await add();
        expect(onAddCollection).toHaveBeenCalled();
        expect(dialogs.openSimpleDialogRef).not.toHaveBeenCalled();
      });

      it("emits when a free org has room", async () => {
        collectionAdmin.collectionAdminViews$.mockReturnValue(of([makeCollection("A")]));
        const onAddCollection = jest.fn();
        renderHeader({
          organization: makeOrg({ productTierType: ProductTierType.Free, maxCollections: 5 }),
          onAddCollection,
        });
        await add();
        expect(onAddCollection).toHaveBeenCalled();
      });

      it("shows the upgrade dialog and does not emit at the limit", async () => {
        atLimit();
        closeWith(false);
        const onAddCollection = jest.fn();
        const { navigate } = renderHeader({ organization: freeAtLimit(false), onAddCollection });
        await add();
        expect(dialogs.openSimpleDialogRef).toHaveBeenCalledWith({
          title: "upgradeOrganization",
          content: "freeOrgMaxCollectionReachedNoManageBilling:2",
          type: "primary",
          acceptButtonText: "ok",
          cancelButtonText: null,
        });
        expect(onAddCollection).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
      });

      it("uses the shared folder content when VFO1 is on", async () => {
        vfo1 = true;
        atLimit();
        closeWith(false);
        renderHeader({ organization: freeAtLimit(true) });
        await add();
        expect(dialogs.openSimpleDialogRef).toHaveBeenCalledWith(
          expect.objectContaining({
            content: "freeOrgMaxSharedFolderReachedManageBilling:2",
            acceptButtonText: "upgrade",
          }),
        );
      });

      it("navigates to billing when an owner accepts", async () => {
        atLimit();
        closeWith(true);
        const { navigate } = renderHeader({ organization: freeAtLimit(true) });
        await add();
        expect(navigate).toHaveBeenCalledWith(
          ["/organizations", orgId, "billing", "subscription"],
          {
            queryParams: { upgrade: true },
          },
        );
      });
    });
  });
});
