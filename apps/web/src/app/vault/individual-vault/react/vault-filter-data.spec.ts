import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Policy } from "@bitwarden/common/admin-console/models/domain/policy";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { RestrictedCipherType } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { CipherTypeFilter, VaultFilter, VaultFilterType } from "@bitwarden/vault";

import {
  allowedTypeFilters,
  archivePromptsForPremium,
  hasOrganizationOptions,
  isFilterNodeSelected,
  organizationAddAction,
  organizationHeaderVisible,
  organizationMenuState,
  searchPlaceholderKey,
  toggledCollapsedNodes,
} from "./vault-filter-data";

const ORG_1 = "org-1" as OrganizationId;
const ORG_2 = "org-2" as OrganizationId;

const TYPE_FILTERS: CipherTypeFilter[] = [
  { id: "favorites", name: "favorites", type: "favorites", icon: "bwi-star" },
  { id: "login", name: "typeLogin", type: CipherType.Login, icon: "bwi-globe" },
  { id: "card", name: "typeCard", type: CipherType.Card, icon: "bwi-credit-card" },
  { id: "note", name: "typeSecureNote", type: CipherType.SecureNote, icon: "bwi-sticky-note" },
];

function cipher(type: unknown, organizationId?: string, deletedDate?: string): CipherViewLike {
  return { type, organizationId, deletedDate } as unknown as CipherViewLike;
}

function ids(
  restricted: RestrictedCipherType[],
  ciphers: CipherViewLike[],
  organizationId?: string,
) {
  return allowedTypeFilters(TYPE_FILTERS, restricted, ciphers, [], organizationId).map((f) => f.id);
}

function node<T extends VaultFilterType>(value: Partial<T>): TreeNode<T> {
  return new TreeNode<T>(value as T, null) as TreeNode<T>;
}

describe("allowedTypeFilters (addTypeFilter)", () => {
  it("shows all type filters without restrictions", () => {
    expect(ids([], [])).toEqual(["favorites", "login", "card", "note"]);
  });

  describe("when every org restricts a type", () => {
    const restricted: RestrictedCipherType[] = [
      { cipherType: CipherType.Card, allowViewOrgIds: [] },
    ];

    it("hides it even with CipherListView ciphers present", () => {
      expect(ids(restricted, [cipher({ card: { brand: "" } }, ORG_1)])).not.toContain("card");
    });

    it("hides it even with CipherView ciphers present", () => {
      expect(ids(restricted, [cipher(CipherType.Card, ORG_1)])).not.toContain("card");
    });
  });

  describe("when some orgs allow a restricted type", () => {
    const restricted = [{ cipherType: CipherType.Card, allowViewOrgIds: [ORG_1] }];

    it("shows it for a CipherListView cipher in an allowed org", () => {
      expect(ids(restricted, [cipher({ card: { brand: "Visa" } }, ORG_1)])).toContain("card");
    });

    it("shows it for a CipherView cipher in an allowed org", () => {
      expect(ids(restricted, [cipher(CipherType.Card, ORG_1)])).toContain("card");
    });

    it("hides it when the cipher is in another org", () => {
      expect(ids(restricted, [cipher({ card: { brand: "" } }, ORG_2)])).not.toContain("card");
    });

    it("hides it when there are no ciphers of that type", () => {
      const result = ids(restricted, [cipher({ login: {} }, ORG_1)]);
      expect(result).not.toContain("card");
      expect(result).toContain("login");
    });

    it("hides it when the matching cipher is deleted", () => {
      expect(
        ids(restricted, [cipher({ card: { brand: "" } }, ORG_1, "2025-06-01T00:00:00Z")]),
      ).not.toContain("card");
    });

    it("hides it when the matching cipher has no organization", () => {
      expect(ids(restricted, [cipher({ card: { brand: "" } })])).not.toContain("card");
    });
  });

  describe("with an organizationId", () => {
    const restricted = [{ cipherType: CipherType.Card, allowViewOrgIds: [ORG_1, ORG_2] }];

    it("shows it when the cipher is in that org", () => {
      expect(ids(restricted, [cipher({ card: { brand: "" } }, ORG_1)], ORG_1)).toContain("card");
    });

    it("hides it when the cipher is in a different org", () => {
      expect(ids(restricted, [cipher({ card: { brand: "" } }, ORG_2)], ORG_1)).not.toContain(
        "card",
      );
    });
  });

  it("drops excluded statuses", () => {
    expect(allowedTypeFilters(TYPE_FILTERS, [], [], ["favorites"]).map((f) => f.id)).not.toContain(
      "favorites",
    );
  });
});

describe("organization section (addOrganizationFilter)", () => {
  it('uses "newOrganization" with VFO1 off', () => {
    expect(organizationAddAction(false, false)?.text).toBe("newOrganization");
  });

  it('uses "newVault" with VFO1 on', () => {
    expect(organizationAddAction(false, true)).toEqual({
      text: "newVault",
      route: "/create-organization",
    });
  });

  it("omits the add action under the SingleOrg policy", () => {
    expect(organizationAddAction(true, false)).toBeUndefined();
  });

  it("hides the header only when SingleOrg and data ownership both apply", () => {
    expect(organizationHeaderVisible(true, true)).toBe(false);
    expect(organizationHeaderVisible(true, false)).toBe(true);
    expect(organizationHeaderVisible(false, true)).toBe(true);
  });
});

describe("archivePromptsForPremium", () => {
  it("prompts only a non-premium user with nothing archived", () => {
    expect(archivePromptsForPremium(false, false)).toBe(true);
    expect(archivePromptsForPremium(false, true)).toBe(false);
    expect(archivePromptsForPremium(true, false)).toBe(false);
  });
});

describe("searchPlaceholderKey", () => {
  it("defaults to searchVault", () => {
    expect(searchPlaceholderKey(new VaultFilter(), false)).toBe("searchVault");
  });

  it("follows the selected type", () => {
    const filter = new VaultFilter({
      selectedCipherTypeNode: node<CipherTypeFilter>({ id: "card", type: CipherType.Card }),
    });
    expect(searchPlaceholderKey(filter, false)).toBe("searchCard");
  });

  it("uses favorites, trash and archive before types", () => {
    const fav = new VaultFilter({
      selectedCipherTypeNode: node<CipherTypeFilter>({ id: "favorites", type: "favorites" }),
    });
    const trash = new VaultFilter({
      selectedCipherTypeNode: node<CipherTypeFilter>({ id: "trash", type: "trash" }),
    });
    expect(searchPlaceholderKey(fav, false)).toBe("searchFavorites");
    expect(searchPlaceholderKey(trash, false)).toBe("searchTrash");
  });

  it("uses VFO1 terms for folders and collections", () => {
    const folder = new VaultFilter({ selectedFolderNode: node<any>({ id: "f1" }) });
    const collection = new VaultFilter({ selectedCollectionNode: node<any>({ id: "c1" }) });
    expect(searchPlaceholderKey(folder, false)).toBe("searchFolder");
    expect(searchPlaceholderKey(folder, true)).toBe("searchMyFolder");
    expect(searchPlaceholderKey(collection, false)).toBe("searchCollection");
    expect(searchPlaceholderKey(collection, true)).toBe("searchSharedFolder");
  });

  it("covers My vault and organizations", () => {
    const myVault = new VaultFilter({ selectedOrganizationNode: node<any>({ id: "MyVault" }) });
    const org = new VaultFilter({ selectedOrganizationNode: node<any>({ id: ORG_1 }) });
    expect(searchPlaceholderKey(myVault, false)).toBe("searchMyVault");
    expect(searchPlaceholderKey(org, false)).toBe("searchOrganization");
  });
});

describe("isFilterNodeSelected", () => {
  it("matches organization, type and folder ids", () => {
    const filter = new VaultFilter({ selectedFolderNode: node<any>({ id: "f1" }) });
    expect(isFilterNodeSelected(filter, node<any>({ id: "f1" }))).toBe(true);
    expect(isFilterNodeSelected(filter, node<any>({ id: "f2" }))).toBe(false);
  });

  it("selects All collections while any collection is selected", () => {
    const filter = new VaultFilter({ selectedCollectionNode: node<any>({ id: "c1" }) });
    expect(isFilterNodeSelected(filter, node<any>({ id: "AllCollections" }))).toBe(true);
  });
});

describe("toggledCollapsedNodes", () => {
  it("returns a new set with the id toggled", () => {
    const start = new Set(["a"]);
    const added = toggledCollapsedNodes(start, "b");
    expect(added).not.toBe(start);
    expect([...added]).toEqual(["a", "b"]);
    expect([...toggledCollapsedNodes(added, "a")]).toEqual(["b"]);
  });
});

describe("organizationMenuState (OrganizationOptionsComponent)", () => {
  function org(init: Partial<Organization> = {}): Organization {
    return Object.assign(new Organization(), {
      id: ORG_1,
      name: "Org",
      usePolicies: true,
      useResetPassword: true,
      hasPublicAndPrivateKeys: true,
      ...init,
    });
  }
  function resetPolicy(init: Partial<Policy> = {}): Policy {
    return Object.assign(new Policy(), {
      type: PolicyType.ResetPassword,
      organizationId: ORG_1,
      enabled: true,
      data: { autoEnrollEnabled: false },
      ...init,
    });
  }
  const mp = { hasMasterPassword: true };

  it("is undefined once the user is no longer a member", () => {
    expect(organizationMenuState(undefined, [], mp, undefined)).toBeUndefined();
  });

  it("has no options when nothing applies", () => {
    const state = organizationMenuState(
      org({ usePolicies: false }),
      [],
      { hasMasterPassword: false, trustedDeviceOption: {} },
      undefined,
    );
    expect(hasOrganizationOptions(state)).toBe(false);
  });

  it("allows enrollment when the org's reset password policy is enabled", () => {
    expect(
      organizationMenuState(org(), [resetPolicy()], mp, undefined)?.allowEnrollmentChanges,
    ).toBe(true);
  });

  it("disallows enrollment when the policy is disabled or belongs to another org", () => {
    expect(
      organizationMenuState(org(), [resetPolicy({ enabled: false })], mp, undefined)
        ?.allowEnrollmentChanges,
    ).toBe(false);
    expect(
      organizationMenuState(org(), [resetPolicy({ organizationId: ORG_2 })], mp, undefined)
        ?.allowEnrollmentChanges,
    ).toBe(false);
  });

  it("can't withdraw once auto-enrolled", () => {
    const state = organizationMenuState(
      org({ resetPasswordEnrolled: true }),
      [resetPolicy({ data: { autoEnrollEnabled: true } })],
      mp,
      undefined,
    );
    expect(state?.allowEnrollmentChanges).toBe(false);
  });

  it("shows SSO when the org uses SSO and has an identifier", () => {
    expect(
      organizationMenuState(org({ useSso: true, identifier: "id" }), [], mp, undefined)?.showSso,
    ).toBe(true);
    expect(organizationMenuState(org({ useSso: true }), [], mp, undefined)?.showSso).toBe(false);
  });

  it("shows leave for a master password user, not for TDE without one or a claimed user", () => {
    expect(organizationMenuState(org(), [], mp, undefined)?.showLeave).toBe(true);
    expect(
      organizationMenuState(
        org(),
        [],
        { hasMasterPassword: false, trustedDeviceOption: {} },
        undefined,
      )?.showLeave,
    ).toBe(false);
    expect(organizationMenuState(org(), [], mp, org())?.showLeave).toBe(false);
  });
});
