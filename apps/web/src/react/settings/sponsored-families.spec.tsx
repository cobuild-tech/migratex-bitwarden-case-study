import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationSponsorshipApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-sponsorship-api.service.abstraction";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import { PlanSponsorshipType } from "@bitwarden/common/billing/enums";
import { PersonalSubscriptionPricingTierIds } from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService, Table, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { FreeFamiliesPolicyService } from "../../app/billing/services/free-families-policy.service";

import { withWebHeaderTestServices } from "../web-header-test-services";

import { SponsoredFamiliesPage, SponsoringOrgRow, sponsorshipStatus } from "./sponsored-families";

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((a) => a != null && a !== "")].join(":");

function org(partial: Partial<Organization>): Organization {
  return {
    id: "org-1",
    name: "Acme",
    familySponsorshipFriendlyName: "friend@example.com",
    familySponsorshipToDelete: false,
    familySponsorshipValidUntil: null,
    familySponsorshipLastSyncDate: null,
    familySponsorshipAvailable: true,
    isAdminInitiated: false,
    ...partial,
  } as unknown as Organization;
}

function setup(
  ui: ReactElement,
  {
    orgs = [] as Organization[],
    policies = [] as unknown[],
    annualPrice = 40 as number | undefined,
    confirm = true,
    showFreeFamilies = true,
  } = {},
) {
  const api = { postCreateSponsorship: jest.fn().mockResolvedValue(undefined) };
  const sponsorshipApi = {
    postResendOwnSponsorshipOffer: jest.fn().mockResolvedValue(undefined),
    deleteRevokeSponsorship: jest.fn().mockResolvedValue(undefined),
  };
  const dialogs = { openSimpleDialog: jest.fn().mockResolvedValue(confirm) };
  const toast = { showToast: jest.fn() };
  const sync = { fullSync: jest.fn().mockResolvedValue(true) };
  const navigate = jest.fn().mockResolvedValue(true);
  const orgs$ = new BehaviorSubject(orgs);
  const policyService = {
    policiesByType$: jest.fn((type: PolicyType) =>
      of(type === PolicyType.FreeFamiliesSponsorship ? policies : []),
    ),
  };
  const services = withWebHeaderTestServices(
    new Map<unknown, unknown>([
      [I18nService, { t, locale$: of("en-US"), translationLocale: "en-US" }],
      [ApiService, api],
      [OrganizationSponsorshipApiServiceAbstraction, sponsorshipApi],
      [
        SubscriptionPricingServiceAbstraction,
        {
          getPersonalSubscriptionPricingTiers$: () =>
            of(
              annualPrice == null
                ? []
                : [
                    {
                      id: PersonalSubscriptionPricingTierIds.Families,
                      passwordManager: { annualPrice },
                    },
                  ],
            ),
        },
      ],
      [DialogService, dialogs],
      [ToastService, toast],
      [LogService, { error: jest.fn() }],
      [PolicyService, policyService],
      [AccountService, { activeAccount$: of({ id: "user-1", email: "Me@Example.com" }) }],
      [OrganizationService, { organizations$: () => orgs$ }],
      [SyncService, sync],
      [PlatformUtilsService, { isSelfHost: () => false }],
      [FreeFamiliesPolicyService, { showFreeFamilies$: of(showFreeFamilies) }],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
    ]),
  );
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!services.has(token)) throw new Error(`Missing test service: ${String(token)}`);
      return services.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        { navigation: { navigate, params$: of({}), queryParams$: of({}) } },
        ui,
      ),
    ),
  );
  return { api, sponsorshipApi, dialogs, toast, sync, navigate, orgs$ };
}

function row(sponsoringOrg: Organization, onRemoved = jest.fn(), isSelfHosted = false) {
  return createElement(
    Table,
    null,
    createElement(SponsoringOrgRow, {
      sponsoringOrg,
      isSelfHosted,
      onSponsorshipRemoved: onRemoved,
    }),
  );
}

function optionsButton() {
  return document.querySelector('button[aria-label="options"]') as HTMLButtonElement;
}

async function openMenuItem(name: string) {
  await act(async () => {
    fireEvent.click(optionsButton());
  });
  const item = await screen.findByText(name);
  await act(async () => {
    fireEvent.click(item);
  });
}

describe("sponsorshipStatus", () => {
  const validUntil = new Date(2026, 0, 15);
  it.each([
    [
      { familySponsorshipToDelete: true, familySponsorshipValidUntil: validUntil },
      false,
      "revokeWhenExpired:01/15/2026",
    ],
    [{ familySponsorshipToDelete: true }, false, "requestRemoved"],
    [{ familySponsorshipValidUntil: validUntil }, false, "active"],
    [{}, false, "sent"],
    [{ familySponsorshipLastSyncDate: validUntil }, true, "sent"],
    [{}, true, "requested"],
  ])("%o (self-hosted %s) -> %s", (partial, selfHosted, expected) => {
    expect(sponsorshipStatus(org(partial as Partial<Organization>), selfHosted, "en-US", t)).toBe(
      expected,
    );
  });
});

describe("SponsoringOrgRow", () => {
  it("uses the danger class when pending deletion and hides the menu", () => {
    setup(row(org({ familySponsorshipToDelete: true })));
    expect(screen.getByText("requestRemoved").className).toBe("tw-text-danger");
    expect(document.querySelector('button[aria-label="options"]')).toBeNull();
  });

  it("revokes an accepted sponsorship with the formatted price after confirmation", async () => {
    const onRemoved = jest.fn();
    const accepted = org({ familySponsorshipValidUntil: new Date(2026, 0, 15) });
    const { dialogs, sponsorshipApi, toast } = setup(row(accepted, onRemoved));
    expect(screen.getByText("active").className).toBe("tw-text-success");
    await openMenuItem("remove");
    await waitFor(() => expect(onRemoved).toHaveBeenCalled());
    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: "removeSponsorship?",
      content: "revokeSponsorshipAcceptedWithPriceConfirmation:friend@example.com:$40:01/15/2026",
      acceptButtonText: { key: "remove" },
      type: "warning",
    });
    expect(sponsorshipApi.deleteRevokeSponsorship).toHaveBeenCalledWith("org-1");
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: undefined,
      message: "reclaimedFreePlan",
    });
  });

  it("formats a decimal price with two decimals", async () => {
    const accepted = org({ familySponsorshipValidUntil: new Date(2026, 0, 15) });
    const decimal = setup(row(accepted), { annualPrice: 39.5 });
    await openMenuItem("remove");
    await waitFor(() => expect(decimal.dialogs.openSimpleDialog).toHaveBeenCalled());
    expect(decimal.dialogs.openSimpleDialog.mock.calls[0][0].content).toContain(":$39.50:");
  });

  it("does nothing on cancel and uses the sent-sponsorship key", async () => {
    const onRemoved = jest.fn();
    const { dialogs, sponsorshipApi } = setup(row(org({}), onRemoved), { confirm: false });
    await openMenuItem("remove");
    await waitFor(() => expect(dialogs.openSimpleDialog).toHaveBeenCalled());
    expect(dialogs.openSimpleDialog.mock.calls[0][0].content).toBe(
      "updatedRevokeSponsorshipConfirmationForSentSponsorship:friend@example.com",
    );
    expect(sponsorshipApi.deleteRevokeSponsorship).not.toHaveBeenCalled();
    expect(onRemoved).not.toHaveBeenCalled();
  });

  it("resends the offer and hides resend when the policy is enabled", async () => {
    const { sponsorshipApi, toast } = setup(row(org({})));
    await openMenuItem("resendEmail");
    await waitFor(() =>
      expect(sponsorshipApi.postResendOwnSponsorshipOffer).toHaveBeenCalledWith("org-1"),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: undefined,
      message: "emailSent",
    });
  });

  it("hides resend when the free families policy is enabled for the org", async () => {
    setup(row(org({})), { policies: [{ organizationId: "org-1", enabled: true }] });
    await act(async () => {
      fireEvent.click(optionsButton());
    });
    await screen.findByText("remove");
    expect(screen.queryByText("resendEmail")).toBeNull();
  });
});

describe("SponsoredFamiliesPage", () => {
  it("redirects home when free families is hidden", async () => {
    const { navigate } = setup(createElement(SponsoredFamiliesPage), { showFreeFamilies: false });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/"));
  });

  it("hides the form without available orgs and the table without active sponsorships", () => {
    setup(createElement(SponsoredFamiliesPage), {
      orgs: [org({ familySponsorshipAvailable: false, familySponsorshipFriendlyName: null })],
    });
    expect(screen.queryByText("redeem")).toBeNull();
    expect(screen.queryByText("recipient")).toBeNull();
  });

  it("rejects the user's own email case-insensitively", async () => {
    const { api } = setup(createElement(SponsoredFamiliesPage), {
      orgs: [org({ familySponsorshipFriendlyName: null })],
    });
    const input = await screen.findByLabelText(/sponsoredFamiliesEmail/);
    await act(async () => {
      fireEvent.change(input, { target: { value: "me@example.com" } });
      fireEvent.blur(input);
    });
    await act(async () => {
      fireEvent.click(screen.getByText("redeem"));
    });
    expect(await screen.findByText("cannotSponsorSelf")).toBeTruthy();
    expect(api.postCreateSponsorship).not.toHaveBeenCalled();
  });

  it("shows invalidEmail for a malformed email and strips spaces", async () => {
    setup(createElement(SponsoredFamiliesPage), {
      orgs: [org({ familySponsorshipFriendlyName: null })],
    });
    const input = (await screen.findByLabelText(/sponsoredFamiliesEmail/)) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { value: "not an email" } });
      fireEvent.blur(input);
    });
    expect(input.value).toBe("notanemail");
    expect(await screen.findByText("invalidEmail")).toBeTruthy();
  });

  it("auto-selects the only org, creates the sponsorship, then full-syncs", async () => {
    const { api, toast, sync } = setup(createElement(SponsoredFamiliesPage), {
      orgs: [org({ familySponsorshipFriendlyName: null })],
    });
    const input = await screen.findByLabelText(/sponsoredFamiliesEmail/);
    await act(async () => {
      fireEvent.change(input, { target: { value: "kid@example.com" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("redeem"));
    });
    await waitFor(() => expect(sync.fullSync).toHaveBeenCalledWith(true));
    expect(api.postCreateSponsorship).toHaveBeenCalledWith("org-1", {
      sponsoredEmail: "kid@example.com",
      planSponsorshipType: PlanSponsorshipType.FamiliesForEnterprise,
      friendlyName: "kid@example.com",
    });
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "sponsorshipCreated" }),
    );
  });

  it("lists active non-admin-initiated sponsorships", async () => {
    setup(createElement(SponsoredFamiliesPage), {
      orgs: [
        org({ id: "a", name: "Active Org", familySponsorshipAvailable: false }),
        org({
          id: "b",
          name: "Admin Org",
          isAdminInitiated: true,
          familySponsorshipAvailable: false,
        }),
      ],
    });
    expect(await screen.findByText("Active Org")).toBeTruthy();
    expect(screen.queryByText("Admin Org")).toBeNull();
    expect(screen.getByText("sponsoredFamiliesLeaveCopy")).toBeTruthy();
  });
});
