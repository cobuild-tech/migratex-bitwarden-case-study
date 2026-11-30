import { OrganizationKeysRequest } from "@bitwarden/common/admin-console/models/request/organization-keys.request";
import { OrganizationUpgradeRequest } from "@bitwarden/common/admin-console/models/request/organization-upgrade.request";
import { PlanInterval, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";

import { OrganizationPlanChangePreviewRequest } from "../../app/billing/clients/invoice-preview.client";
import { BillingAddress } from "../../app/billing/payment/types";
import { OrganizationSubscriptionPlan } from "../../app/billing/types/organization-subscription";

/**
 * Framework-neutral rules of the legacy `ChangePlanDialogComponent`. Each function names the
 * Angular member it replaces so parity can be checked side by side.
 */

type OrganizationLike = {
  productTierType: ProductTierType;
  useSecretsManager: boolean;
  seats: number;
};

/** `additionalServiceAccount`: used machine accounts beyond the current plan's included ones. */
export const additionalServiceAccounts = (
  plan: PlanResponse | undefined,
  subscription: OrganizationSubscriptionResponse | undefined,
): number => {
  if (!plan?.SecretsManager) {
    return 0;
  }
  const used = (subscription?.smServiceAccounts || 0) - (subscription?.smServiceAccountsGrace || 0);
  return Math.max(0, used - (plan.SecretsManager.baseServiceAccount || 0));
};

/** `getPlanFromLegacyEnum`. */
export function legacyPlan(planType: PlanType): OrganizationSubscriptionPlan | undefined {
  switch (planType) {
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
      return undefined;
  }
}

/** `buildPlanChangePreviewRequest`. */
export const planChangeRequest = (
  plan: PlanResponse | undefined,
  address: BillingAddress | null,
): OrganizationPlanChangePreviewRequest | undefined => {
  const legacy = plan ? legacyPlan(plan.type) : undefined;
  if (!legacy || !address) {
    return undefined;
  }
  return {
    ...legacy,
    billingAddress: {
      country: address.country,
      postalCode: address.postalCode,
      taxId: address.taxId,
    },
  };
};

/** Stable identity for a preview request, matching the Angular signal's `equal` function. */
export const planChangeRequestKey = (request: OrganizationPlanChangePreviewRequest | undefined) =>
  request
    ? [
        request.tier,
        request.cadence,
        request.billingAddress.country,
        request.billingAddress.postalCode,
        request.billingAddress.taxId?.code ?? "",
        request.billingAddress.taxId?.value ?? "",
      ].join("|")
    : "";

/** `resolveHeaderName`'s `isSubscriptionCanceled`. */
export const isSubscriptionCancelled = (subscription: OrganizationSubscriptionResponse) =>
  !!subscription.subscription?.cancelled && subscription.plan.productTier !== ProductTierType.Free;

/** The `doSubmit` branch: restart instead of upgrade. */
export const restartsSubscription = (
  subscription: OrganizationSubscriptionResponse,
  organization: OrganizationLike,
) =>
  subscription.subscription?.status === "canceled" ||
  (!!subscription.subscription?.cancelled && organization.productTierType === ProductTierType.Free);

/** `submitButtonLabel`. */
export const submitLabelKey = (
  subscription: OrganizationSubscriptionResponse,
  organization: OrganizationLike,
) =>
  organization.productTierType !== ProductTierType.Free &&
  subscription.subscription?.status === "canceled"
    ? "restart"
    : "upgrade";

/** `isSecretsManagerTrial`: a schedule-derived discount is never an SM trial. */
export const isSecretsManagerTrial = (
  subscription: OrganizationSubscriptionResponse | undefined,
) => {
  if (subscription?.customerDiscount?.isFromSchedule) {
    return false;
  }
  return (
    subscription?.subscription?.items?.some((item) =>
      subscription.customerDiscount?.appliesTo?.includes(item.productId),
    ) ?? false
  );
};

/** `reSubscribablePlan`. */
export const resubscribablePlan = (current: PlanResponse, plans: PlanResponse[]) =>
  !current.disabled
    ? current
    : (plans.find(
        (plan) =>
          plan.productTier === current.productTier &&
          plan.isAnnual === current.isAnnual &&
          !plan.disabled,
      ) ?? current);

export type SelectableContext = {
  plans: PlanResponse[];
  current: PlanResponse;
  organization: OrganizationLike;
  interval: PlanInterval;
  cancelled: boolean;
  acceptingSponsorship: boolean;
  showFree: boolean;
};

/**
 * `selectableProducts`. The dialog never sets the `productTier` input, so the legacy
 * `businessOwned` control is always false and `canBeUsedByBusiness` never filters here.
 */
export function selectablePlans(context: SelectableContext): PlanResponse[] {
  const { plans, current, organization, interval, cancelled } = context;
  if (cancelled) {
    return [resubscribablePlan(current, plans)];
  }
  if (context.acceptingSponsorship) {
    const family = plans.find((plan) => plan.type === PlanType.FamiliesAnnually);
    return family ? [family] : [];
  }
  const result = plans.filter(
    (plan) =>
      plan.type !== PlanType.Custom &&
      (context.showFree || plan.productTier !== ProductTierType.Free) &&
      (plan.productTier === ProductTierType.Free ||
        plan.productTier === ProductTierType.TeamsStarter ||
        (interval === PlanInterval.Annually && plan.isAnnual) ||
        (interval === PlanInterval.Monthly && !plan.isAnnual)) &&
      (plan.productTier !== ProductTierType.Families || plan.type === PlanType.FamiliesAnnually) &&
      current.upgradeSortOrder < plan.upgradeSortOrder &&
      !plan.disabled &&
      !plan.legacyYear,
  );
  if (
    current.productTier === ProductTierType.Free &&
    interval === PlanInterval.Monthly &&
    !organization.useSecretsManager
  ) {
    // Shown as a disabled card: Families has no monthly cadence.
    const family = plans.find((plan) => plan.productTier === ProductTierType.Families);
    if (family) {
      result.push(family);
    }
  }
  if (organization.useSecretsManager && current.productTier === ProductTierType.Free) {
    const familyIndex = result.findIndex((plan) => plan.productTier === ProductTierType.Families);
    if (familyIndex !== -1) {
      result.splice(familyIndex, 1);
    }
  }
  if (current.productTier !== ProductTierType.Free) {
    result.push(current);
  }
  return result.sort((a, b) => a.displaySortOrder - b.displaySortOrder);
}

/** `selectPlan`'s guards: the current plan and monthly Families cannot be chosen. */
export const canSelectPlan = (
  plan: PlanResponse | undefined,
  current: PlanResponse,
  interval: PlanInterval,
  cancelled: boolean,
): plan is PlanResponse =>
  !!plan &&
  !(interval === PlanInterval.Monthly && plan.productTier === ProductTierType.Families) &&
  !(plan === current && !cancelled);

/**
 * `setInitialPlanSelection` and `planTypeChanged`: select the Enterprise card, keeping the
 * previous selection when it cannot be chosen. Angular threw on a missing Enterprise card and left
 * the dialog loading; React keeps the previous plan instead.
 */
export function enterpriseSelection(
  context: SelectableContext,
  previous: PlanResponse,
): PlanResponse {
  if (context.cancelled) {
    return resubscribablePlan(context.current, context.plans);
  }
  const enterprise = selectablePlans(context).find(
    (plan) => plan.productTier === ProductTierType.Enterprise,
  );
  return canSelectPlan(enterprise, context.current, context.interval, context.cancelled)
    ? enterprise
    : previous;
}

export type PlanCardState = "selected" | "notSelected" | "disabled";

/** `getPlanCardContainerClasses`'s state. */
export function planCardState(
  plan: PlanResponse,
  current: PlanResponse,
  selected: PlanResponse | undefined,
  interval: PlanInterval,
): PlanCardState {
  if (plan === current) {
    return "disabled";
  }
  if (plan === selected) {
    return "selected";
  }
  if (interval === PlanInterval.Monthly && plan.productTier === ProductTierType.Families) {
    return "disabled";
  }
  return "notSelected";
}

export type ChangePlanPricing = {
  storageGb: number;
  passwordManagerSeats: number;
  passwordManagerSeatTotal: number;
  additionalStorageTotal: number;
  passwordManagerSubtotal: number;
  secretsManagerSeatTotal: number;
  serviceAccounts: number;
  serviceAccountTotal: number;
  secretsManagerSubtotal: number;
  total: number;
};

/**
 * The legacy client-side estimate (`passwordManagerSubtotal`, `secretsManagerSubtotal`, `total`).
 * Angular cached the first Secrets Manager subtotal for the dialog's lifetime, so switching plans
 * kept the first plan's SM price; this recalculates it for the selected plan.
 */
export function changePlanPricing(input: {
  selected: PlanResponse;
  current: PlanResponse;
  subscription: OrganizationSubscriptionResponse;
  useSecretsManager: boolean;
  discount: number;
  estimatedTax: number;
}): ChangePlanPricing {
  const { selected, subscription } = input;
  const pm = selected.PasswordManager;
  const sm = selected.SecretsManager;
  const smTrial = isSecretsManagerTrial(subscription);
  const storageGb = Math.max(0, (subscription.maxStorageGb ?? 0) - pm.baseStorageGb);
  const passwordManagerSeatTotal =
    !pm.hasAdditionalSeatsOption || smTrial ? 0 : pm.seatPrice * Math.abs(subscription.seats || 0);
  const additionalStorageTotal = pm.hasAdditionalStorageOption
    ? pm.additionalStoragePricePerGb * storageGb
    : 0;
  const passwordManagerSubtotal =
    pm.basePrice +
    (pm.hasAdditionalSeatsOption ? passwordManagerSeatTotal : 0) +
    (pm.hasPremiumAccessOption ? pm.premiumAccessOptionPrice : 0) +
    additionalStorageTotal -
    input.discount;
  const serviceAccounts = additionalServiceAccounts(input.current, subscription);
  const secretsManagerSeatTotal = sm?.hasAdditionalSeatsOption
    ? sm.seatPrice * Math.abs(subscription.smSeats || 0)
    : 0;
  const serviceAccountTotal =
    sm?.hasAdditionalServiceAccountOption && serviceAccounts !== 0
      ? sm.additionalPricePerServiceAccount * serviceAccounts
      : 0;
  const secretsManagerSubtotal = sm
    ? sm.basePrice + secretsManagerSeatTotal + serviceAccountTotal
    : 0;
  return {
    storageGb,
    passwordManagerSeats:
      selected.productTier === ProductTierType.Families ? pm.baseSeats : subscription.seats,
    passwordManagerSeatTotal,
    additionalStorageTotal,
    passwordManagerSubtotal,
    secretsManagerSeatTotal,
    serviceAccounts,
    serviceAccountTotal,
    secretsManagerSubtotal,
    total:
      passwordManagerSubtotal +
      (input.useSecretsManager ? secretsManagerSubtotal : 0) +
      input.estimatedTax,
  };
}

/**
 * The legacy `premiumAccessAddon` control after `ngOnInit`: `changedProduct()` sets it to the
 * inverse of the first enabled plan's premium option, for the tier `upgradeFlowPrefillForm`
 * prefilled (Families when accepting a sponsorship, unchanged Free for Enterprise orgs). Later plan
 * selection never touched it.
 */
export function legacyPremiumAccessAddon(
  plans: PlanResponse[],
  current: PlanResponse,
  acceptingSponsorship: boolean,
): boolean {
  const enabled = (tier: ProductTierType) =>
    plans
      .filter((plan) => plan.productTier === tier && !plan.disabled && !plan.legacyYear)
      .sort((a, b) => a.displaySortOrder - b.displaySortOrder);
  let tier = ProductTierType.Free;
  if (acceptingSponsorship) {
    tier = ProductTierType.Families;
  } else if (current.productTier !== ProductTierType.Enterprise) {
    const next =
      current.productTier === ProductTierType.Free
        ? plans.find((plan) => plan.type === PlanType.FamiliesAnnually)
        : plans.find((plan) => plan.upgradeSortOrder == current.upgradeSortOrder + 1);
    tier = next?.productTier ?? tier;
    if (
      current.productTier === ProductTierType.Families &&
      !enabled(tier).some((plan) => plan.type === PlanType.TeamsStarter)
    ) {
      tier = plans.find((plan) => plan.type === PlanType.TeamsAnnually)?.productTier ?? tier;
    }
  }
  const first = enabled(tier)[0];
  return !first?.PasswordManager.hasPremiumAccessOption;
}

/** `updateOrganization`'s request, before the payment and key steps. */
export function buildUpgradeRequest(input: {
  selected: PlanResponse;
  current: PlanResponse;
  subscription: OrganizationSubscriptionResponse;
  organization: OrganizationLike;
  /** `showPayment`: the user chose "change payment method". */
  changingPaymentMethod: boolean;
  address: { country: string; postalCode: string };
  /** The legacy `premiumAccessAddon` control; see `legacyPremiumAccessAddon`. */
  premiumAccessAddon: boolean;
  keys?: OrganizationKeysRequest;
}): OrganizationUpgradeRequest {
  const { selected, subscription, organization } = input;
  const request = new OrganizationUpgradeRequest();
  if (selected.productTier !== ProductTierType.Families) {
    request.additionalSeats = subscription.seats;
  }
  if (subscription.maxStorageGb > selected.PasswordManager.baseStorageGb) {
    request.additionalStorageGb =
      subscription.maxStorageGb - selected.PasswordManager.baseStorageGb;
  }
  request.premiumAccessAddon =
    selected.PasswordManager.hasPremiumAccessOption && input.premiumAccessAddon;
  request.planType = selected.type;
  if (input.changingPaymentMethod) {
    request.billingAddressCountry = input.address.country;
    request.billingAddressPostalCode = input.address.postalCode;
  }
  request.useSecretsManager = organization.useSecretsManager;
  if (organization.useSecretsManager) {
    if (
      selected.SecretsManager?.hasAdditionalSeatsOption &&
      input.current.productTier === ProductTierType.Free
    ) {
      request.additionalSmSeats = organization.seats;
    } else {
      request.additionalSmSeats = subscription.smSeats;
      request.additionalServiceAccounts = additionalServiceAccounts(input.current, subscription);
    }
  }
  if (input.keys) {
    request.keys = input.keys;
  }
  return request;
}

/** `remainingTrialDays`. */
export const remainingTrialDays = (
  subscription: OrganizationSubscriptionResponse | undefined,
  now: number,
) => {
  const end = subscription?.subscription?.trialEndDate;
  if (subscription?.subscription?.status !== "trialing" || !end) {
    return 0;
  }
  return Math.max(0, Math.ceil((new Date(end).getTime() - now) / 86_400_000));
};
