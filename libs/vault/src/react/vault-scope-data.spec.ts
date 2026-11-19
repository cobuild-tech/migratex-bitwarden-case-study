import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { VaultNavItemType, VaultsNavViewModel } from "../models/vault-nav-view-model";
import { VaultScopeType } from "../models/vault-scope";
import { MY_ITEMS_ROUTE_DATA } from "../routing/scoped-collection";

import { collectionSegmentOf, vaultScopeState } from "./vault-scope-data";

const ORG = "11111111-1111-4111-8111-111111111111" as OrganizationId;
const COLLECTION = "22222222-2222-4222-8222-222222222222" as CollectionId;
const MY_ITEMS_ID = "33333333-3333-4333-8333-333333333333" as CollectionId;

function nav(vaults: Partial<VaultsNavViewModel["vaults"][number]>[]): VaultsNavViewModel {
  return {
    vaults: vaults.map((v) => ({ label: "", icon: "bwi-vault", enabled: true, ...v })),
    organizationDataOwnership: false,
  } as VaultsNavViewModel;
}

const personalAndOrg = nav([
  { id: "user", type: VaultNavItemType.Personal },
  { id: ORG, type: VaultNavItemType.Organization, defaultUserCollectionId: MY_ITEMS_ID },
]);

describe("collectionSegmentOf", () => {
  it("reads :collectionId first, then route data, else null", () => {
    expect(collectionSegmentOf({ params: { collectionId: COLLECTION } })).toBe(COLLECTION);
    expect(collectionSegmentOf({ params: {}, data: MY_ITEMS_ROUTE_DATA })).toBe("my-items");
    expect(
      collectionSegmentOf({ params: { collectionId: COLLECTION }, data: MY_ITEMS_ROUTE_DATA }),
    ).toBe(COLLECTION);
    expect(collectionSegmentOf({ params: {} })).toBeNull();
  });
});

describe("vaultScopeState", () => {
  it("is All items on the unscoped vault", () => {
    const state = vaultScopeState({ params: {} }, personalAndOrg);
    expect(state.scope).toEqual({ type: VaultScopeType.AllItems });
    expect(state.filterScopeKey).toBe("allItems");
    expect(state.collectionSelected).toBe(false);
    expect(state.vaultId).toBeNull();
  });

  it("resolves All items to My vault for a personal-only account, but keys the filter by the URL", () => {
    const state = vaultScopeState(
      { params: {} },
      nav([{ id: "u", type: VaultNavItemType.Personal }]),
    );
    expect(state.scope).toEqual({ type: VaultScopeType.MyVault });
    expect(state.parsedScope).toEqual({ type: VaultScopeType.AllItems });
    expect(state.filterScopeKey).toBe("allItems");
  });

  it("names an organization vault", () => {
    const state = vaultScopeState({ params: { vaultId: ORG } }, personalAndOrg);
    expect(state.scope).toEqual({ type: VaultScopeType.Organization, organizationId: ORG });
    expect(state.filterScopeKey).toBe(ORG);
  });

  it("drills into a shared folder", () => {
    const state = vaultScopeState(
      { params: { vaultId: ORG, collectionId: COLLECTION } },
      personalAndOrg,
    );
    expect(state.scope).toEqual({
      type: VaultScopeType.Organization,
      organizationId: ORG,
      collectionId: COLLECTION,
    });
    expect(state.collectionSelected).toBe(true);
    expect(state.filterScopeKey).toBe(`${ORG}/${COLLECTION}`);
  });

  it("trades My items for its id once the nav loads, and keeps the sentinel before", () => {
    const route = { params: { vaultId: ORG }, data: MY_ITEMS_ROUTE_DATA };

    expect(vaultScopeState(route, undefined).scope).toEqual({
      type: VaultScopeType.Organization,
      organizationId: ORG,
      collectionId: "my-items",
    });
    const loaded = vaultScopeState(route, personalAndOrg);
    expect(loaded.scope).toEqual({
      type: VaultScopeType.Organization,
      organizationId: ORG,
      collectionId: MY_ITEMS_ID,
    });
    expect(loaded.collectionSelected).toBe(false);
    expect(loaded.filterScopeKey).toBe(`${ORG}/my-items`);
  });

  it("falls back to All items for a segment that names no vault", () => {
    const state = vaultScopeState({ params: { vaultId: "nope" } }, personalAndOrg);
    expect(state.scope).toEqual({ type: VaultScopeType.AllItems });
    expect(state.parsedScope).toEqual({ type: VaultScopeType.AllItems });
  });

  it("reads named segments", () => {
    expect(vaultScopeState({ params: { vaultId: "trash" } }, personalAndOrg).scope.type).toBe(
      VaultScopeType.Trash,
    );
    expect(vaultScopeState({ params: { vaultId: "my-vault" } }, personalAndOrg).scope.type).toBe(
      VaultScopeType.MyVault,
    );
  });
});
