import { firstValueFrom, map } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { ProviderStatusType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { DialogService } from "@bitwarden/react-components";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

import { activeUserOrganization } from "./route-helpers";
import { buildPath } from "./route-request";

/**
 * Port of `isPaidOrgGuard()`. A free organization gets the upgrade dialog. Users who can edit the
 * subscription and confirm are sent to the billing page (Angular navigated there and then
 * cancelled this navigation; a redirect is the same outcome); everyone else stays put.
 */
export function isPaidOrgGuard(locator: ServiceLocator): WebGuard {
  return async ({ params }) => {
    const dialogService = locator.get(DialogService);

    const org = await activeUserOrganization(locator, params.organizationId);

    if (org == null) {
      return "/";
    }

    if (org.isFreeOrg) {
      // Users without billing permission can't access billing
      if (!org.canEditSubscription) {
        await dialogService.openSimpleDialog({
          title: { key: "upgradeOrganizationCloseSecurityGaps" },
          content: { key: "upgradeOrganizationCloseSecurityGapsDesc" },
          acceptButtonText: { key: "ok" },
          cancelButtonText: null,
          type: "info",
        });
        return false;
      }
      const upgradeConfirmed = await dialogService.openSimpleDialog({
        title: { key: "upgradeOrganizationCloseSecurityGaps" },
        content: { key: "upgradeOrganizationCloseSecurityGapsDesc" },
        acceptButtonText: { key: "upgradeOrganization" },
        type: "info",
        icon: "bwi-plus-circle",
      });
      return upgradeConfirmed
        ? buildPath(["organizations", org.id, "billing", "subscription"], {
            queryParams: { upgrade: true },
          })
        : false;
    }

    return true;
  };
}

/** Port of `isEnterpriseOrgGuard(showError = true)`. */
export function isEnterpriseOrgGuard(locator: ServiceLocator, showError = true): WebGuard {
  return async ({ params }) => {
    const dialogService = locator.get(DialogService);

    const org = await activeUserOrganization(locator, params.organizationId);

    if (org == null) {
      return "/";
    }

    if (org.productTierType != ProductTierType.Enterprise && showError) {
      // Users without billing permission can't access billing
      if (!org.canEditSubscription) {
        await dialogService.openSimpleDialog({
          title: { key: "upgradeOrganizationEnterprise" },
          content: { key: "onlyAvailableForEnterpriseOrganization" },
          acceptButtonText: { key: "ok" },
          cancelButtonText: null,
          type: "info",
        });
        return false;
      }
      const upgradeConfirmed = await dialogService.openSimpleDialog({
        title: { key: "upgradeOrganizationEnterprise" },
        content: { key: "onlyAvailableForEnterpriseOrganization" },
        acceptButtonText: { key: "upgradeOrganization" },
        type: "info",
        icon: "bwi-plus-circle",
      });
      if (upgradeConfirmed) {
        return buildPath(["organizations", org.id, "billing", "subscription"], {
          queryParams: { upgrade: true, productTierType: ProductTierType.Enterprise },
        });
      }
    }

    return org.productTierType == ProductTierType.Enterprise;
  };
}

/** Port of `organizationIsUnmanaged`: blocked while a billable provider manages the organization. */
export function organizationIsUnmanaged(locator: ServiceLocator): WebGuard {
  return async ({ params }) => {
    const organizationService = locator.get(OrganizationService);
    const providerService = locator.get(ProviderService);
    const accountService = locator.get(AccountService);

    const userId = await firstValueFrom(accountService.activeAccount$.pipe(map((a) => a?.id)));

    if (!userId) {
      throw new Error("No user found.");
    }

    const organization = await firstValueFrom(
      organizationService.organizations$(userId).pipe(getOrganizationById(params.organizationId!)),
    );

    if (!organization) {
      throw new Error("No organization found.");
    }

    if (!organization.hasProvider) {
      return true;
    }

    const provider = await firstValueFrom(providerService.get$(organization.providerId, userId));

    if (!provider) {
      return true;
    }

    return provider.providerStatus !== ProviderStatusType.Billable;
  };
}
