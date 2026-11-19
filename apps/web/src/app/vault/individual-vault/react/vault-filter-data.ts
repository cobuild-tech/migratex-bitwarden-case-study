import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Policy } from "@bitwarden/common/admin-console/models/domain/policy";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { RestrictedCipherType } from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import type {
  CipherStatus,
  CipherTypeFilter,
  VaultFilter,
  VaultFilterType,
} from "@bitwarden/vault";

/**
 * Pure rules copied out of `VaultFilterComponent`, `VaultFilterSectionComponent` and
 * `OrganizationOptionsComponent` (web `individual-vault/vault-filter`).
 */

const TYPE_PLACEHOLDERS: Partial<Record<CipherType, string>> = {
  [CipherType.Login]: "searchLogin",
  [CipherType.Card]: "searchCard",
  [CipherType.Identity]: "searchIdentity",
  [CipherType.SecureNote]: "searchSecureNote",
  [CipherType.SshKey]: "searchSshKey",
  [CipherType.BankAccount]: "searchBankAccount",
  [CipherType.Passport]: "searchPassport",
  [CipherType.DriversLicense]: "searchDriversLicense",
};

/** `searchPlaceholder`: the i18n key for the search box, checked in the Angular order. */
export function searchPlaceholderKey(filter: VaultFilter, vfo1: boolean): string {
  if (filter.isFavorites) {
    return "searchFavorites";
  }
  if (filter.isDeleted) {
    return "searchTrash";
  }
  if (filter.isArchived) {
    return "searchArchive";
  }
  const typeKey = filter.cipherType != null ? TYPE_PLACEHOLDERS[filter.cipherType] : undefined;
  if (typeKey) {
    return typeKey;
  }
  if (filter.selectedFolderNode?.node) {
    return vfo1 ? "searchMyFolder" : "searchFolder";
  }
  if (filter.selectedCollectionNode?.node) {
    return vfo1 ? "searchSharedFolder" : "searchCollection";
  }
  if (filter.organizationId === "MyVault") {
    return "searchMyVault";
  }
  if (filter.organizationId) {
    return "searchOrganization";
  }
  return "searchVault";
}

/**
 * The restricted types the user can't see, from `addTypeFilter`: a type stays hidden unless the
 * user has a live cipher of it in an org that allows it (and in `organizationId`, if given).
 */
export function restrictedTypesForUser(
  restricted: RestrictedCipherType[],
  ciphers: CipherViewLike[] | null | undefined,
  organizationId?: string,
): CipherType[] {
  return restricted
    .filter((r) => {
      if (r.allowViewOrgIds.length === 0) {
        return true;
      }
      return !ciphers?.some((c) => {
        if (c.deletedDate || CipherViewLikeUtils.getType(c) !== r.cipherType) {
          return false;
        }
        if (!c.organizationId) {
          return false;
        }
        if (organizationId && c.organizationId !== organizationId) {
          return false;
        }
        return r.allowViewOrgIds.includes(uuidAsString(c.organizationId));
      });
    })
    .map((r) => r.cipherType);
}

/** The type filters left after excluded and restricted types are removed. */
export function allowedTypeFilters(
  cipherTypeFilters: CipherTypeFilter[],
  restricted: RestrictedCipherType[],
  ciphers: CipherViewLike[] | null | undefined,
  excludeTypes: CipherStatus[] = [],
  organizationId?: string,
): CipherTypeFilter[] {
  const toExclude: CipherStatus[] = [
    ...excludeTypes,
    ...restrictedTypesForUser(restricted, ciphers, organizationId),
  ];
  return cipherTypeFilters.filter((f) => !toExclude.includes(f.type));
}

export const ALL_ITEMS_FILTER: CipherTypeFilter = { id: "AllItems", name: "allItems", type: "all" };

/** `addOrganizationFilter`: the "New organization/vault" link, hidden under SingleOrg. */
export function organizationAddAction(
  singleOrgPolicy: boolean,
  vfo1: boolean,
): { text: string; route: string } | undefined {
  return singleOrgPolicy
    ? undefined
    : { text: vfo1 ? "newVault" : "newOrganization", route: "/create-organization" };
}

/** `addOrganizationFilter`: the header hides only when both SingleOrg and data ownership apply. */
export function organizationHeaderVisible(singleOrgPolicy: boolean, personalVaultPolicy: boolean) {
  return !(singleOrgPolicy && personalVaultPolicy);
}

/** `addArchiveFilter`: a non-premium user with nothing archived gets the premium prompt. */
export function archivePromptsForPremium(userHasPremium: boolean, hasArchivedCiphers: boolean) {
  return !userHasPremium && !hasArchivedCiphers;
}

/** `VaultFilterSectionComponent.isNodeSelected`. */
export function isFilterNodeSelected(
  filter: VaultFilter,
  filterNode: TreeNode<VaultFilterType> | undefined,
): boolean {
  const { organizationId, cipherTypeId, folderId, collectionId, isCollectionSelected } = filter;
  const id = filterNode?.node.id;
  const collectionStatus =
    id === "AllCollections" && (isCollectionSelected || collectionId === "AllCollections");
  return (
    organizationId === id || cipherTypeId === id || folderId === id || collectionStatus === true
  );
}

/** The Set after toggling `id`, as `toggleCollapse` (a new Set, so React sees a change). */
export function toggledCollapsedNodes(nodes: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(nodes);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

export type OrganizationMenuState = {
  organization: Organization;
  allowEnrollmentChanges: boolean;
  showSso: boolean;
  showLeave: boolean;
};

export type DecryptionOptionsLike = {
  trustedDeviceOption?: unknown;
  keyConnectorOption?: unknown;
  hasMasterPassword: boolean;
};

/** `OrganizationOptionsComponent.allowEnrollmentChanges`. */
export function allowEnrollmentChanges(org: Organization, resetPasswordPolicy?: Policy): boolean {
  if (org.usePolicies && org.useResetPassword && org.hasPublicAndPrivateKeys) {
    if (resetPasswordPolicy != undefined && resetPasswordPolicy.enabled) {
      return !(org.resetPasswordEnrolled && resetPasswordPolicy.data.autoEnrollEnabled);
    }
  }
  return false;
}

/** `OrganizationOptionsComponent.menuState`; `undefined` once the user is no longer a member. */
export function organizationMenuState(
  organization: Organization | undefined,
  policies: Policy[],
  decryptionOptions: DecryptionOptionsLike,
  managingOrg: Organization | undefined,
): OrganizationMenuState | undefined {
  if (organization == null) {
    return undefined;
  }
  const resetPasswordPolicy = policies.find(
    (p) => p.type === PolicyType.ResetPassword && p.organizationId === organization.id,
  );
  return {
    organization,
    allowEnrollmentChanges: allowEnrollmentChanges(organization, resetPasswordPolicy),
    showSso: !!(organization.useSso && organization.identifier),
    showLeave:
      managingOrg?.id !== organization.id &&
      ((decryptionOptions.trustedDeviceOption == undefined &&
        decryptionOptions.keyConnectorOption == undefined) ||
        decryptionOptions.hasMasterPassword),
  };
}

/** Whether the options menu has anything to show. */
export function hasOrganizationOptions(state: OrganizationMenuState | undefined): boolean {
  return !!state && (state.allowEnrollmentChanges || state.showSso || state.showLeave);
}
