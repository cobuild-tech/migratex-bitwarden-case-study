import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { VaultNavItemType, VaultsNavViewModel } from "../models/vault-nav-view-model";
import { VaultScopeType } from "../models/vault-scope";

import { vaultBreadcrumbs } from "./vault-breadcrumbs-data";

const organizationId = "org-1" as OrganizationId;
const engineeringId = "col-engineering" as CollectionId;
const backendId = "col-backend" as CollectionId;
const apiId = "col-api" as CollectionId;

const buildCollection = (id: CollectionId, name: string) =>
  new CollectionView({ id, organizationId, name });

const nav: VaultsNavViewModel = {
  vaults: [
    {
      id: organizationId,
      label: "Acme corporation",
      icon: "bwi-business",
      type: VaultNavItemType.Organization,
      enabled: true,
    },
  ],
  organizationDataOwnership: true,
};
const t = (key: string) => key;

describe("vaultBreadcrumbs", () => {
  it("links the organization root crumb back to the organization vault", () => {
    const model = vaultBreadcrumbs(
      { type: VaultScopeType.Organization, organizationId, collectionId: engineeringId },
      nav,
      [buildCollection(engineeringId, "Engineering")],
      t,
    );
    expect(model.orgRootRoute).toEqual(["/vault", organizationId]);
    expect(model.orgNavItem?.label).toBe("Acme corporation");
    expect(model.orgTile).toBeDefined();
  });

  it("trails nothing for a scope that names no shared folder", () => {
    expect(
      vaultBreadcrumbs({ type: VaultScopeType.Organization, organizationId }, nav, [], t).trail,
    ).toEqual([]);
  });

  it("trails a shared folder through its ancestors to the folder in view", () => {
    const model = vaultBreadcrumbs(
      { type: VaultScopeType.Organization, organizationId, collectionId: backendId },
      nav,
      [
        buildCollection(engineeringId, "Engineering"),
        buildCollection(backendId, "Engineering/Backend"),
      ],
      t,
    );
    expect(model.trail).toEqual([
      {
        key: "shared-folders",
        icon: "bwi-shared-folder",
        label: "sharedFolders",
        route: ["/vault", organizationId, "shared-folders"],
      },
      {
        key: engineeringId,
        icon: "bwi-shared-folder",
        label: "Engineering",
        route: ["/vault", organizationId, "shared-folders", engineeringId],
      },
      {
        key: "shared-folder",
        icon: "bwi-shared-folder",
        label: "Backend",
        route: [],
        queryParamsHandling: "preserve",
      },
    ]);
  });

  it("labels crumbs by their own names when an ancestor's parent is missing", () => {
    const model = vaultBreadcrumbs(
      { type: VaultScopeType.Organization, organizationId, collectionId: apiId },
      nav,
      [
        buildCollection(backendId, "Engineering/Backend"),
        buildCollection(apiId, "Engineering/Backend/API"),
      ],
      t,
    );
    expect(model.trail.map((c) => c.label)).toEqual(["sharedFolders", "Backend", "API"]);
  });

  it("ignores another organization's collections", () => {
    const other = new CollectionView({
      id: backendId,
      organizationId: "org-2" as OrganizationId,
      name: "Backend",
    });
    expect(
      vaultBreadcrumbs(
        { type: VaultScopeType.Organization, organizationId, collectionId: backendId },
        nav,
        [other],
        t,
      ).trail,
    ).toEqual([]);
  });
});
