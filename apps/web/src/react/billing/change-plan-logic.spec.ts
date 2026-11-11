import { PlanInterval, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";

import { BillingAddress } from "../../app/billing/payment/types";

import {
  additionalServiceAccounts,
  buildUpgradeRequest,
  canSelectPlan,
  changePlanPricing,
  enterpriseSelection,
  isSecretsManagerTrial,
  isSubscriptionCancelled,
  legacyPremiumAccessAddon,
  planCardState,
  planChangeRequest,
  planChangeRequestKey,
  remainingTrialDays,
  restartsSubscription,
  SelectableContext,
  selectablePlans,
  submitLabelKey,
} from "./change-plan-logic";

const plan = (type: PlanType, annual = true) => ({ type, isAnnual: annual }) as PlanResponse;
const address = {
  country: "DE",
  postalCode: "10115",
  line1: null,
  line2: null,
  city: null,
  state: null,
  taxId: { code: "eu_vat", value: "DE123456789" },
} as BillingAddress;

function fullPlan(
  type: PlanType,
  productTier: ProductTierType,
  overrides: Partial<PlanResponse> & {
    pm?: Partial<PlanResponse["PasswordManager"]>;
    sm?: Partial<NonNullable<PlanResponse["SecretsManager"]>> | null;
  } = {},
): PlanResponse {
  const { pm, sm, ...rest } = overrides;
  return {
    type,
    productTier,
    isAnnual: true,
    upgradeSortOrder: productTier,
    displaySortOrder: productTier,
    disabled: false,
    legacyYear: undefined,
    trialPeriodDays: 0,
    nameLocalizationKey: `planName${ProductTierType[productTier]}`,
    PasswordManager: {
      basePrice: 0,
      seatPrice: 0,
      baseSeats: 0,
      baseStorageGb: 1,
      hasAdditionalSeatsOption: false,
      hasAdditionalStorageOption: false,
      hasPremiumAccessOption: false,
      premiumAccessOptionPrice: 0,
      additionalStoragePricePerGb: 4,
      ...pm,
    },
    SecretsManager:
      sm === null
        ? undefined
        : {
            basePrice: 0,
            seatPrice: 0,
            baseSeats: 0,
            baseServiceAccount: 0,
            hasAdditionalSeatsOption: false,
            hasAdditionalServiceAccountOption: false,
            additionalPricePerServiceAccount: 0,
            ...sm,
          },
    ...rest,
  } as PlanResponse;
}

const free = fullPlan(PlanType.Free, ProductTierType.Free, { upgradeSortOrder: 0 });
const families = fullPlan(PlanType.FamiliesAnnually, ProductTierType.Families, {
  upgradeSortOrder: 1,
  pm: { basePrice: 40, baseSeats: 6 },
  sm: null,
});
const teamsMonthly = fullPlan(PlanType.TeamsMonthly, ProductTierType.Teams, {
  isAnnual: false,
  upgradeSortOrder: 3,
  pm: { seatPrice: 5, hasAdditionalSeatsOption: true },
});
const teamsAnnual = fullPlan(PlanType.TeamsAnnually, ProductTierType.Teams, {
  upgradeSortOrder: 3,
  pm: { seatPrice: 48, hasAdditionalSeatsOption: true, hasAdditionalStorageOption: true },
});
const enterpriseMonthly = fullPlan(PlanType.EnterpriseMonthly, ProductTierType.Enterprise, {
  isAnnual: false,
  upgradeSortOrder: 4,
});
const enterpriseAnnual = fullPlan(PlanType.EnterpriseAnnually, ProductTierType.Enterprise, {
  upgradeSortOrder: 4,
  pm: { seatPrice: 72, hasAdditionalSeatsOption: true, hasAdditionalStorageOption: true },
  sm: {
    basePrice: 0,
    seatPrice: 144,
    hasAdditionalSeatsOption: true,
    hasAdditionalServiceAccountOption: true,
    additionalPricePerServiceAccount: 6,
    baseServiceAccount: 50,
  },
});
const plans = [free, families, teamsMonthly, teamsAnnual, enterpriseMonthly, enterpriseAnnual];

const organization = (overrides: Partial<SelectableContext["organization"]> = {}) => ({
  productTierType: ProductTierType.Teams,
  useSecretsManager: false,
  seats: 10,
  ...overrides,
});

const context = (overrides: Partial<SelectableContext> = {}): SelectableContext => ({
  plans,
  current: teamsAnnual,
  organization: organization(),
  interval: PlanInterval.Annually,
  cancelled: false,
  acceptingSponsorship: false,
  showFree: false,
  ...overrides,
});

const subscription = (overrides: Record<string, unknown> = {}) =>
  ({
    plan: teamsAnnual,
    seats: 10,
    smSeats: 0,
    maxStorageGb: 1,
    subscription: { status: "active", cancelled: false, items: [] },
    ...overrides,
  }) as unknown as OrganizationSubscriptionResponse;

describe("Package E change-plan contracts", () => {
  it.each([
    [PlanType.FamiliesAnnually, true, "families", "annually"],
    [PlanType.FamiliesAnnually2025, true, "families", "annually"],
    [PlanType.TeamsMonthly, false, "teams", "monthly"],
    [PlanType.TeamsAnnually, true, "teams", "annually"],
    [PlanType.EnterpriseMonthly, false, "enterprise", "monthly"],
    [PlanType.EnterpriseAnnually, true, "enterprise", "annually"],
  ] as const)("maps legacy plan %s to the preview request", (type, annual, tier, cadence) => {
    expect(planChangeRequest(plan(type, annual), address)).toEqual({
      tier,
      cadence,
      billingAddress: {
        country: "DE",
        postalCode: "10115",
        taxId: { code: "eu_vat", value: "DE123456789" },
      },
    });
  });

  it("does not preview without a supported plan and billing address", () => {
    expect(planChangeRequest(undefined, address)).toBeUndefined();
    expect(planChangeRequest(plan(PlanType.Free), address)).toBeUndefined();
    expect(planChangeRequest(plan(PlanType.EnterpriseAnnually), null)).toBeUndefined();
  });

  it("keys requests by the fields the Angular signal compared", () => {
    const a = planChangeRequest(plan(PlanType.TeamsAnnually), address);
    const b = planChangeRequest(plan(PlanType.TeamsAnnually), { ...address, line1: "changed" });
    const c = planChangeRequest(plan(PlanType.TeamsAnnually), { ...address, postalCode: "1" });
    expect(planChangeRequestKey(a)).toBe(planChangeRequestKey(b));
    expect(planChangeRequestKey(a)).not.toBe(planChangeRequestKey(c));
    expect(planChangeRequestKey(undefined)).toBe("");
  });

  it.each([
    [75, 20, 30, 25],
    [75, 20, undefined, 55],
    [75, 20, 0, 55],
    [75, 20, 80, 0],
  ])(
    "prices service accounts after migration grace (%s - %s - %s = %s)",
    (total, included, grace, expected) => {
      const current = {
        productTier: ProductTierType.Enterprise,
        SecretsManager: { baseServiceAccount: included },
      } as PlanResponse;
      const sub = {
        smServiceAccounts: total,
        smServiceAccountsGrace: grace,
      } as OrganizationSubscriptionResponse;
      expect(additionalServiceAccounts(current, sub)).toBe(expected);
    },
  );

  it("does not price service accounts without a Secrets Manager plan", () => {
    expect(
      additionalServiceAccounts({} as PlanResponse, {} as OrganizationSubscriptionResponse),
    ).toBe(0);
  });
});

describe("selectablePlans", () => {
  it("offers higher annual plans plus the disabled current plan, by display order", () => {
    expect(selectablePlans(context())).toEqual([teamsAnnual, enterpriseAnnual]);
  });

  it("switches cadence with the interval", () => {
    expect(selectablePlans(context({ interval: PlanInterval.Monthly }))).toEqual([
      teamsAnnual,
      enterpriseMonthly,
    ]);
  });

  it("does not filter business plans: the dialog never sets `businessOwned`", () => {
    const personal = { ...enterpriseAnnual, canBeUsedByBusiness: false } as PlanResponse;
    expect(selectablePlans(context({ plans: [teamsAnnual, personal] }))).toContain(personal);
  });

  it("adds the (disabled) Families card for a free org on monthly without Secrets Manager", () => {
    const result = selectablePlans(
      context({ current: free, interval: PlanInterval.Monthly, plans }),
    );
    expect(result).toEqual([families, teamsMonthly, enterpriseMonthly]);
    expect(planCardState(families, free, enterpriseMonthly, PlanInterval.Monthly)).toBe("disabled");
    expect(canSelectPlan(families, free, PlanInterval.Monthly, false)).toBe(false);
  });

  it("removes Families for a free org that uses Secrets Manager", () => {
    const result = selectablePlans(
      context({ current: free, organization: organization({ useSecretsManager: true }) }),
    );
    expect(result).not.toContain(families);
  });

  it("offers only the re-subscribable plan when cancelled", () => {
    const disabledCurrent = { ...teamsAnnual, disabled: true } as PlanResponse;
    const replacement = { ...teamsAnnual, type: PlanType.TeamsAnnually2023 } as PlanResponse;
    expect(
      selectablePlans(
        context({
          cancelled: true,
          current: disabledCurrent,
          plans: [disabledCurrent, replacement],
        }),
      ),
    ).toEqual([replacement]);
  });

  it("offers only annual Families when accepting a sponsorship", () => {
    expect(selectablePlans(context({ acceptingSponsorship: true }))).toEqual([families]);
  });
});

describe("plan selection", () => {
  it("starts on the Enterprise card", () => {
    expect(enterpriseSelection(context(), teamsAnnual)).toBe(enterpriseAnnual);
  });

  it("keeps the current plan when Enterprise is the current plan", () => {
    expect(enterpriseSelection(context({ current: enterpriseAnnual }), enterpriseAnnual)).toBe(
      enterpriseAnnual,
    );
  });

  it("never selects the current plan unless cancelled", () => {
    expect(canSelectPlan(teamsAnnual, teamsAnnual, PlanInterval.Annually, false)).toBe(false);
    expect(canSelectPlan(teamsAnnual, teamsAnnual, PlanInterval.Annually, true)).toBe(true);
  });
});

describe("cancellation and labels", () => {
  it("treats a cancelled paid subscription as a restart dialog", () => {
    expect(
      isSubscriptionCancelled(subscription({ subscription: { cancelled: true, items: [] } })),
    ).toBe(true);
    expect(
      isSubscriptionCancelled(
        subscription({ plan: free, subscription: { cancelled: true, items: [] } }),
      ),
    ).toBe(false);
  });

  it("restarts only canceled subscriptions or cancelled orgs downgraded to Free", () => {
    const org = organization();
    expect(restartsSubscription(subscription({ subscription: { status: "canceled" } }), org)).toBe(
      true,
    );
    // Pending cancellation on a paid org still upgrades, as in Angular.
    expect(
      restartsSubscription(
        subscription({ subscription: { status: "active", cancelled: true } }),
        org,
      ),
    ).toBe(false);
    expect(
      restartsSubscription(
        subscription({ subscription: { status: "active", cancelled: true } }),
        organization({ productTierType: ProductTierType.Free }),
      ),
    ).toBe(true);
  });

  it("labels the submit button Restart only for a canceled paid org", () => {
    const canceled = subscription({ subscription: { status: "canceled" } });
    expect(submitLabelKey(canceled, organization())).toBe("restart");
    expect(submitLabelKey(canceled, organization({ productTierType: ProductTierType.Free }))).toBe(
      "upgrade",
    );
    expect(submitLabelKey(subscription(), organization())).toBe("upgrade");
  });
});

describe("isSecretsManagerTrial", () => {
  const items = [{ productId: "sm-seat" }];
  it("reports a genuine SM trial", () => {
    expect(
      isSecretsManagerTrial(
        subscription({
          subscription: { items },
          customerDiscount: { appliesTo: ["sm-seat"], isFromSchedule: false },
        }),
      ),
    ).toBe(true);
  });

  it("ignores a schedule-derived (price migration) discount", () => {
    expect(
      isSecretsManagerTrial(
        subscription({
          subscription: { items },
          customerDiscount: { appliesTo: ["sm-seat"], isFromSchedule: true },
        }),
      ),
    ).toBe(false);
  });
});

describe("trial days", () => {
  const now = new Date("2026-11-05T00:00:00Z").getTime();
  it("counts whole days left in an active trial", () => {
    const sub = subscription({
      subscription: { status: "trialing", trialEndDate: "2026-11-07T12:00:00Z" },
    });
    expect(remainingTrialDays(sub, now)).toBe(3);
  });

  it("reports none when not trialing", () => {
    const sub = subscription({
      subscription: { status: "active", trialEndDate: "2026-11-07T12:00:00Z" },
    });
    expect(remainingTrialDays(sub, now)).toBe(0);
  });
});

describe("changePlanPricing", () => {
  it("adds seats, storage, Secrets Manager and tax", () => {
    const pricing = changePlanPricing({
      selected: enterpriseAnnual,
      current: enterpriseAnnual,
      subscription: subscription({
        seats: 10,
        smSeats: 2,
        maxStorageGb: 3,
        smServiceAccounts: 52,
      }),
      useSecretsManager: true,
      discount: 0,
      estimatedTax: 5,
    });
    expect(pricing.passwordManagerSeatTotal).toBe(720);
    expect(pricing.storageGb).toBe(2);
    expect(pricing.additionalStorageTotal).toBe(8);
    expect(pricing.secretsManagerSeatTotal).toBe(288);
    expect(pricing.serviceAccountTotal).toBe(12);
    expect(pricing.total).toBe(720 + 8 + 288 + 12 + 5);
  });

  it("does not charge Password Manager seats during a Secrets Manager trial", () => {
    const pricing = changePlanPricing({
      selected: teamsAnnual,
      current: teamsAnnual,
      subscription: subscription({
        subscription: { items: [{ productId: "x" }] },
        customerDiscount: { appliesTo: ["x"] },
      }),
      useSecretsManager: false,
      discount: 0,
      estimatedTax: 0,
    });
    expect(pricing.passwordManagerSeatTotal).toBe(0);
  });

  it("subtracts the sponsorship discount and uses Families' base seats", () => {
    const pricing = changePlanPricing({
      selected: families,
      current: free,
      subscription: subscription({ plan: free }),
      useSecretsManager: false,
      discount: 40,
      estimatedTax: 0,
    });
    expect(pricing.passwordManagerSeats).toBe(6);
    expect(pricing.total).toBe(0);
  });
});

describe("buildUpgradeRequest", () => {
  const base = {
    selected: enterpriseAnnual,
    current: teamsAnnual,
    subscription: subscription({ seats: 12, smSeats: 4, maxStorageGb: 5 }),
    organization: organization(),
    changingPaymentMethod: false,
    address: { country: "US", postalCode: "90210" },
    premiumAccessAddon: true,
  };

  it("carries seats, storage and the plan type", () => {
    const request = buildUpgradeRequest(base);
    expect(request.planType).toBe(PlanType.EnterpriseAnnually);
    expect(request.additionalSeats).toBe(12);
    expect(request.additionalStorageGb).toBe(4);
    expect(request.premiumAccessAddon).toBe(false);
    expect(request.useSecretsManager).toBe(false);
    expect(request.billingAddressCountry).toBeUndefined();
  });

  it("sends the billing country and postal code only when changing the payment method", () => {
    const request = buildUpgradeRequest({ ...base, changingPaymentMethod: true });
    expect(request.billingAddressCountry).toBe("US");
    expect(request.billingAddressPostalCode).toBe("90210");
  });

  it("submits the post-grace service account count", () => {
    const current = { ...teamsAnnual, SecretsManager: { baseServiceAccount: 20 } } as PlanResponse;
    const request = buildUpgradeRequest({
      ...base,
      current,
      organization: organization({ useSecretsManager: true }),
      subscription: subscription({
        smSeats: 4,
        smServiceAccounts: 75,
        smServiceAccountsGrace: 30,
      }),
    });
    expect(request.useSecretsManager).toBe(true);
    expect(request.additionalSmSeats).toBe(4);
    expect(request.additionalServiceAccounts).toBe(25);
  });

  it("uses organization seats for Secrets Manager when upgrading from Free", () => {
    const request = buildUpgradeRequest({
      ...base,
      current: free,
      organization: organization({ useSecretsManager: true, seats: 7 }),
    });
    expect(request.additionalSmSeats).toBe(7);
    expect(request.additionalServiceAccounts).toBeUndefined();
  });

  it("omits seats for Families", () => {
    expect(buildUpgradeRequest({ ...base, selected: families }).additionalSeats).toBeUndefined();
  });
});

describe("legacyPremiumAccessAddon", () => {
  it("is the inverse of the prefilled tier's premium option", () => {
    expect(legacyPremiumAccessAddon(plans, teamsAnnual, false)).toBe(true);
    const premiumFamilies = fullPlan(PlanType.FamiliesAnnually, ProductTierType.Families, {
      pm: { hasPremiumAccessOption: true },
    });
    expect(legacyPremiumAccessAddon([free, premiumFamilies], free, false)).toBe(false);
  });
});
