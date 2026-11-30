import { act, fireEvent, screen } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import {
  CollectionTypes,
  CollectionView,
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
import { All } from "@bitwarden/vault";

import { renderWithServices } from "../../../../react/billing/billing-test-utils";
import { CollectionDialogTabType } from "../../../admin-console/organizations/shared/components/collection-dialog";

import { VaultHeader, VaultHeaderProps } from "./vault-header";
import {
  breadcrumbCollections,
  canCreateCipher,
  canDeleteCollection,
  canEditCollection,
  freeOrgUpgradeDialogOptions,
  headerIcon,
  headerTitle,
  isOrganizationSuspended,
  organizationBreadcrumbQueryParams,
  showBreadcrumbs,
  vfo1Icon,
} from "./vault-header-data";

type MenuProps = {
  canCreateCipher?: boolean;
  canCreateCollection?: boolean;
  disabled?: boolean;
  onCipherAdded: (type: CipherType) => void;
  onFolderAdded: () => void;
  onCollectionAdded: () => void;
  onAddItemDialog: () => void;
  coachmark?: { stepId: string };
};
let lastMenu: MenuProps | undefined;
jest.mock("@bitwarden/vault/react/new-item-menu", () => ({
  ...jest.requireActual("@bitwarden/vault/react/new-item-menu"),
  NewCipherMenu: (props: MenuProps) => {
    lastMenu = props;
    return <div data-testid="new-cipher-menu" />;
  },
}));
jest.mock("@bitwarden/vault/react/vault-coachmark", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-coachmark"),
  useCoachmarkAnchor: (stepId: string) => ({ stepId }),
}));
jest.mock("../../../../react/web-header", () => ({
  WebHeader: (props: {
    title: string;
    icon?: string;
    breadcrumbs?: unknown;
    titleSuffix?: unknown;
    children?: unknown;
  }) => (
    <div>
      <h1 data-icon={props.icon ?? ""}>{props.title}</h1>
      <nav>{props.breadcrumbs as never}</nav>
      {props.titleSuffix as never}
      {props.children as never}
    </div>
  ),
}));

const userId = "user-1" as UserId;
const orgId = "org-1" as OrganizationId;
const t = (key: string, ...args: unknown[]) => [key, ...args].join(":");

function makeOrg(overrides: Partial<Organization> = {}): Organization {
  return {
    id: orgId,
    name: "Acme",
    enabled: true,
    isProviderUser: false,
    isMember: true,
    productTierType: ProductTierType.Teams,
    maxCollections: 2,
    canEditSubscription: true,
    ...overrides,
  } as unknown as Organization;
}

function makeCollection(id: string, name: string, overrides: Partial<CollectionView> = {}) {
  const c = new CollectionView({
    id: id as CollectionId,
    organizationId: orgId,
    name,
  });
  Object.assign(c, overrides);
  return c;
}

const node = (c: CollectionView, parent?: TreeNode<CollectionView>) =>
  new TreeNode<CollectionView>(c, parent as TreeNode<CollectionView>);

describe("vault-header-data", () => {
  const org = makeOrg();

  describe("headerTitle", () => {
    it("is empty without a filter", () => {
      expect(headerTitle(t, undefined, [org], undefined)).toBe("");
    });
    it("Unassigned collection", () => {
      expect(headerTitle(t, { collectionId: Unassigned }, [org], undefined)).toBe("unassigned");
    });
    it("collection name", () => {
      const col = node(makeCollection("c1", "Marketing"));
      expect(headerTitle(t, { collectionId: "c1" }, [org], col)).toBe("Marketing");
    });
    it("My vault", () => {
      expect(headerTitle(t, { organizationId: Unassigned }, [org], undefined)).toBe("myVault");
    });
    it("archive", () => {
      expect(headerTitle(t, { type: "archive" }, [org], undefined)).toBe("archiveNoun");
    });
    it("organization vault", () => {
      expect(headerTitle(t, { organizationId: orgId }, [org], undefined)).toBe("Acme vault");
    });
    it("all vaults", () => {
      expect(headerTitle(t, {}, [org], undefined)).toBe("allVaults");
    });
  });

  describe("headerIcon", () => {
    it("none for All / no collection", () => {
      expect(headerIcon({}, undefined)).toBe("");
      expect(headerIcon({ collectionId: All }, undefined)).toBe("");
    });
    it("user icon for the default user collection, shared otherwise", () => {
      const mine = node(
        makeCollection("c1", "Mine", { type: CollectionTypes.DefaultUserCollection }),
      );
      expect(headerIcon({ collectionId: "c1" }, mine)).toBe("bwi-user");
      expect(headerIcon({ collectionId: "c2" }, undefined)).toBe("bwi-collection-shared");
    });
    it("vfo1Icon maps collection icons only when on", () => {
      expect(vfo1Icon("bwi-collection-shared", true)).toBe("bwi-shared-folder");
      expect(vfo1Icon("bwi-collection-shared", false)).toBe("bwi-collection-shared");
      expect(vfo1Icon("bwi-user", true)).toBe("bwi-user");
    });
  });

  it("showBreadcrumbs only for a specific collection", () => {
    expect(showBreadcrumbs(undefined)).toBe(false);
    expect(showBreadcrumbs({})).toBe(false);
    expect(showBreadcrumbs({ collectionId: All })).toBe(false);
    expect(showBreadcrumbs({ collectionId: "c1" })).toBe(true);
  });

  it("breadcrumbCollections lists ancestors from the root, excluding the selected one", () => {
    const root = node(makeCollection("a", "A"));
    const mid = node(makeCollection("b", "B"), root);
    const leaf = node(makeCollection("c", "C"), mid);
    expect(breadcrumbCollections(leaf).map((c) => c.name)).toEqual(["A", "B"]);
    expect(breadcrumbCollections(undefined)).toEqual([]);
  });

  it("organizationBreadcrumbQueryParams swaps the key with VFO1", () => {
    expect(organizationBreadcrumbQueryParams(orgId, false)).toEqual({
      organizationId: orgId,
      vaultId: null,
      collectionId: All,
    });
    expect(organizationBreadcrumbQueryParams(orgId, true)).toEqual({
      vaultId: orgId,
      organizationId: null,
      collectionId: All,
    });
  });

  it("canEdit / canDelete go through the collection with its organization", () => {
    const col = makeCollection("c1", "C");
    col.canEdit = jest.fn().mockReturnValue(true);
    col.canDelete = jest.fn().mockReturnValue(false);
    expect(canEditCollection([org], node(col))).toBe(true);
    expect(canDeleteCollection([org], node(col))).toBe(false);
    expect(col.canEdit).toHaveBeenCalledWith(org);
    expect(canEditCollection([org], undefined)).toBe(false);
    expect(canDeleteCollection([org], null)).toBe(false);
  });

  it("canCreateCipher and suspension", () => {
    expect(canCreateCipher(undefined)).toBe(true);
    expect(canCreateCipher(makeOrg({ enabled: false }))).toBe(false);
    expect(canCreateCipher(makeOrg({ isProviderUser: true, isMember: false }))).toBe(false);
    expect(canCreateCipher(makeOrg({ isProviderUser: true, isMember: true }))).toBe(true);
    expect(isOrganizationSuspended(makeOrg({ enabled: false }))).toBe(true);
    expect(isOrganizationSuspended(undefined)).toBe(false);
  });

  it("freeOrgUpgradeDialogOptions picks keys and buttons", () => {
    const billing = freeOrgUpgradeDialogOptions(t, false, org);
    expect(billing.content).toBe("freeOrgMaxCollectionReachedManageBilling:2");
    expect(billing.acceptButtonText).toBe("upgrade");
    const noBilling = freeOrgUpgradeDialogOptions(t, true, makeOrg({ canEditSubscription: false }));
    expect(noBilling.content).toBe("freeOrgMaxSharedFolderReachedNoManageBilling:2");
    expect(noBilling.acceptButtonText).toBe("ok");
    expect(noBilling.cancelButtonText).toBeNull();
  });
});

describe("VaultHeader", () => {
  const collectionAdmin = mock<CollectionAdminService>();
  const dialogs = mock<AngularDialogService>();
  const createHref = jest.fn((): string => "#/vault?x=1");

  function setup(props: Partial<VaultHeaderProps> = {}) {
    lastMenu = undefined;
    const result = renderWithServices(
      <VaultHeader filter={{}} {...props} />,
      [
        [ConfigService, { getFeatureFlag$: () => of(false) }],
        [AccountService, mockAccountServiceWith(userId)],
        [CollectionAdminService, collectionAdmin],
        [AngularDialogService, dialogs],
      ],
      {},
      {},
      { createHref },
    );
    return result;
  }

  beforeEach(() => jest.clearAllMocks());

  it("renders the title, spinner and the New menu", () => {
    setup({ filter: {}, loading: true });
    expect(document.querySelector("h1")?.textContent).toBe("allVaults");
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    expect(screen.getByTestId("new-cipher-menu")).toBeTruthy();
    expect(lastMenu?.canCreateCipher).toBe(true);
    // Angular's <vault-new-cipher-menu> enables the addItem coachmark by default.
    expect(lastMenu?.coachmark).toEqual({ stepId: "addItem" });
  });

  it("hides the New menu in trash", () => {
    setup({ filter: { type: "trash" } });
    expect(screen.queryByTestId("new-cipher-menu")).toBeNull();
  });

  it("disables New for a suspended organization", () => {
    setup({ filter: { organizationId: orgId }, organizations: [makeOrg({ enabled: false })] });
    expect(lastMenu?.disabled).toBe(true);
    expect(lastMenu?.canCreateCipher).toBe(false);
  });

  it("renders org and ancestor breadcrumbs as merged links", () => {
    const root = node(makeCollection("a", "Parent"));
    const leaf = node(makeCollection("b", "Child"), root);
    setup({ filter: { collectionId: "b" }, organizations: [makeOrg()], collection: leaf });
    const links = Array.from(document.querySelectorAll("nav a"));
    expect(links.map((l) => l.textContent?.trim())).toEqual(["Acme vault", "Parent"]);
    expect(links[0].getAttribute("href")).toBe("#/vault?x=1");
    expect(createHref).toHaveBeenCalledWith([], {
      queryParams: { organizationId: orgId, vaultId: null, collectionId: All },
      queryParamsHandling: "merge",
    });
  });

  it("collection menu emits edit tabs and delete", async () => {
    const col = makeCollection("b", "Child");
    col.canEdit = () => true;
    col.canDelete = () => true;
    const onEditCollection = jest.fn();
    const onDeleteCollection = jest.fn();
    setup({
      filter: { collectionId: "b" },
      organizations: [makeOrg()],
      collection: node(col),
      onEditCollection,
      onDeleteCollection,
    });
    const open = () => fireEvent.click(screen.getByLabelText("editCollection"));
    open();
    fireEvent.click(await screen.findByText("access"));
    expect(onEditCollection).toHaveBeenCalledWith({ tab: CollectionDialogTabType.Access });
    open();
    fireEvent.click(await screen.findByText("delete"));
    expect(onDeleteCollection).toHaveBeenCalled();
  });

  it("no collection menu without permissions", () => {
    const col = makeCollection("b", "Child");
    col.canEdit = () => false;
    col.canDelete = () => false;
    setup({ filter: { collectionId: "b" }, organizations: [makeOrg()], collection: node(col) });
    expect(screen.queryByLabelText("editCollection")).toBeNull();
  });

  it("forwards add cipher, folder and item dialog", () => {
    const onAddCipher = jest.fn();
    const onAddFolder = jest.fn();
    const onOpenAddItemDialog = jest.fn();
    setup({ onAddCipher, onAddFolder, onOpenAddItemDialog });
    lastMenu!.onCipherAdded(CipherType.Card);
    lastMenu!.onFolderAdded();
    lastMenu!.onAddItemDialog();
    expect(onAddCipher).toHaveBeenCalledWith(CipherType.Card);
    expect(onAddFolder).toHaveBeenCalled();
    expect(onOpenAddItemDialog).toHaveBeenCalled();
  });

  it("adds a collection when not at the free org limit", async () => {
    const onAddCollection = jest.fn();
    setup({ organizations: [makeOrg(), makeOrg({ id: "org-2" })], onAddCollection });
    await act(async () => lastMenu!.onCollectionAdded());
    expect(onAddCollection).toHaveBeenCalled();
    expect(collectionAdmin.collectionAdminViews$).not.toHaveBeenCalled();
  });

  it("shows the upgrade dialog at the free org limit and navigates on accept", async () => {
    const free = makeOrg({ productTierType: ProductTierType.Free, maxCollections: 1 });
    collectionAdmin.collectionAdminViews$.mockReturnValue(of([{}] as never));
    dialogs.openSimpleDialogRef.mockReturnValue({ closed: of(true) } as unknown as DialogRef);
    const onAddCollection = jest.fn();
    const { navigate } = setup({ organizations: [free], onAddCollection });
    await act(async () => lastMenu!.onCollectionAdded());
    expect(onAddCollection).not.toHaveBeenCalled();
    expect(dialogs.openSimpleDialogRef).toHaveBeenCalledWith(
      expect.objectContaining({ title: "upgradeOrganization" }),
    );
    expect(navigate).toHaveBeenCalledWith(["/organizations", orgId, "billing", "subscription"], {
      queryParams: { upgrade: true },
    });
  });
});
