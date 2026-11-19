import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { OrganizationUserType, ProviderStatusType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/react-components";

import {
  isEnterpriseOrgGuard,
  isPaidOrgGuard,
  organizationIsUnmanaged,
} from "./organization-tier-guards";
import { guardContext, locatorOf } from "./route-security-test-helpers";

const userId = "user-id" as UserId;
const orgFactory = (props: Partial<Organization> = {}) =>
  Object.assign(
    new Organization(),
    { id: "myOrgId", enabled: true, type: OrganizationUserType.Admin },
    props,
  );
const context = guardContext("/organizations/myOrgId/x", { params: { organizationId: "myOrgId" } });

function setup(orgs: Organization[], providers: Provider[] = []) {
  const organizationService = mock<OrganizationService>();
  organizationService.organizations$.mockReturnValue(of(orgs));
  const dialogService = mock<DialogService>();
  const providerService = mock<ProviderService>();
  providerService.get$.mockReturnValue(of(providers[0]));
  const locator = locatorOf([
    [AccountService, mockAccountServiceWith(userId)],
    [OrganizationService, organizationService],
    [DialogService, dialogService],
    [ProviderService, providerService],
  ]);
  return { locator, dialogService };
}

describe("isPaidOrgGuard", () => {
  it("redirects to / when the organization is not found", async () => {
    expect(await isPaidOrgGuard(setup([]).locator)(context)).toBe("/");
  });

  it("shows an info dialog to a free org member without billing access and rejects", async () => {
    const { locator, dialogService } = setup([
      orgFactory({ type: OrganizationUserType.User, useTotp: false }),
    ]);
    expect(await isPaidOrgGuard(locator)(context)).toBe(false);
    expect(dialogService.openSimpleDialog).toHaveBeenCalled();
  });

  it("redirects an owner who confirms the upgrade to the billing screen", async () => {
    const { locator, dialogService } = setup([
      orgFactory({ type: OrganizationUserType.Owner, useTotp: false }),
    ]);
    dialogService.openSimpleDialog.mockResolvedValue(true);
    expect(await isPaidOrgGuard(locator)(context)).toBe(
      "/organizations/myOrgId/billing/subscription?upgrade=true",
    );
  });

  it("rejects an owner who declines the upgrade", async () => {
    const { locator, dialogService } = setup([
      orgFactory({ type: OrganizationUserType.Owner, useTotp: false }),
    ]);
    dialogService.openSimpleDialog.mockResolvedValue(false);
    expect(await isPaidOrgGuard(locator)(context)).toBe(false);
  });

  it("proceeds for a paid organization", async () => {
    const { locator, dialogService } = setup([orgFactory({ useTotp: true })]);
    expect(await isPaidOrgGuard(locator)(context)).toBe(true);
    expect(dialogService.openSimpleDialog).not.toHaveBeenCalled();
  });
});

describe("isEnterpriseOrgGuard", () => {
  it("redirects to / when the organization is not found", async () => {
    expect(await isEnterpriseOrgGuard(setup([]).locator)(context)).toBe("/");
  });

  it.each([ProductTierType.Free, ProductTierType.Families, ProductTierType.Teams])(
    "shows a dialog for tier %s and rejects a user without billing access",
    async (productTierType) => {
      const { locator, dialogService } = setup([
        orgFactory({ type: OrganizationUserType.User, productTierType }),
      ]);
      expect(await isEnterpriseOrgGuard(locator)(context)).toBe(false);
      expect(dialogService.openSimpleDialog).toHaveBeenCalled();
    },
  );

  it("redirects a confirming owner to the billing screen with the enterprise tier", async () => {
    const { locator, dialogService } = setup([
      orgFactory({ type: OrganizationUserType.Owner, productTierType: ProductTierType.Teams }),
    ]);
    dialogService.openSimpleDialog.mockResolvedValue(true);
    expect(await isEnterpriseOrgGuard(locator)(context)).toBe(
      `/organizations/myOrgId/billing/subscription?upgrade=true&productTierType=${ProductTierType.Enterprise}`,
    );
  });

  it("skips the dialog when showError is false", async () => {
    const { locator, dialogService } = setup([
      orgFactory({ productTierType: ProductTierType.Teams }),
    ]);
    expect(await isEnterpriseOrgGuard(locator, false)(context)).toBe(false);
    expect(dialogService.openSimpleDialog).not.toHaveBeenCalled();
  });

  it("proceeds for an enterprise organization", async () => {
    const { locator } = setup([orgFactory({ productTierType: ProductTierType.Enterprise })]);
    expect(await isEnterpriseOrgGuard(locator)(context)).toBe(true);
  });
});

describe("organizationIsUnmanaged", () => {
  it("throws when the organization is missing", async () => {
    await expect(organizationIsUnmanaged(setup([]).locator)(context)).rejects.toThrow(
      "No organization found.",
    );
  });

  it("allows an organization without a provider", async () => {
    const { locator } = setup([orgFactory({ providerId: undefined })]);
    expect(await organizationIsUnmanaged(locator)(context)).toBe(true);
  });

  it.each([
    [ProviderStatusType.Billable, false],
    [ProviderStatusType.Pending, true],
  ])("provider status %s gives %s", async (providerStatus, expected) => {
    // A plain object: a `mock()` proxy looks thenable and would hang `firstValueFrom`.
    const provider = { providerStatus } as Provider;
    const { locator } = setup([orgFactory({ providerId: "p1" })], [provider]);
    expect(await organizationIsUnmanaged(locator)(context)).toBe(expected);
  });
});
