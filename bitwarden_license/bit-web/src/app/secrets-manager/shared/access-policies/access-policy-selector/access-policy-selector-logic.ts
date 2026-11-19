import { firstValueFrom } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";

import { ApItemValueType } from "./models/ap-item-value.type";
import { ApItemViewType } from "./models/ap-item-view.type";
import { ApItemEnum } from "./models/enums/ap-item.enum";
import { ApPermissionEnum } from "./models/enums/ap-permission.enum";

export type AccessPolicySelectorDependencies = {
  organizations: OrganizationService;
  accounts: AccountService;
};

async function getOrganization(
  dependencies: AccessPolicySelectorDependencies,
  organizationId: string,
): Promise<Organization | undefined> {
  const userId = await firstValueFrom(getUserId(dependencies.accounts.activeAccount$));
  return firstValueFrom(
    dependencies.organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
  );
}

/** Whether the policies leave the current user with write access. */
export function userHasReadWriteAccess(policies: Array<ApItemValueType | ApItemViewType>): boolean {
  return policies.some(
    (policy) =>
      policy.permission === ApPermissionEnum.CanReadWrite &&
      ((policy.type === ApItemEnum.User && policy.currentUser === true) ||
        (policy.type === ApItemEnum.Group && policy.currentUserInGroup === true)),
  );
}

/** Framework-neutral counterpart of `AccessPolicySelectorService.showAccessRemovalWarning`. */
export async function showAccessRemovalWarning(
  dependencies: AccessPolicySelectorDependencies,
  organizationId: string,
  selectedPolicies: ApItemValueType[],
): Promise<boolean> {
  const organization = await getOrganization(dependencies, organizationId);
  return (
    organization != null &&
    !organization.isOwner &&
    !organization.isAdmin &&
    !userHasReadWriteAccess(selectedPolicies)
  );
}

/** Framework-neutral counterpart of `AccessPolicySelectorService.showSecretAccessRemovalWarning`. */
export async function showSecretAccessRemovalWarning(
  dependencies: AccessPolicySelectorDependencies,
  organizationId: string,
  currentPolicies: ApItemViewType[],
  selectedPolicies: ApItemValueType[],
): Promise<boolean> {
  if (currentPolicies.length === 0) {
    return false;
  }

  const organization = await getOrganization(dependencies, organizationId);
  return (
    organization != null &&
    !organization.isOwner &&
    !organization.isAdmin &&
    userHasReadWriteAccess(currentPolicies) &&
    !userHasReadWriteAccess(selectedPolicies)
  );
}

/** True when at least one previously selected grantee is no longer selected. */
export function isAccessRemoval(
  currentPolicies: ApItemViewType[],
  selectedPolicies: ApItemValueType[],
): boolean {
  if (currentPolicies?.length === 0) {
    return false;
  }
  if (selectedPolicies?.length === 0) {
    return true;
  }

  const selectedIds = new Set(selectedPolicies.map((policy) => policy.id));
  return !currentPolicies.every((policy) => selectedIds.has(policy.id));
}
