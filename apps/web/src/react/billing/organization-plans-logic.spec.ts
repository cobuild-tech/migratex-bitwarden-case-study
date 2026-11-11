import { InitiationPath, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { Discount, DiscountTypes } from "@bitwarden/pricing";

import {
  additionalStoragePriceMonthly,
  changedProduct,
  createOrganizationParams,
  createRequestFields,
  emptyForm,
  familiesSponsorshipDiscount,
  initialForm,
  legacyCart,
  organizationPurchase,
  paymentDescription,
  PlansContext,
  ProrationPreview,
  plansErrors,
  previewSkipped,
  seatPriceMonthly,
  seatsFieldRequired,
  selectablePlans,
  selectableProducts,
  showTaxIdField,
  withSponsorshipDiscount,
} from "./organization-plans-logic";

type PlanOverrides = Partial<Omit<PlanResponse, "PasswordManager" | "SecretsManager">> & {
  PasswordManager?: Partial<PlanResponse["PasswordManager"]>;
  SecretsManager?: Partial<PlanResponse["SecretsManager"]>;
};

function plan(type: PlanType, productTier: ProductTierType, overrides: PlanOverrides = {}) {
  const { PasswordManager, SecretsManager, ...rest } = overrides;
  return {
    type,
    productTier,
    name: `Plan ${type}`,
    isAnnual: true,
    displaySortOrder: productTier,
    upgradeSortOrder: productTier,
    canBeUsedByBusiness: productTier !== ProductTierType.Families,
    disabled: false,
    legacyYear: undefined,
    trialPeriodDays: 0,
    nameLocalizationKey: `name${type}`,
    descriptionLocalizationKey: `desc${type}`,
    ...rest,
    PasswordManager: {
      basePrice: 0,
      seatPrice: 0,
      baseSeats: 0,
      baseStorageGb: 1,
      additionalStoragePricePerGb: 4,
      premiumAccessOptionPrice: 40,
      hasAdditionalSeatsOption: false,
      hasAdditionalStorageOption: false,
      hasPremiumAccessOption: false,
      ...PasswordManager,
    },
    SecretsManager: SecretsManager
      ? {
          seatPrice: 72,
          baseSeats: 0,
          baseServiceAccount: 50,
          additionalPricePerServiceAccount: 6,
          hasAdditionalSeatsOption: true,
          hasAdditionalServiceAccountOption: true,
          ...SecretsManager,
        }
      : undefined,
  } as unknown as PlanResponse;
}

const free = plan(PlanType.Free, ProductTierType.Free, {
  PasswordManager: { maxSeats: 2 },
  SecretsManager: { seatPrice: 0, hasAdditionalSeatsOption: false },
});
const families = plan(PlanType.FamiliesAnnually, ProductTierType.Families, {
  trialPeriodDays: 7,
  PasswordManager: {
    basePrice: 40,
    baseSeats: 6,
    hasAdditionalStorageOption: true,
    hasPremiumAccessOption: false,
  },
});
const legacyFamilies = plan(PlanType.FamiliesAnnually2019, ProductTierType.Families, {
  legacyYear: 2019,
});
const teamsStarter = plan(PlanType.TeamsStarter, ProductTierType.TeamsStarter, {
  isAnnual: false,
  displaySortOrder: 1.8,
  PasswordManager: { basePrice: 20, baseSeats: 10 },
});
const teams = plan(PlanType.TeamsAnnually, ProductTierType.Teams, {
  trialPeriodDays: 7,
  PasswordManager: {
    seatPrice: 48,
    hasAdditionalSeatsOption: true,
    hasAdditionalStorageOption: true,
  },
  SecretsManager: {},
});
const teamsMonthly = plan(PlanType.TeamsMonthly, ProductTierType.Teams, {
  isAnnual: false,
  displaySortOrder: 1.5,
  PasswordManager: { seatPrice: 5, hasAdditionalSeatsOption: true },
  SecretsManager: {},
});
const enterprise = plan(PlanType.EnterpriseAnnually, ProductTierType.Enterprise, {
  PasswordManager: {
    seatPrice: 72,
    hasAdditionalSeatsOption: true,
    hasAdditionalStorageOption: true,
    hasPremiumAccessOption: true,
  },
  SecretsManager: {},
});
const custom = plan(PlanType.Custom, ProductTierType.Enterprise);

const allPlans = [free, families, legacyFamilies, teamsStarter, teams, teamsMonthly, enterprise];

function context(overrides: Partial<PlansContext> = {}): PlansContext {
  return {
    passwordManagerPlans: [...allPlans, custom],
    secretsManagerPlans: allPlans.filter((p) => p.SecretsManager),
    acceptingSponsorship: false,
    showFree: true,
    ...overrides,
  };
}

describe("selectableProducts", () => {
  it("lists one annual, enabled plan per tier and hides Custom and legacy Families", () => {
    const products = selectableProducts(context(), emptyForm(PlanType.Free, ProductTierType.Free));
    expect(products.map((p) => p.type)).toEqual([
      PlanType.Free,
      PlanType.FamiliesAnnually,
      PlanType.TeamsStarter,
      PlanType.TeamsAnnually,
      PlanType.EnterpriseAnnually,
    ]);
  });

  it("hides Free when showFree is false and business-incompatible plans when business owned", () => {
    const form = { ...emptyForm(PlanType.Free, ProductTierType.Free), businessOwned: true };
    const products = selectableProducts(context({ showFree: false }), form);
    expect(products.map((p) => p.type)).not.toContain(PlanType.Free);
    expect(products.map((p) => p.type)).not.toContain(PlanType.FamiliesAnnually);
  });

  it("offers only Families when accepting a sponsorship", () => {
    const products = selectableProducts(
      context({ acceptingSponsorship: true }),
      emptyForm(PlanType.Free, ProductTierType.Free),
    );
    expect(products).toEqual([families]);
  });
});

describe("selectablePlans", () => {
  it("lists the intervals of the selected tier by display order", () => {
    expect(selectablePlans(context(), ProductTierType.Teams)).toEqual([teamsMonthly, teams]);
  });
});

describe("changedProduct", () => {
  it("selects the tier's first plan and resets the add-ons", () => {
    const ctx = context();
    const form = {
      ...emptyForm(PlanType.Free, ProductTierType.Enterprise),
      additionalStorage: 5,
      additionalSeats: 9,
      secretsManager: { enabled: true, userSeats: 7, additionalServiceAccounts: 3 },
    };
    const next = changedProduct(ctx, form);
    expect(next.plan).toBe(PlanType.EnterpriseAnnually);
    // Quirk kept: the add-on is checked only when the plan has no premium access option.
    expect(next.premiumAccessAddon).toBe(false);
    expect(next.additionalStorage).toBe(0);
    expect(next.additionalSeats).toBe(1);
    expect(next.secretsManager).toEqual({
      enabled: true,
      userSeats: 1,
      additionalServiceAccounts: 0,
    });
  });

  it("uses zero seats for plans without a seats option", () => {
    const next = changedProduct(context(), emptyForm(PlanType.Free, ProductTierType.Families));
    expect(next.plan).toBe(PlanType.FamiliesAnnually);
    expect(next.additionalSeats).toBe(0);
    expect(next.premiumAccessAddon).toBe(true);
  });
});

describe("initialForm", () => {
  const inputs = {
    initialPlan: PlanType.Free,
    initialProductTier: ProductTierType.Free,
    enableSecretsManagerByDefault: false,
    selfHosted: false,
  };

  it("applies the initial plan, business default, and account email", () => {
    const form = initialForm(context(), {
      ...inputs,
      initialPlan: PlanType.TeamsAnnually,
      initialProductTier: ProductTierType.Teams,
      accountEmail: "owner@example.com",
    });
    expect(form.businessOwned).toBe(true);
    // `changedProduct` selects the tier's first plan by display order.
    expect(form.plan).toBe(PlanType.TeamsMonthly);
    expect(form.billingEmail).toBe("owner@example.com");
  });

  it("does not override Free when the initial plan and tier are Free", () => {
    const form = initialForm(context(), inputs);
    expect(form.plan).toBe(PlanType.Free);
    expect(form.productTier).toBe(ProductTierType.Free);
    expect(form.businessOwned).toBe(false);
  });

  it("enables Secrets Manager by default only when the plan offers it", () => {
    const enabled = initialForm(context(), {
      ...inputs,
      initialProductTier: ProductTierType.Enterprise,
      enableSecretsManagerByDefault: true,
    });
    expect(enabled.secretsManager).toEqual({
      enabled: true,
      userSeats: 1,
      additionalServiceAccounts: 0,
    });
    const notOffered = initialForm(context(), {
      ...inputs,
      initialProductTier: ProductTierType.Families,
      enableSecretsManagerByDefault: true,
    });
    expect(notOffered.secretsManager.enabled).toBe(false);
  });

  it("leaves the form untouched when self-hosted", () => {
    const form = initialForm(context({ passwordManagerPlans: [], secretsManagerPlans: [] }), {
      ...inputs,
      initialProductTier: ProductTierType.Teams,
      selfHosted: true,
    });
    expect(form.businessOwned).toBe(false);
    expect(form.productTier).toBe(ProductTierType.Teams);
  });
});

describe("plansErrors", () => {
  const valid = {
    ...emptyForm(PlanType.TeamsAnnually, ProductTierType.Teams),
    name: "Acme",
    billingEmail: "billing@example.com",
  };

  it("requires the name and a valid billing email", () => {
    expect(plansErrors(valid, false)).toEqual({});
    const errors = plansErrors({ ...valid, name: "", billingEmail: "bad" }, false);
    expect(Object.keys(errors)).toEqual(["name", "billingEmail"]);
    expect(plansErrors({ ...valid, name: "x".repeat(51) }, false).name).toHaveProperty("maxlength");
  });

  it("bounds storage and seats, and requires seats when the seat field is required", () => {
    expect(plansErrors({ ...valid, additionalStorage: 100 }, false)).toHaveProperty(
      "additionalStorage",
    );
    expect(plansErrors({ ...valid, additionalSeats: null }, false)).toEqual({});
    expect(plansErrors({ ...valid, additionalSeats: null }, true)).toHaveProperty(
      "additionalSeats.required",
    );
  });

  it("validates Secrets Manager seats only while subscribed", () => {
    const sm = { enabled: false, userSeats: 0, additionalServiceAccounts: -1 };
    expect(plansErrors({ ...valid, secretsManager: sm }, false)).toEqual({});
    expect(
      Object.keys(plansErrors({ ...valid, secretsManager: { ...sm, enabled: true } }, false)),
    ).toEqual(["smUserSeats", "smServiceAccounts"]);
  });
});

describe("seatsFieldRequired", () => {
  it("is required for seat-only paid plans unless upgrading from Premium", () => {
    expect(seatsFieldRequired(teams, false)).toBe(true);
    expect(seatsFieldRequired(teams, true)).toBe(false);
    expect(seatsFieldRequired(families, false)).toBe(false);
    expect(seatsFieldRequired(undefined, false)).toBe(false);
  });
});

describe("pricing helpers", () => {
  it("converts annual prices to monthly", () => {
    expect(seatPriceMonthly(teams)).toBe(4);
    expect(seatPriceMonthly(teamsMonthly)).toBe(5);
    expect(additionalStoragePriceMonthly(teams)).toBeCloseTo(4 / 12);
  });

  it("shows the tax ID field for business tiers only", () => {
    expect(showTaxIdField(ProductTierType.Free)).toBe(false);
    expect(showTaxIdField(ProductTierType.Families)).toBe(false);
    expect(showTaxIdField(ProductTierType.Teams)).toBe(true);
  });

  it("discounts the Families base price only when accepting a sponsorship", () => {
    expect(familiesSponsorshipDiscount(context())).toBe(0);
    expect(familiesSponsorshipDiscount(context({ acceptingSponsorship: true }))).toBe(40);
  });

  it("skips the server preview for Free and Teams Starter", () => {
    expect(previewSkipped(undefined)).toBe(true);
    expect(previewSkipped(free)).toBe(true);
    expect(previewSkipped(teamsStarter)).toBe(true);
    expect(previewSkipped(teams)).toBe(false);
  });
});

describe("paymentDescription", () => {
  const base = {
    acceptingSponsorship: false,
    vfo1: false,
    plan: teams,
    trialLength: undefined as number | undefined,
    upgradingFromPremium: false,
    defaultTrialLength: 7,
  };

  it("uses the sponsorship copy, with the VFO1 variant", () => {
    expect(paymentDescription({ ...base, acceptingSponsorship: true }).key).toBe(
      "paymentSponsored",
    );
    expect(paymentDescription({ ...base, acceptingSponsorship: true, vfo1: true }).key).toBe(
      "paymentSponsoredFamilyVault",
    );
  });

  it("uses the trial copy with the plan's or the custom trial length", () => {
    expect(paymentDescription(base)).toEqual({
      key: "paymentChargedWithTrialSpecificLength",
      arg: 7,
    });
    expect(paymentDescription({ ...base, trialLength: 30 }).arg).toBe(30);
  });

  it("falls back to the interval copy without a trial or when upgrading from Premium", () => {
    expect(paymentDescription({ ...base, trialLength: 0 })).toEqual({
      key: "paymentCharged",
      intervalKey: "year",
    });
    expect(paymentDescription({ ...base, upgradingFromPremium: true }).key).toBe("paymentCharged");
    expect(paymentDescription({ ...base, plan: teamsStarter }).intervalKey).toBe("month");
  });
});

describe("organizationPurchase", () => {
  it("includes Secrets Manager with standalone false when enabled", () => {
    const form = {
      ...emptyForm(PlanType.TeamsAnnually, ProductTierType.Teams),
      additionalSeats: 5,
      secretsManager: { enabled: true, userSeats: 3, additionalServiceAccounts: 2 },
    };
    expect(organizationPurchase(context(), form, 4, false)).toEqual({
      tier: "teams",
      cadence: "annually",
      passwordManager: { seats: 5, additionalStorage: 4, sponsored: false },
      secretsManager: { seats: 3, additionalServiceAccounts: 2, standalone: false },
    });
  });

  it("omits Secrets Manager left enabled from a previous plan and sends one seat without a seats option", () => {
    const form = {
      ...emptyForm(PlanType.FamiliesAnnually, ProductTierType.Families),
      additionalSeats: 9,
      secretsManager: { enabled: true, userSeats: 3, additionalServiceAccounts: 0 },
    };
    const purchase = organizationPurchase(context(), form, 0, true);
    expect(purchase.secretsManager).toBeUndefined();
    expect(purchase.passwordManager).toEqual({ seats: 1, additionalStorage: 0, sponsored: true });
  });
});

describe("withSponsorshipDiscount", () => {
  const cart = {
    passwordManager: { seats: { translationKey: "x", cost: 0, quantity: 1 } },
    cadence: "annually" as const,
    estimatedTax: 0,
  };

  it("re-prices the seat line at the Families price and appends the discount", () => {
    expect(withSponsorshipDiscount(cart, 40)).toEqual({
      ...cart,
      passwordManager: { seats: { translationKey: "x", cost: 40, quantity: 1 } },
      discounts: [{ type: DiscountTypes.AmountOff, value: 40, amount: 40 }],
    });
  });

  it("returns the cart unchanged without a discount", () => {
    expect(withSponsorshipDiscount(cart, 0)).toBe(cart);
  });
});

describe("legacyCart", () => {
  const base = {
    ctx: context(),
    upgradingFromPremium: false,
    previewInvoice: null as ProrationPreview | null,
    estimatedTax: 3,
    cartDiscounts: undefined as Discount[] | undefined,
  };

  it("prices seats, storage, premium access, and Secrets Manager", () => {
    const form = {
      ...emptyForm(PlanType.EnterpriseAnnually, ProductTierType.Enterprise),
      additionalSeats: 5,
      additionalStorage: 2,
      premiumAccessAddon: true,
      secretsManager: { enabled: true, userSeats: 4, additionalServiceAccounts: 10 },
    };
    expect(legacyCart({ ...base, form })).toEqual({
      passwordManager: {
        seats: { translationKey: "passwordManagerPlanPrice", cost: 72 + 40, quantity: 5 },
        additionalStorage: { translationKey: "additionalStorageGb", cost: 4, quantity: 2 },
      },
      secretsManager: {
        seats: { translationKey: "secretsManagerPlanPrice", cost: 72, quantity: 4 },
        additionalServiceAccounts: {
          translationKey: "additionalServiceAccounts",
          cost: 6,
          quantity: 10,
        },
      },
      cadence: "annually",
      estimatedTax: 3,
      discounts: undefined,
    });
  });

  it("includes the eligible discounts, or the sponsorship discount when sponsored", () => {
    const form = emptyForm(PlanType.FamiliesAnnually, ProductTierType.Families);
    const cartDiscounts = [{ type: DiscountTypes.PercentOff, value: 20 }];
    expect(legacyCart({ ...base, form, cartDiscounts }).discounts).toBe(cartDiscounts);
    expect(
      legacyCart({ ...base, form, cartDiscounts, ctx: context({ acceptingSponsorship: true }) })
        .discounts,
    ).toEqual([{ type: DiscountTypes.AmountOff, value: 40 }]);
  });

  it("uses the proration preview when upgrading from Premium", () => {
    const form = emptyForm(PlanType.TeamsAnnually, ProductTierType.Teams);
    const previewInvoice = {
      tax: 2,
      total: 50,
      credit: 10,
      newPlanProratedMonths: 3,
      newPlanProratedAmount: 30,
    };
    expect(legacyCart({ ...base, form, upgradingFromPremium: true, previewInvoice })).toEqual({
      passwordManager: {
        seats: {
          translationKey: "planProratedMembershipInMonths",
          translationParams: [teams.name, "3 months"],
          cost: 30,
          quantity: 1,
          hideBreakdown: true,
        },
      },
      cadence: "annually",
      estimatedTax: 2,
      credit: { translationKey: "premiumSubscriptionCredit", value: 10 },
    });
    expect(
      legacyCart({ ...base, form, upgradingFromPremium: true }).passwordManager.seats,
    ).toMatchObject({ hideBreakdown: true, translationKey: "passwordManagerPlanPrice" });
  });
});

describe("createRequestFields", () => {
  it("sends only the plan for Free organizations", () => {
    const form = emptyForm(PlanType.Free, ProductTierType.Free);
    expect(
      createRequestFields({
        ctx: context(),
        form,
        initiationPath: InitiationPath.NewOrganizationCreationInProduct,
        couponIds: [],
        trialLength: undefined,
      }),
    ).toEqual({
      planType: PlanType.Free,
      initiationPath: InitiationPath.NewOrganizationCreationInProduct,
      useSecretsManager: false,
    });
  });

  it("sends add-ons, Secrets Manager, coupons, and trial length for paid plans", () => {
    const form = {
      ...emptyForm(PlanType.EnterpriseAnnually, ProductTierType.Enterprise),
      additionalSeats: 5,
      additionalStorage: 1,
      premiumAccessAddon: true,
      secretsManager: { enabled: true, userSeats: 2, additionalServiceAccounts: 3 },
    };
    expect(
      createRequestFields({
        ctx: context(),
        form,
        initiationPath: InitiationPath.SecretsManagerTrialFromMarketingWebsite,
        couponIds: ["c1"],
        trialLength: 0,
      }),
    ).toEqual({
      planType: PlanType.EnterpriseAnnually,
      initiationPath: InitiationPath.SecretsManagerTrialFromMarketingWebsite,
      additionalSeats: 5,
      additionalStorageGb: 1,
      premiumAccessAddon: true,
      useSecretsManager: true,
      additionalSmSeats: 2,
      additionalServiceAccounts: 3,
      coupons: ["c1"],
      trialLength: 0,
    });
  });
});

describe("createOrganizationParams", () => {
  it("defaults to Free in-product creation", () => {
    expect(createOrganizationParams({})).toEqual({
      plan: PlanType.Free,
      productTier: ProductTierType.Free,
      secretsManager: false,
      trialLength: undefined,
      initiationPath: InitiationPath.NewOrganizationCreationInProduct,
    });
  });

  it.each([
    ["families", PlanType.FamiliesAnnually, ProductTierType.Families],
    ["teams", PlanType.TeamsAnnually, ProductTierType.Teams],
    ["teamsStarter", PlanType.TeamsStarter, ProductTierType.TeamsStarter],
    ["enterprise", PlanType.EnterpriseAnnually, ProductTierType.Enterprise],
  ])("maps plan=%s", (name, planType, productTier) => {
    expect(createOrganizationParams({ plan: name })).toMatchObject({ plan: planType, productTier });
  });

  it("maps a numeric productTier like Angular's loose comparison", () => {
    expect(
      createOrganizationParams({ productTier: String(ProductTierType.Enterprise) }),
    ).toMatchObject({ plan: PlanType.EnterpriseAnnually });
  });

  it("treats a product param as a marketing trial and parses the trial length", () => {
    expect(
      createOrganizationParams({ plan: "teams", product: "1", trialLength: "14" }),
    ).toMatchObject({
      secretsManager: true,
      trialLength: 14,
      initiationPath: InitiationPath.SecretsManagerTrialFromMarketingWebsite,
    });
    expect(createOrganizationParams({ product: "0" }).initiationPath).toBe(
      InitiationPath.PasswordManagerTrialFromMarketingWebsite,
    );
  });
});
