import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { SharedFolderPermission } from "../components/shared-folders/shared-folder-permission";
import { SharedFolderRow } from "../components/shared-folders/shared-folder-rows";
import { VaultScope, VaultScopeType } from "../models/vault-scope";

import {
  cardGridColumns,
  cardGridCountSegments,
  CARD_GRID_COUNT_TOKEN,
  compareSharedFolderPermissions,
  emptyFoldersProperties,
  emptyFoldersState,
  hasActiveSharedFolderChips,
  matchesFolderSearch,
  matchesSharedFolderFilters,
  nestedSharedFolderLabel,
  normalizeSharedFoldersFilterValues,
  reconciledSelection,
  sharedFolderCardGrid,
  sharedFolderPermissionOptions,
  sharedFolderRowCommands,
  sharedFoldersBulkState,
  sharedFoldersEmptyState,
  vaultOrganizationId,
} from "./shared-folders-data";

const ORG = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa" as OrganizationId;
const t = (key: string, ...args: Array<string | number | undefined>) => {
  const values = args.filter((a) => a !== undefined);
  return values.length ? `${key}:${values.join(",")}` : key;
};

function row(overrides: Partial<SharedFolderRow> = {}): SharedFolderRow {
  const id = (overrides.id ?? "c1") as CollectionId;
  return {
    id,
    organizationId: ORG,
    name: "Engineering",
    permissions: SharedFolderPermission.Edit,
    items: 0,
    nestedSharedFolders: 0,
    canEdit: true,
    canDelete: true,
    collection: { id } as CollectionView,
    ...overrides,
  } as SharedFolderRow;
}

describe("shared folders data", () => {
  it("reads an organization from the :vaultId segment, and nothing otherwise", () => {
    expect(vaultOrganizationId(ORG)).toBe(ORG);
    expect(vaultOrganizationId("not-a-guid")).toBeUndefined();
    expect(vaultOrganizationId(undefined)).toBeUndefined();
  });

  describe("filtering", () => {
    const none = new Set<string>();
    it("matches everything when the search is empty", () => {
      expect(matchesSharedFolderFilters(row(), {}, none)).toBe(true);
      expect(matchesSharedFolderFilters(row(), { search: "  " }, none)).toBe(true);
    });
    it("matches on a case-insensitive substring of the name", () => {
      expect(matchesSharedFolderFilters(row(), { search: "GINEER" }, none)).toBe(true);
      expect(matchesSharedFolderFilters(row(), { search: "sales" }, none)).toBe(false);
    });
    it("does not match on the permission or the item count", () => {
      expect(matchesSharedFolderFilters(row({ items: 7 }), { search: "7" }, none)).toBe(false);
      expect(matchesSharedFolderFilters(row(), { search: "edit" }, none)).toBe(false);
    });
    it("matches any chosen permission; [] is unfiltered", () => {
      const values = { permissions: [SharedFolderPermission.View, SharedFolderPermission.Edit] };
      expect(matchesSharedFolderFilters(row(), values, none)).toBe(true);
      expect(
        matchesSharedFolderFilters(
          row({ permissions: SharedFolderPermission.Manage }),
          values,
          none,
        ),
      ).toBe(false);
      expect(matchesSharedFolderFilters(row(), { permissions: [] }, none)).toBe(true);
    });
    it("keeps only pinned rows while Pinned is on; unset matches every row", () => {
      expect(matchesSharedFolderFilters(row(), { pinned: true }, none)).toBe(false);
      expect(matchesSharedFolderFilters(row(), { pinned: true }, new Set(["c1"]))).toBe(true);
      expect(matchesSharedFolderFilters(row(), { pinned: undefined }, none)).toBe(true);
    });
    it("intersects the search, the permissions and Pinned", () => {
      const pinned = new Set(["c1"]);
      expect(
        matchesSharedFolderFilters(
          row(),
          { search: "eng", permissions: [SharedFolderPermission.Edit], pinned: true },
          pinned,
        ),
      ).toBe(true);
      expect(
        matchesSharedFolderFilters(
          row(),
          { search: "x", permissions: [SharedFolderPermission.Edit], pinned: true },
          pinned,
        ),
      ).toBe(false);
    });
    it("normalizes URL-restored values", () => {
      expect(
        normalizeSharedFoldersFilterValues({ permissions: "edit", pinned: "true", search: "a" }),
      ).toEqual({ permissions: ["edit"], pinned: true, search: "a" });
      expect(normalizeSharedFoldersFilterValues({ permissions: ["bogus", "view"] })).toEqual({
        permissions: ["view"],
      });
      expect(normalizeSharedFoldersFilterValues({ pinned: false })).toEqual({ pinned: undefined });
    });
  });

  it("offers each permission the rows carry, in display order", () => {
    expect(
      sharedFolderPermissionOptions([
        row({ permissions: SharedFolderPermission.Manage }),
        row({ permissions: SharedFolderPermission.ViewExceptPass }),
        row({ permissions: SharedFolderPermission.Manage }),
      ]),
    ).toEqual([SharedFolderPermission.ViewExceptPass, SharedFolderPermission.Manage]);
  });

  it("sorts permissions by display order rather than by label", () => {
    const sorted = [
      row({ permissions: SharedFolderPermission.Manage }),
      row({ permissions: SharedFolderPermission.View }),
      row({ permissions: SharedFolderPermission.EditExceptPass }),
    ].sort(compareSharedFolderPermissions);
    expect(sorted.map((r) => r.permissions)).toEqual(["view", "editExceptPass", "manage"]);
  });

  it("counts Pinned and permissions, not search, as active chips", () => {
    expect(hasActiveSharedFolderChips({ search: "x" })).toBe(false);
    expect(hasActiveSharedFolderChips({ permissions: [] })).toBe(false);
    expect(hasActiveSharedFolderChips({ permissions: ["view"] })).toBe(true);
    expect(hasActiveSharedFolderChips({ pinned: true })).toBe(true);
  });

  it("switches the empty-state copy once there are rows to filter", () => {
    expect(sharedFoldersEmptyState(false).titleKey).toBe("noSharedFoldersAdded");
    expect(sharedFoldersEmptyState(false).descriptionKey).toBe("noSharedFoldersAddedDescription");
    expect(sharedFoldersEmptyState(true).titleKey).toBe("noMatchingItems");
    expect(sharedFoldersEmptyState(true).descriptionKey).toBe("clearFiltersOrTryAnother");
  });

  describe("bulk state", () => {
    const base = { selected: [], hasBulkEditAccessDialog: true, hasBulkDeleteDialog: true };
    it("leaves selection off for a client with neither bulk dialog", () => {
      expect(
        sharedFoldersBulkState({
          rows: [row()],
          selected: [],
          hasBulkEditAccessDialog: false,
          hasBulkDeleteDialog: false,
        }).selectionOn,
      ).toBe(false);
    });
    it("leaves selection off when no listed folder allows either action", () => {
      expect(
        sharedFoldersBulkState({ ...base, rows: [row({ canEdit: false, canDelete: false })] })
          .selectionOn,
      ).toBe(false);
    });
    it("drops Delete for a client with no bulk delete dialog", () => {
      const state = sharedFoldersBulkState({ ...base, rows: [row()], hasBulkDeleteDialog: false });
      expect(state).toMatchObject({ showEditAccess: true, showDelete: false, selectionOn: true });
    });
    it("disables each action once the selection includes a folder it can't act on", () => {
      const state = sharedFoldersBulkState({
        ...base,
        rows: [row(), row({ id: "c2" as CollectionId, canEdit: false })],
        selected: [row({ canDelete: false }), row({ id: "c2" as CollectionId, canEdit: false })],
      });
      expect(state.editAccessDisabled).toBe(true);
      expect(state.deleteDisabled).toBe(true);
    });
  });

  it("links a folder's name to its organization vault, drilled into it", () => {
    expect(sharedFolderRowCommands(row())).toEqual(["/vault", ORG, "shared-folders", "c1"]);
  });

  describe("reconciledSelection", () => {
    it("does nothing while nothing is selected or the objects are the same", () => {
      const a = row();
      expect(reconciledSelection([], [a])).toBeNull();
      expect(reconciledSelection([a], [a])).toBeNull();
    });
    it("re-points at rebuilt rows by id and drops vanished ones", () => {
      const a = row();
      const b = row({ id: "c2" as CollectionId });
      const rebuilt = row();
      expect(reconciledSelection([a, b], [rebuilt])).toEqual([rebuilt]);
      expect(reconciledSelection([a], [])).toEqual([]);
    });
  });

  describe("card grid", () => {
    const parent = "11111111-1111-4111-8111-111111111111";
    const collections = [
      new CollectionView({ id: parent as CollectionId, organizationId: ORG, name: "Eng" }),
      new CollectionView({ id: "c-a" as CollectionId, organizationId: ORG, name: "Eng/API" }),
      new CollectionView({ id: "c-b" as CollectionId, organizationId: ORG, name: "Eng/Web" }),
      new CollectionView({ id: "c-c" as CollectionId, organizationId: ORG, name: "Eng/Web/UI" }),
    ];
    const scope = (collectionId?: string): VaultScope =>
      ({ type: VaultScopeType.Organization, organizationId: ORG, collectionId }) as VaultScope;

    it("shows only the direct children, each with its nested count and own name", () => {
      const grid = sharedFolderCardGrid(collections, scope(parent));
      expect(grid.parentName).toBe("Eng");
      expect(grid.cards.map((c) => [c.name, c.nestedSharedFolders])).toEqual([
        ["API", 0],
        ["Web", 1],
      ]);
    });
    it("replaces the folder segment rather than nesting under it", () => {
      const [card] = sharedFolderCardGrid(collections, scope(parent)).cards;
      expect(card.commands).toEqual(["/vault", ORG, "shared-folders", "c-a"]);
    });
    it("renders nothing until the scope drills into a folder it holds", () => {
      expect(sharedFolderCardGrid(collections, scope()).cards).toEqual([]);
      expect(sharedFolderCardGrid(collections, { type: VaultScopeType.AllItems }).cards).toEqual(
        [],
      );
      expect(sharedFolderCardGrid(collections, scope("missing")).cards).toEqual([]);
    });
    it("caps the column count at three and never goes below one", () => {
      expect(cardGridColumns(0)).toBe(3);
      expect(cardGridColumns(100)).toBe(1);
      expect(cardGridColumns(491)).toBe(1);
      expect(cardGridColumns(492)).toBe(2);
      expect(cardGridColumns(744)).toBe(3);
      expect(cardGridColumns(5000)).toBe(3);
    });
    it("splits the count sentence around the number, singular for one", () => {
      const tr = (key: string, token?: string | number) => `${key} [${token}] here`;
      expect(cardGridCountSegments(4, tr)).toEqual({
        before: "sharedFolderCount [",
        count: 4,
        after: "] here",
      });
      expect(cardGridCountSegments(1, tr).before).toBe("sharedFolderSingular [");
      expect(CARD_GRID_COUNT_TOKEN).toBe("￼");
    });
    it("labels nested folders, singular for one", () => {
      expect(nestedSharedFolderLabel(0, t)).toBeUndefined();
      expect(nestedSharedFolderLabel(1, t)).toBe("nestedSharedFolderSingular");
      expect(nestedSharedFolderLabel(3, t)).toBe("nestedSharedFolderCount:3");
    });
  });

  describe("my folders", () => {
    it("picks the empty state from the rows and the search", () => {
      expect(emptyFoldersState(false, undefined)).toBe("emptyFolders");
      expect(emptyFoldersState(false, "x")).toBe("emptyFolders");
      expect(emptyFoldersState(true, "x")).toBe("noSearchMatches");
      expect(emptyFoldersState(true, "")).toBeNull();
    });
    it("builds the copy for each state", () => {
      expect(emptyFoldersProperties("noSearchMatches", "abc", t)?.title).toBe(
        "noItemsMatchSearchTerm:abc",
      );
      expect(emptyFoldersProperties("emptyFolders", undefined, t)).toMatchObject({
        title: "youHaveNoFoldersV2",
        description: "emptyFoldersDescriptionV2",
      });
      expect(emptyFoldersProperties(null, undefined, t)).toBeNull();
    });
    it("searches case-insensitively", () => {
      expect(matchesFolderSearch({ name: "Banking" }, "BANK")).toBe(true);
      expect(matchesFolderSearch({ name: "Banking" }, "x")).toBe(false);
      expect(matchesFolderSearch({ name: "Banking" }, undefined)).toBe(true);
    });
  });
});
