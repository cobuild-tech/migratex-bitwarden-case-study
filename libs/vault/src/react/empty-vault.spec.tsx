import { fireEvent } from "@testing-library/react";

import { OrganizationId } from "@bitwarden/common/types/guid";

import { VaultScope, VaultScopeType } from "../models/vault-scope";

import { EMPTY_VAULT_STATE, emptyVaultState, EmptyVaultInputs } from "./empty-vault-data";
import { EmptyVault, EmptyVaultProps } from "./empty-vault";
import { buttonNamed, renderWithServices } from "./spec-kit";

const org = "org-1" as OrganizationId;
const myItemsId = "aaaa1111-bbbb-4ccc-8ddd-eeee11112222";
const orgScope = (collectionId?: string): VaultScope =>
  ({ type: VaultScopeType.Organization, organizationId: org, collectionId }) as VaultScope;

function renderEmpty(props: Partial<EmptyVaultProps> = {}) {
  const onClearSearch = jest.fn();
  const onClearFilters = jest.fn();
  const result = renderWithServices(
    <EmptyVault
      hasItems={false}
      onClearSearch={onClearSearch}
      onClearFilters={onClearFilters}
      addItem={<button type="button">Add item</button>}
      {...props}
    />,
  );
  return { ...result, onClearSearch, onClearFilters, text: () => result.container.textContent };
}

describe("emptyVaultState", () => {
  const state = (inputs: Partial<EmptyVaultInputs>) =>
    emptyVaultState({ hasItems: false, ...inputs });

  it.each<[string, Partial<EmptyVaultInputs>, string | null]>([
    ["no scope, items, no filters", { hasItems: true }, null],
    ["no scope, empty", {}, null],
    ["My vault", { scope: { type: VaultScopeType.MyVault } }, EMPTY_VAULT_STATE.emptyPersonalVault],
    [
      "all items, multiple vaults",
      { scope: { type: VaultScopeType.AllItems }, hasMultipleVaults: true },
      EMPTY_VAULT_STATE.emptyMultipleVaults,
    ],
    [
      "all items, one org vault",
      { scope: { type: VaultScopeType.AllItems }, organizationName: "Acme" },
      EMPTY_VAULT_STATE.emptyOrgVault,
    ],
    ["all items, no org name", { scope: { type: VaultScopeType.AllItems } }, null],
    [
      "organization",
      { scope: orgScope(), organizationName: "Acme" },
      EMPTY_VAULT_STATE.emptyOrgVault,
    ],
    [
      "My items beats shared folder",
      { scope: orgScope(myItemsId), defaultCollectionId: myItemsId, sharedFolderName: "Eng" },
      EMPTY_VAULT_STATE.emptyMyItems,
    ],
    [
      "shared folder",
      { scope: orgScope(), sharedFolderName: "Eng" },
      EMPTY_VAULT_STATE.emptySharedFolder,
    ],
    [
      "trash ignores org/multi",
      { scope: { type: VaultScopeType.Trash }, organizationName: "Acme", hasMultipleVaults: true },
      EMPTY_VAULT_STATE.emptyTrash,
    ],
    [
      "archive ignores org/multi",
      {
        scope: { type: VaultScopeType.Archive },
        organizationName: "Acme",
        hasMultipleVaults: true,
      },
      EMPTY_VAULT_STATE.emptyArchive,
    ],
    [
      "search",
      { hasItems: true, filterValues: { search: "x" } },
      EMPTY_VAULT_STATE.noSearchMatches,
    ],
    [
      "filters beat My vault",
      {
        hasItems: true,
        filterValues: { favorites: true },
        scope: { type: VaultScopeType.MyVault },
      },
      EMPTY_VAULT_STATE.noFilterMatches,
    ],
  ])("%s", (_name, inputs, expected) => {
    expect(state(inputs)).toBe(expected);
  });
});

describe("EmptyVault", () => {
  it("renders nothing when the vault has items and no filter is active", () => {
    expect(renderEmpty({ hasItems: true }).text()).toBe("");
  });

  it("My vault: title and description", () => {
    const { text } = renderEmpty({ scope: { type: VaultScopeType.MyVault } });
    expect(text()).toContain("noItemsInMyVault");
    expect(text()).toContain("emptyVaultsDescription");
  });

  it("multiple vaults: title and description", () => {
    const { text } = renderEmpty({
      scope: { type: VaultScopeType.AllItems },
      hasMultipleVaults: true,
    });
    expect(text()).toContain("noItemsInVaults");
    expect(text()).toContain("emptyVaultsDescription");
  });

  it("organization vault: title with the org name", () => {
    const { text } = renderEmpty({ scope: orgScope(), organizationName: "Acme Corp" });
    expect(text()).toContain("noItemsInOrganizationVault:Acme Corp");
    expect(text()).toContain("emptyVaultsDescription");
  });

  it("My items: title and description with the org name", () => {
    const { text } = renderEmpty({
      scope: orgScope(myItemsId),
      organizationName: "Acme Corp",
      defaultCollectionId: myItemsId,
      sharedFolderName: "Engineering",
    });
    expect(text()).toContain("emptyMyItems");
    expect(text()).toContain("emptyMyItemsDescription:Acme Corp");
    expect(text()).not.toContain("noItemsInSharedFolder");
  });

  it("shared folder: folder name in title, org name in description", () => {
    const { text } = renderEmpty({
      scope: orgScope(),
      organizationName: "Acme Corp",
      sharedFolderName: "Engineering",
    });
    expect(text()).toContain("noItemsInSharedFolder:Engineering");
    expect(text()).toContain("emptySharedFolderDescription:Acme Corp");
    expect(text()).not.toContain("noItemsInOrganizationVault");
  });

  it("trash and archive", () => {
    expect(renderEmpty({ scope: { type: VaultScopeType.Trash } }).text()).toContain(
      "noItemsInTrashDescription",
    );
    expect(renderEmpty({ scope: { type: VaultScopeType.Archive } }).text()).toContain(
      "noItemsInArchiveDesc",
    );
  });

  it("no search matches: shows the term, Clear search calls back", () => {
    const r = renderEmpty({ hasItems: true, filterValues: { search: "example search" } });
    expect(r.text()).toContain("noItemsMatchSearchTerm:example search");
    fireEvent.click(buttonNamed("clearSearch"));
    expect(r.onClearSearch).toHaveBeenCalledTimes(1);
  });

  it("no filter matches: Clear all calls back", () => {
    const r = renderEmpty({ hasItems: true, filterValues: { favorites: true } });
    expect(r.text()).toContain("noItemsMatchSelectedFilters");
    fireEvent.click(buttonNamed("clearAll"));
    expect(r.onClearFilters).toHaveBeenCalledTimes(1);
  });

  describe("add-item slot", () => {
    it.each<[string, Partial<EmptyVaultProps>]>([
      ["My vault", { scope: { type: VaultScopeType.MyVault } }],
      ["an organization vault", { scope: orgScope(), organizationName: "Acme" }],
      ["multiple vaults", { scope: { type: VaultScopeType.AllItems }, hasMultipleVaults: true }],
      ["a shared folder", { scope: orgScope(), organizationName: "Acme", sharedFolderName: "Eng" }],
      [
        "My items",
        { scope: orgScope(myItemsId), organizationName: "Acme", defaultCollectionId: myItemsId },
      ],
    ])("is shown for %s", (_name, props) => {
      renderEmpty(props);
      expect(buttonNamed("Add item")).toBeTruthy();
    });

    it.each<[string, Partial<EmptyVaultProps>]>([
      ["no scope", {}],
      ["search", { hasItems: true, filterValues: { search: "x" } }],
      ["filters", { hasItems: true, filterValues: { favorites: true } }],
      ["trash", { scope: { type: VaultScopeType.Trash } }],
      ["archive", { scope: { type: VaultScopeType.Archive } }],
    ])("is hidden for %s", (_name, props) => {
      const { container } = renderEmpty(props);
      expect(container.textContent).not.toContain("Add item");
    });
  });
});
