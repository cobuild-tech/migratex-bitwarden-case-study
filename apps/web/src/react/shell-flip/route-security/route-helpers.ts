import { firstValueFrom, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { getById } from "@bitwarden/common/platform/misc";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

/** A family of guards over the service container, keyed by the exact route-tree ids. */
export type GuardTable = Record<string, WebGuard>;

/** Resolves the organization named by a route param for the active user, as every org guard does. */
export async function activeUserOrganization(
  locator: ServiceLocator,
  organizationId: string | undefined,
): Promise<Organization | undefined> {
  const accountService = locator.get(AccountService);
  const organizationService = locator.get(OrganizationService);
  return await firstValueFrom(
    accountService.activeAccount$.pipe(
      getUserId,
      switchMap((userId) => organizationService.organizations$(userId)),
      getById(organizationId as string),
    ),
  );
}
