import { fireEvent, screen } from "@testing-library/react";

import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";

import { renderWithServices, t } from "./billing-test-utils";
import {
  organizationSubscriptionDescription,
  resolveLegacyOrgSubscriptionAccess,
  SubscriptionHidden,
  subscriptionPendingCancellation,
  SubscriptionStatus,
} from "./organization-cloud-subscription";

const organization = {
  productTierType: ProductTierType.Enterprise,
} as never;

function response(overrides: Record<string, unknown> = {}) {
  return {
    planType: PlanType.EnterpriseAnnually,
    seats: 12,
    maxAutoscaleSeats: 20,
    plan: {
      name: "Enterprise",
      isAnnual: true,
      PasswordManager: { seatPrice: 48 },
    },
    subscription: {
      status: "active",
      cancelled: false,
      cancelAtEndDate: false,
      cancelledDate: null,
      periodEndDate: "2027-01-02T00:00:00Z",
      items: [],
    },
    ...overrides,
  } as unknown as OrganizationSubscriptionResponse;
}

describe("organization cloud subscription parity helpers", () => {
  it("preserves the legacy reseller and non-consolidated MSP visibility rules", () => {
    expect(
      resolveLegacyOrgSubscriptionAccess({
        hasProvider: true,
        hasBillableProvider: false,
        isProviderUser: true,
        hasReseller: false,
        isOwner: false,
        canEditSubscription: true,
        productTierType: ProductTierType.Enterprise,
        isFreeOrg: false,
      } as never).showSubscription,
    ).toBe(true);
    expect(
      resolveLegacyOrgSubscriptionAccess({
        hasProvider: true,
        hasBillableProvider: true,
        isProviderUser: true,
        hasReseller: false,
        isOwner: false,
        canEditSubscription: true,
        productTierType: ProductTierType.Enterprise,
        isFreeOrg: false,
      } as never).showSubscription,
    ).toBe(false);
  });

  it("detects both pending-cancellation representations", () => {
    expect(subscriptionPendingCancellation(response().subscription)).toBe(false);
    expect(
      subscriptionPendingCancellation(
        response({ subscription: { ...response().subscription, cancelAtEndDate: true } })
          .subscription,
      ),
    ).toBe(true);
    expect(
      subscriptionPendingCancellation(
        response({
          subscription: {
            ...response().subscription,
            status: "active",
            cancelledDate: "2026-11-05T00:00:00Z",
          },
        }).subscription,
      ),
    ).toBe(true);
  });

  it("does not call an already-cancelled subscription pending", () => {
    expect(
      subscriptionPendingCancellation(
        response({
          subscription: {
            ...response().subscription,
            cancelled: true,
            cancelAtEndDate: true,
          },
        }).subscription,
      ),
    ).toBe(false);
  });

  it("preserves free, sponsored, max-seat and unlimited-seat descriptions", () => {
    expect(
      organizationSubscriptionDescription(
        response({ planType: PlanType.Free }),
        organization,
        false,
        t,
      ),
    ).toBe("subscriptionFreePlan:12");
    expect(
      organizationSubscriptionDescription(
        response({ planType: PlanType.FamiliesAnnually }),
        organization,
        true,
        t,
      ),
    ).toBe("subscriptionSponsoredFamiliesPlan:12");
    expect(
      organizationSubscriptionDescription(
        response({ maxAutoscaleSeats: 12 }),
        organization,
        false,
        t,
      ),
    ).toBe("subscriptionSeatMaxReached:12");
    expect(
      organizationSubscriptionDescription(
        response({ maxAutoscaleSeats: null }),
        organization,
        false,
        t,
      ),
    ).toBe("annualSubscriptionUserSeatsMessage");
  });
});

describe("Package D subscription views", () => {
  it("renders the provider-managed hidden state", () => {
    renderWithServices(<SubscriptionHidden providerName="Managed Provider" />, []);
    expect(screen.getByText("billingManagedByProvider:Managed Provider")).toBeTruthy();
    expect(screen.getByText("billingContactProviderForAssistance")).toBeTruthy();
  });

  it("renders pending cancellation and requests reinstatement", () => {
    const onReinstate = jest.fn();
    renderWithServices(
      <SubscriptionStatus
        response={response({
          subscription: { ...response().subscription, cancelAtEndDate: true },
        })}
        onReinstate={onReinstate}
      />,
      [],
    );
    expect(screen.getAllByText("pendingCancellation").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("reinstateSubscription"));
    expect(onReinstate).toHaveBeenCalledTimes(1);
  });

  it("uses the pending annual plan name and sponsored status", () => {
    renderWithServices(
      <SubscriptionStatus
        response={response({
          pendingAnnualUpgrade: { plan: { name: "Enterprise Annual" } },
          subscription: {
            ...response().subscription,
            items: [{ sponsoredSubscriptionItem: true }],
          },
        })}
        onReinstate={jest.fn()}
      />,
      [],
    );
    expect(screen.getByText("Enterprise Annual")).toBeTruthy();
    expect(screen.getByText("sponsored")).toBeTruthy();
  });
});
