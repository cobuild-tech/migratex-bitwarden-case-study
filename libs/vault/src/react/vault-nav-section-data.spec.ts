import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { VaultNavItemType, VaultsNavViewModel } from "../models/vault-nav-view-model";

import {
  coachmarkExpands,
  coachmarkTargets,
  coachmarkVaultId,
  currentPageRoute,
  exactMatchRoutes,
  navQueryParamsHandling,
  pinnedFolderRoutes,
  vaultNavLayout,
  vaultNavRoutes,
} from "./vault-nav-section-data";

const personal = {
  id: "user",
  label: "My vault",
  icon: "bwi-user" as const,
  type: VaultNavItemType.Personal,
  enabled: true,
};
const orgA = {
  id: "org-a",
  label: "Acme",
  icon: "bwi-business" as const,
  type: VaultNavItemType.Organization,
  enabled: true,
};
const orgB = { ...orgA, id: "org-b", label: "Family", type: VaultNavItemType.Family };

const nav = (
  vaults: VaultsNavViewModel["vaults"],
  organizationDataOwnership = false,
): VaultsNavViewModel => ({ vaults, organizationDataOwnership });

describe("vaultNavRoutes", () => {
  it("routes personal to My vault and organizations to their own vault", () => {
    const routes = vaultNavRoutes(nav([personal, orgA]));
    expect(routes.allItems).toEqual(["/vault"]);
    expect(routes.vaults.get("user")).toEqual(["/vault", "my-vault"]);
    expect(routes.vaults.get("org-a")).toEqual(["/vault", "org-a"]);
  });

  it("gives shared folders to organizations only", () => {
    const routes = vaultNavRoutes(nav([personal, orgA, orgB]));
    expect([...routes.sharedFolders.keys()]).toEqual(["org-a", "org-b"]);
    expect(routes.sharedFolders.get("org-a")).toEqual(["/vault", "org-a", "shared-folders"]);
  });

  it("gives My items only to organizations with a default user collection", () => {
    const routes = vaultNavRoutes(
      nav([{ ...orgA, defaultUserCollectionId: "c" as CollectionId }, orgB], true),
    );
    expect([...routes.myItems.keys()]).toEqual(["org-a"]);
    expect(routes.myItems.get("org-a")).toEqual(["/vault", "org-a", "my-items"]);
  });

  it("is empty before the view model loads", () => {
    const routes = vaultNavRoutes(undefined);
    expect(routes.vaults.size + routes.sharedFolders.size + routes.myItems.size).toBe(0);
  });
});

describe("current page", () => {
  const routes = vaultNavRoutes(nav([personal, orgA]));
  const list = exactMatchRoutes(routes);

  it("lists All items, vaults, shared folders, then My items", () => {
    expect(list).toEqual([
      ["/vault"],
      ["/vault", "my-vault"],
      ["/vault", "org-a"],
      ["/vault", "org-a", "shared-folders"],
    ]);
  });

  it("picks the first active route, by reference", () => {
    const current = currentPageRoute(list, [false, false, true, false]);
    expect(current).toBe(routes.vaults.get("org-a"));
    expect(navQueryParamsHandling(routes.vaults.get("org-a"), current)).toBe("preserve");
    expect(navQueryParamsHandling(["/vault", "org-a"], current)).toBeUndefined();
    expect(navQueryParamsHandling(routes.allItems, current)).toBeUndefined();
  });

  it("has no current page when nothing matches exactly", () => {
    expect(currentPageRoute(list, [false, false, false, false])).toBeUndefined();
    expect(navQueryParamsHandling(undefined, undefined)).toBeUndefined();
  });
});

describe("vaultNavLayout", () => {
  it.each([
    ["personalOnly", nav([personal])],
    ["vaultsSection", nav([personal, orgA])],
    ["ownershipGroups", nav([orgA], true)],
  ])("is %s", (layout, model) => {
    expect(vaultNavLayout(model)).toBe(layout);
  });
});

describe("coachmark", () => {
  const model = nav([personal, orgA, orgB]);

  it("targets the first organization", () => {
    expect(coachmarkVaultId(model)).toBe("org-a");
    expect(coachmarkVaultId(nav([personal]))).toBeUndefined();
  });

  it("anchors on either Shared folders step, for the target only", () => {
    expect(coachmarkTargets("shareWithCollections", "org-a", "org-a")).toBe(true);
    expect(coachmarkTargets("sharedFolders", "org-a", "org-a")).toBe(true);
    expect(coachmarkTargets("sharedFolders", "org-b", "org-a")).toBe(false);
    expect(coachmarkTargets("vaultList", "org-a", "org-a")).toBe(false);
    expect(coachmarkTargets(null, "org-a", "org-a")).toBe(false);
  });

  it("expands the target for any running step", () => {
    expect(coachmarkExpands("vaultList", "org-a", "org-a")).toBe(true);
    expect(coachmarkExpands("vaultList", "org-b", "org-a")).toBe(false);
    expect(coachmarkExpands(null, "org-a", "org-a")).toBe(false);
  });
});

describe("pinnedFolderRoutes", () => {
  it("routes every folder at any depth to its drill-in", () => {
    const routes = pinnedFolderRoutes("org-a" as OrganizationId, [
      {
        id: "p" as CollectionId,
        name: "P",
        children: [{ id: "c" as CollectionId, name: "C", children: [] }],
      },
    ]);
    expect([...routes.entries()]).toEqual([
      ["p", ["/vault", "org-a", "shared-folders", "p"]],
      ["c", ["/vault", "org-a", "shared-folders", "c"]],
    ]);
  });
});
