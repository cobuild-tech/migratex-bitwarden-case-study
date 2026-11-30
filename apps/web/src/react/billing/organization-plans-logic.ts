/**
 * Framework-neutral rules of `OrganizationPlansComponent` for the organization creation flow
 * (`/create-organization`, `/settings/add-plan`, and the Families sponsorship flow). Each function
 * names the Angular member it replaces.
 *
 * The upgrade (`organizationId`/`currentPlan`) and provider (`providerId`) inputs are not ported:
 * the only host that set them is the unreachable `app-change-plan` wrapper and no template passes
 * `providerId` (see decisions.md, u21 Package f). With them gone, `currentPlan`, `organization`,
 * `sub` and `provider` are always null, and the branches that depended on them collapse.
 */
import { InitiationPath, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { Cart } from "@bitwarden/pricing/types/cart";
import { Discount, DiscountTypes } from "@bitwarden/pricing/types/discount";
import { ValidationErrors, ValidatorFn, Validators } from "@bitwarden/react-components";

import {
  OrganizationSubscriptionPlan,
  OrganizationSubscriptionPurchase,
} from "../../app/billing/types";

/** `_familyPlan`: always `FamiliesAnnually` once `ngOnInit` runs. */
export const FAMILY_PLAN = PlanType.FamiliesAnnually;

export type SecretsManagerFields = {
  enabled: boolean;
  userSeats: number | null;
  additionalServiceAccounts: number | null;
};

/** `formGroup` value, including the nested `secretsManager` group. */
export type PlansForm = {
  name: string;
  billingEmail: string;
  businessOwned: boolean;
  premiumAccessAddon: boolean;
  additionalStorage: number | null;
  additionalSeats: number | null;
  plan: PlanType;
  productTier: ProductTierType;
  secretsManager: SecretsManagerFields;
};

export type PlansContext = {
  passwordManagerPlans: PlanResponse[];
  secretsManagerPlans: PlanResponse[];
  acceptingSponsorship: boolean;
  showFree: boolean;
};

export type PlansInputs = {
  initialPlan: PlanType;
  initialProductTier: ProductTierType;
  enableSecretsManagerByDefault: boolean;
  selfHosted: boolean;
  /** `OrganizationInformationComponent.ngOnInit` fills an empty billing email with this. */
  accountEmail?: string | null;
};

/** `formGroup` defaults, with `plan`/`productTier` from the initial inputs. */
export function emptyForm(initialPlan: PlanType, initialProductTier: ProductTierType): PlansForm {
  return {
    name: "",
    billingEmail: "",
    businessOwned: false,
    premiumAccessAddon: false,
    additionalStorage: 0,
    additionalSeats: 0,
    plan: initialPlan,
    productTier: initialProductTier,
    // `secretsManagerSubscribeFormFactory`
    secretsManager: { enabled: false, userSeats: 1, additionalServiceAccounts: 0 },
  };
}

/** `planIsEnabled` */
const planIsEnabled = (plan: PlanResponse) => !plan.disabled && !plan.legacyYear;

/** `selectedPlan` */
export const selectedPlan = (ctx: PlansContext, form: PlansForm) =>
  ctx.passwordManagerPlans.find((plan) => plan.type === form.plan);

/** `selectedSecretsManagerPlan` */
export const selectedSecretsManagerPlan = (ctx: PlansContext, form: PlansForm) =>
  ctx.secretsManagerPlans.find((plan) => plan.type === form.plan);

/** `planOffersSecretsManager` */
export const planOffersSecretsManager = (ctx: PlansContext, form: PlansForm) =>
  selectedSecretsManagerPlan(ctx, form) != null;

const byDisplayOrder = (a: PlanResponse, b: PlanResponse) =>
  a.displaySortOrder - b.displaySortOrder;

/** `selectableProducts`: the product tier radios. */
export function selectableProducts(ctx: PlansContext, form: PlansForm): PlanResponse[] {
  if (ctx.acceptingSponsorship) {
    const familyPlan = ctx.passwordManagerPlans.find((plan) => plan.type === FAMILY_PLAN);
    return familyPlan ? [familyPlan] : [];
  }
  return ctx.passwordManagerPlans
    .filter(
      (plan) =>
        plan.type !== PlanType.Custom &&
        (!form.businessOwned || plan.canBeUsedByBusiness) &&
        (plan.productTier !== ProductTierType.Free || ctx.showFree) &&
        (plan.isAnnual ||
          plan.productTier === ProductTierType.Free ||
          plan.productTier === ProductTierType.TeamsStarter) &&
        (plan.productTier !== ProductTierType.Families || plan.type === FAMILY_PLAN) &&
        planIsEnabled(plan),
    )
    .sort(byDisplayOrder);
}

/** `selectablePlans`: the billing interval radios for the selected tier. */
export function selectablePlans(ctx: PlansContext, productTier: ProductTierType): PlanResponse[] {
  return ctx.passwordManagerPlans
    .filter(
      (plan) =>
        plan.productTier === productTier &&
        (plan.productTier !== ProductTierType.Families || plan.type === FAMILY_PLAN) &&
        planIsEnabled(plan),
    )
    .sort(byDisplayOrder);
}

/** `teamsStarterPlanIsAvailable` */
export const teamsStarterPlanIsAvailable = (ctx: PlansContext, productTier: ProductTierType) =>
  selectablePlans(ctx, productTier).some((plan) => plan.type === PlanType.TeamsStarter);

/**
 * `changedProduct` and its `handle*` helpers: select the tier's first plan and reset the add-ons.
 * Without a current plan or organization, storage resets to 0, seats to 1 (0 without a seats
 * option) and enabled Secrets Manager to 1 seat and 0 machine accounts.
 */
export function changedProduct(ctx: PlansContext, form: PlansForm): PlansForm {
  const plan = selectablePlans(ctx, form.productTier)[0];
  if (!plan) {
    return form;
  }
  const pm = plan.PasswordManager;
  return {
    ...form,
    plan: plan.type,
    premiumAccessAddon: !pm.hasPremiumAccessOption,
    additionalStorage: 0,
    additionalSeats: pm.hasAdditionalSeatsOption ? 1 : 0,
    secretsManager: form.secretsManager.enabled
      ? { ...form.secretsManager, userSeats: 1, additionalServiceAccounts: 0 }
      : form.secretsManager,
  };
}

/**
 * The form after `ngOnInit` (creation flow): `loadPlanData`'s business-owned default,
 * `setInitialPlanSelection`, `changedProduct`, `enableSecretsManagerByDefault`, and
 * `OrganizationInformationComponent`'s billing email default.
 */
export function initialForm(ctx: PlansContext, inputs: PlansInputs): PlansForm {
  let form = emptyForm(inputs.initialPlan, inputs.initialProductTier);
  if (
    !inputs.selfHosted &&
    (form.productTier === ProductTierType.Enterprise || form.productTier === ProductTierType.Teams)
  ) {
    form.businessOwned = true;
  }
  if (!inputs.selfHosted) {
    form = changedProduct(ctx, form);
  }
  if (inputs.enableSecretsManagerByDefault && selectedSecretsManagerPlan(ctx, form)) {
    form = {
      ...form,
      secretsManager: { enabled: true, userSeats: 1, additionalServiceAccounts: 0 },
    };
  }
  if (!form.billingEmail && inputs.accountEmail) {
    form = { ...form, billingEmail: inputs.accountEmail };
  }
  return form;
}

/**
 * The template renders the "User seats" field with a `required` attribute for seat-only plans,
 * which adds Angular's `RequiredValidator` to `additionalSeats` while it is shown.
 */
export const seatsFieldRequired = (plan: PlanResponse | undefined, upgradingFromPremium: boolean) =>
  !!plan &&
  plan.productTier !== ProductTierType.Free &&
  plan.PasswordManager.hasAdditionalSeatsOption &&
  !plan.PasswordManager.baseSeats &&
  !upgradingFromPremium;

/** The validators `formGroup` and `secretsManagerSubscribeFormFactory` declare, per control. */
export const plansValidators = {
  name: [Validators.required, Validators.maxLength(50)],
  billingEmail: [Validators.email, Validators.required],
  additionalStorage: [Validators.min(0), Validators.max(99)],
  additionalSeats: [Validators.min(0), Validators.max(100000)],
  additionalSeatsRequired: [Validators.required, Validators.min(0), Validators.max(100000)],
  smUserSeats: [Validators.required, Validators.min(1), Validators.max(100000)],
  smServiceAccounts: [Validators.required, Validators.min(0), Validators.max(100000)],
};

export type PlansErrors = Partial<
  Record<
    | "name"
    | "billingEmail"
    | "additionalStorage"
    | "additionalSeats"
    | "smUserSeats"
    | "smServiceAccounts",
    ValidationErrors
  >
>;

const run = (validators: ValidatorFn[], value: unknown) => {
  for (const validator of validators) {
    const errors = validator({ value });
    if (errors) {
      return errors;
    }
  }
  return undefined;
};

/**
 * `formGroup.errors` per control. Secrets Manager seats are only validated while subscribed:
 * `SecretsManagerSubscribeComponent` disables them otherwise.
 */
export function plansErrors(form: PlansForm, seatsRequired: boolean): PlansErrors {
  const errors: PlansErrors = {
    name: run(plansValidators.name, form.name),
    billingEmail: run(plansValidators.billingEmail, form.billingEmail),
    additionalStorage: run(plansValidators.additionalStorage, form.additionalStorage),
    additionalSeats: run(
      seatsRequired ? plansValidators.additionalSeatsRequired : plansValidators.additionalSeats,
      form.additionalSeats,
    ),
  };
  if (form.secretsManager.enabled) {
    errors.smUserSeats = run(plansValidators.smUserSeats, form.secretsManager.userSeats);
    errors.smServiceAccounts = run(
      plansValidators.smServiceAccounts,
      form.secretsManager.additionalServiceAccounts,
    );
  }
  return Object.fromEntries(Object.entries(errors).filter(([, value]) => value != null));
}

/** `showTaxIdField` */
export const showTaxIdField = (productTier: ProductTierType) =>
  productTier !== ProductTierType.Free && productTier !== ProductTierType.Families;

/** `freeTrial` */
export const freeTrial = (plan: PlanResponse | undefined, trialLength: number | undefined) =>
  (trialLength ?? plan?.trialPeriodDays ?? 0) > 0;

/** `familiesSponsorshipDiscount` */
export function familiesSponsorshipDiscount(ctx: PlansContext): number {
  if (!ctx.acceptingSponsorship) {
    return 0;
  }
  return (
    ctx.passwordManagerPlans.find((plan) => plan.type === FAMILY_PLAN)?.PasswordManager.basePrice ??
    0
  );
}

/** `seatPriceMonthly` */
export const seatPriceMonthly = (plan: PlanResponse) =>
  plan.isAnnual ? plan.PasswordManager.seatPrice / 12 : plan.PasswordManager.seatPrice;

/** `additionalStoragePriceMonthly` */
export const additionalStoragePriceMonthly = (plan: PlanResponse) =>
  plan.isAnnual
    ? plan.PasswordManager.additionalStoragePricePerGb / 12
    : plan.PasswordManager.additionalStoragePricePerGb;

/** `additionalStorageTotal` */
export const additionalStorageTotal = (plan: PlanResponse, additionalStorage: number | null) =>
  plan.PasswordManager.hasAdditionalStorageOption
    ? plan.PasswordManager.additionalStoragePricePerGb * Math.abs(additionalStorage || 0)
    : 0;

/** `passwordManagerSeatTotal` */
export const passwordManagerSeatTotal = (plan: PlanResponse, seats: number | null) =>
  plan.PasswordManager.hasAdditionalSeatsOption
    ? plan.PasswordManager.seatPrice * Math.abs(seats || 0)
    : 0;

/** `paymentDesc` as an i18n key and its argument. */
export function paymentDescription(args: {
  acceptingSponsorship: boolean;
  vfo1: boolean;
  plan: PlanResponse | undefined;
  trialLength: number | undefined;
  upgradingFromPremium: boolean;
  defaultTrialLength: number;
}): { key: string; arg?: number; intervalKey?: "year" | "month" } {
  if (args.acceptingSponsorship) {
    return { key: args.vfo1 ? "paymentSponsoredFamilyVault" : "paymentSponsored" };
  }
  if (freeTrial(args.plan, args.trialLength) && !args.upgradingFromPremium) {
    return {
      key: "paymentChargedWithTrialSpecificLength",
      arg: args.trialLength ?? args.plan?.trialPeriodDays ?? args.defaultTrialLength,
    };
  }
  return { key: "paymentCharged", intervalKey: args.plan?.isAnnual ? "year" : "month" };
}

/** `getPlanFromLegacyEnum` */
export function planFromLegacyEnum(plan: PlanType): OrganizationSubscriptionPlan {
  switch (plan) {
    case PlanType.FamiliesAnnually:
    case PlanType.FamiliesAnnually2025:
      return { tier: "families", cadence: "annually" };
    case PlanType.TeamsMonthly:
      return { tier: "teams", cadence: "monthly" };
    case PlanType.TeamsAnnually:
      return { tier: "teams", cadence: "annually" };
    case PlanType.EnterpriseMonthly:
      return { tier: "enterprise", cadence: "monthly" };
    case PlanType.EnterpriseAnnually:
      return { tier: "enterprise", cadence: "annually" };
    default:
      throw new Error(`Unsupported plan type: ${plan}`);
  }
}

/** `buildOrganizationPurchase` */
export function organizationPurchase(
  ctx: PlansContext,
  form: PlansForm,
  additionalStorage: number,
  sponsored: boolean,
): OrganizationSubscriptionPurchase {
  const plan = selectedPlan(ctx, form)!;
  return {
    ...planFromLegacyEnum(form.plan),
    passwordManager: {
      seats: plan.PasswordManager.hasAdditionalSeatsOption ? (form.additionalSeats ?? 0) : 1,
      additionalStorage,
      sponsored,
    },
    secretsManager:
      planOffersSecretsManager(ctx, form) && form.secretsManager.enabled
        ? {
            seats: form.secretsManager.userSeats ?? 0,
            additionalServiceAccounts: form.secretsManager.additionalServiceAccounts ?? 0,
            standalone: false,
          }
        : undefined,
  };
}

/** `refreshPreviewCart`'s guard: no server preview for Free and Teams Starter. */
export const previewSkipped = (plan: PlanResponse | undefined) =>
  !plan || plan.type === PlanType.Free || plan.productTier === ProductTierType.TeamsStarter;

/** `withSponsorshipDiscount`: re-price the sponsored seat line and add the sponsorship discount. */
export function withSponsorshipDiscount(cart: Cart, sponsorshipDiscount: number): Cart {
  const seats = cart.passwordManager.seats;
  if (!seats || sponsorshipDiscount <= 0) {
    return cart;
  }
  return {
    ...cart,
    passwordManager: {
      ...cart.passwordManager,
      seats: { ...seats, cost: sponsorshipDiscount },
    },
    discounts: [
      ...(cart.discounts ?? []),
      { type: DiscountTypes.AmountOff, value: sponsorshipDiscount, amount: sponsorshipDiscount },
    ],
  };
}

export type ProrationPreview = {
  tax: number;
  total: number;
  credit: number;
  newPlanProratedMonths: number;
  newPlanProratedAmount: number;
};

/** The `cart` computed signal when no server preview cart is available. */
export function legacyCart(args: {
  ctx: PlansContext;
  form: PlansForm;
  upgradingFromPremium: boolean;
  previewInvoice: ProrationPreview | null;
  estimatedTax: number;
  cartDiscounts: Discount[] | undefined;
}): Cart {
  const { ctx, form, previewInvoice, estimatedTax } = args;
  const plan = selectedPlan(ctx, form);
  if (!plan) {
    return {
      passwordManager: {
        seats: { translationKey: "passwordManager", cost: 0, quantity: 1, hideBreakdown: true },
      },
      cadence: "annually",
      estimatedTax,
    };
  }
  const pm = plan.PasswordManager;
  const cadence = plan.isAnnual ? "annually" : "monthly";
  const hasAdditionalSeats = pm.hasAdditionalSeatsOption && !!form.additionalSeats;
  const pmBaseCost = hasAdditionalSeats ? pm.seatPrice : pm.basePrice;
  const totalSeats = hasAdditionalSeats ? (form.additionalSeats ?? 0) : 1;

  if (args.upgradingFromPremium) {
    if (!previewInvoice) {
      return {
        passwordManager: {
          seats: {
            translationKey: "passwordManagerPlanPrice",
            cost: pmBaseCost,
            quantity: totalSeats,
            hideBreakdown: true,
          },
        },
        cadence,
        estimatedTax: 0,
      };
    }
    const months = previewInvoice.newPlanProratedMonths;
    return {
      passwordManager: {
        seats: {
          translationKey: "planProratedMembershipInMonths",
          translationParams: [plan.name, `${months} month${months > 1 ? "s" : ""}`],
          cost: previewInvoice.newPlanProratedAmount,
          quantity: 1,
          hideBreakdown: true,
        },
      },
      cadence,
      estimatedTax: previewInvoice.tax,
      credit: { translationKey: "premiumSubscriptionCredit", value: previewInvoice.credit },
    };
  }

  const cart: Cart = {
    passwordManager: {
      seats: {
        translationKey: "passwordManagerPlanPrice",
        cost:
          pmBaseCost +
          (pm.hasPremiumAccessOption && form.premiumAccessAddon ? pm.premiumAccessOptionPrice : 0),
        quantity: totalSeats,
      },
    },
    cadence,
    estimatedTax,
  };

  const sponsorshipDiscount = familiesSponsorshipDiscount(ctx);
  cart.discounts =
    ctx.acceptingSponsorship && sponsorshipDiscount > 0
      ? [{ type: DiscountTypes.AmountOff, value: sponsorshipDiscount }]
      : args.cartDiscounts;

  if (pm.hasAdditionalStorageOption && (form.additionalStorage ?? 0) > 0) {
    cart.passwordManager.additionalStorage = {
      translationKey: "additionalStorageGb",
      cost: pm.additionalStoragePricePerGb,
      quantity: form.additionalStorage ?? 0,
    };
  }

  const smPlan = selectedSecretsManagerPlan(ctx, form);
  if (smPlan && form.secretsManager.enabled) {
    const sm = smPlan.SecretsManager;
    const userSeats = form.secretsManager.userSeats ?? 0;
    const serviceAccounts = form.secretsManager.additionalServiceAccounts ?? 0;
    cart.secretsManager = {
      seats: {
        translationKey: "secretsManagerPlanPrice",
        cost: sm.seatPrice,
        quantity: sm.baseSeats + (sm.hasAdditionalSeatsOption && userSeats > 0 ? userSeats : 0),
      },
    };
    if (sm.hasAdditionalServiceAccountOption && serviceAccounts > 0) {
      cart.secretsManager.additionalServiceAccounts = {
        translationKey: "additionalServiceAccounts",
        cost: sm.additionalPricePerServiceAccount,
        quantity: serviceAccounts,
      };
    }
  }
  return cart;
}

/** The plan and add-on fields `createCloudHosted` and `buildSecretsManagerRequest` set. */
export type CreateRequestFields = {
  planType: PlanType;
  initiationPath: InitiationPath;
  additionalSeats?: number;
  additionalStorageGb?: number;
  premiumAccessAddon?: boolean;
  useSecretsManager: boolean;
  additionalSmSeats?: number;
  additionalServiceAccounts?: number;
  coupons?: string[];
  trialLength?: number;
};

export function createRequestFields(args: {
  ctx: PlansContext;
  form: PlansForm;
  initiationPath: InitiationPath;
  couponIds: string[];
  trialLength: number | undefined;
}): CreateRequestFields {
  const { ctx, form } = args;
  const plan = selectedPlan(ctx, form)!;
  const fields: CreateRequestFields = {
    planType: plan.type,
    initiationPath: args.initiationPath,
    useSecretsManager: planOffersSecretsManager(ctx, form) && form.secretsManager.enabled,
  };
  if (plan.type !== PlanType.Free) {
    fields.additionalSeats = form.additionalSeats ?? 0;
    fields.additionalStorageGb = form.additionalStorage ?? 0;
    fields.premiumAccessAddon =
      plan.PasswordManager.hasPremiumAccessOption && form.premiumAccessAddon;
  }
  if (fields.useSecretsManager) {
    const sm = selectedSecretsManagerPlan(ctx, form)!.SecretsManager;
    if (sm.hasAdditionalSeatsOption) {
      fields.additionalSmSeats = form.secretsManager.userSeats ?? 0;
    }
    if (sm.hasAdditionalServiceAccountOption) {
      fields.additionalServiceAccounts = form.secretsManager.additionalServiceAccounts ?? 0;
    }
  }
  if (args.couponIds.length > 0) {
    fields.coupons = args.couponIds;
  }
  if (args.trialLength !== undefined) {
    fields.trialLength = args.trialLength;
  }
  return fields;
}

/** `CreateOrganizationComponent.ngOnInit`: the plan, tier, trial and origin from query params. */
export function createOrganizationParams(query: Record<string, string | undefined>): {
  plan: PlanType;
  productTier: ProductTierType;
  secretsManager: boolean;
  trialLength: number | undefined;
  initiationPath: InitiationPath;
} {
  let plan = PlanType.Free;
  let productTier = ProductTierType.Free;
  // Angular compared `qParams.productTier == ProductTierType.X`, i.e. the string to the number.
  const tier = query.productTier;
  const tierIs = (value: ProductTierType) => tier != null && tier == (value as unknown as string);
  if (query.plan === "families" || tierIs(ProductTierType.Families)) {
    plan = PlanType.FamiliesAnnually;
    productTier = ProductTierType.Families;
  } else if (query.plan === "teams" || tierIs(ProductTierType.Teams)) {
    plan = PlanType.TeamsAnnually;
    productTier = ProductTierType.Teams;
  } else if (query.plan === "teamsStarter" || tierIs(ProductTierType.TeamsStarter)) {
    plan = PlanType.TeamsStarter;
    productTier = ProductTierType.TeamsStarter;
  } else if (query.plan === "enterprise" || tierIs(ProductTierType.Enterprise)) {
    plan = PlanType.EnterpriseAnnually;
    productTier = ProductTierType.Enterprise;
  }
  // `qParams.product == ProductType.SecretsManager` (1)
  const secretsManager = query.product != null && query.product == "1";
  let initiationPath: InitiationPath = InitiationPath.NewOrganizationCreationInProduct;
  if (query.product != null) {
    initiationPath = secretsManager
      ? InitiationPath.SecretsManagerTrialFromMarketingWebsite
      : InitiationPath.PasswordManagerTrialFromMarketingWebsite;
  }
  return {
    plan,
    productTier,
    secretsManager,
    trialLength: query.trialLength ? parseInt(query.trialLength) : undefined,
    initiationPath,
  };
}
