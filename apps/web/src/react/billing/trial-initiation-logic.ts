import {
  InitiationPath,
  PlanType,
  ProductTierType,
  ProductType,
} from "@bitwarden/common/billing/enums";
import { RouteParams } from "@bitwarden/react-core";

import { DEFAULT_TRIAL_LENGTH_DAYS } from "../../app/billing/constants";
import {
  Cadence,
  Cadences,
  Trial,
} from "../../app/billing/trial-initiation/trial-billing-step/trial-billing-step.service";

/**
 * Framework-neutral rules of `CompleteTrialInitiationComponent`, `TrialBillingStepComponent` and
 * the `app-vertical-stepper`. Each function names the Angular member it replaces.
 */

/** `stepperProductTypes` */
const STEPPER_PRODUCT_TIERS: ProductTierType[] = [
  ProductTierType.Teams,
  ProductTierType.Enterprise,
  ProductTierType.Families,
];

/** `validProducts` */
const VALID_PRODUCTS: ProductType[] = [ProductType.PasswordManager, ProductType.SecretsManager];

/** The component fields the `queryParams` subscription writes. */
export type TrialParams = {
  email: string;
  billingEmail: string;
  emailVerificationToken?: string;
  salesAssistedToken?: string;
  product: ProductType;
  /** Only set when the stepper is used; `undefined` otherwise, as in Angular. */
  productTier?: ProductTierType;
  orgLabel: string;
  useTrialStepper: boolean;
  trialLength: number;
  paymentOptional: boolean;
};

export const INITIAL_TRIAL_PARAMS: TrialParams = {
  email: "",
  billingEmail: "",
  product: ProductType.PasswordManager,
  orgLabel: "",
  useTrialStepper: false,
  trialLength: DEFAULT_TRIAL_LENGTH_DAYS,
  paymentOptional: false,
};

/**
 * The `route.queryParams` subscription in `ngOnInit`. Angular mutates the component on every
 * emission, so fields a later emission does not set keep their previous value (email, tokens,
 * product tier, and `useTrialStepper`, which is never reset to `false`).
 */
export function applyTrialQueryParams(previous: TrialParams, qParams: RouteParams): TrialParams {
  const next = { ...previous };
  if (qParams.email != null && qParams.email.indexOf("@") > -1) {
    next.email = qParams.email;
    next.billingEmail = qParams.email;
  }
  if (qParams.token != null) {
    next.emailVerificationToken = qParams.token;
  }
  if (qParams.salesAssistedToken != null) {
    next.salesAssistedToken = qParams.salesAssistedToken;
  }

  const product = parseInt(qParams.product);
  next.product = VALID_PRODUCTS.includes(product) ? product : ProductType.PasswordManager;

  const productTierParam = parseInt(qParams.productTier) as ProductTierType;
  const showPasswordManagerStepper = STEPPER_PRODUCT_TIERS.includes(productTierParam);
  const showSecretsManagerStepper = next.product === ProductType.SecretsManager;
  if ((showPasswordManagerStepper || showSecretsManagerStepper) && !isNaN(productTierParam)) {
    next.productTier = productTierParam;
    next.orgLabel = planTypeDisplay(productTierParam);
    next.useTrialStepper = true;
  }

  // Validation of the trial length is done in the backend.
  next.trialLength = qParams.trialLength
    ? parseInt(qParams.trialLength)
    : DEFAULT_TRIAL_LENGTH_DAYS;
  next.paymentOptional = qParams.paymentOptional === "true";
  return next;
}

/** `planTypeDisplay` */
export function planTypeDisplay(productTier: ProductTierType | undefined): string {
  switch (productTier) {
    case ProductTierType.Teams:
      return "Teams";
    case ProductTierType.Enterprise:
      return "Enterprise";
    case ProductTierType.Families:
      return "Families";
    default:
      return "";
  }
}

/** `planInfoLabel`: the i18n key, or `null` for the empty label. */
export function planInfoLabelKey(productTier: ProductTierType | undefined): string | null {
  switch (productTier) {
    case ProductTierType.Teams:
      return "enterTeamsOrgInfo";
    case ProductTierType.Enterprise:
      return "enterEnterpriseOrgInfo";
    case ProductTierType.Families:
      return "enterFamiliesOrgInfo";
    default:
      return null;
  }
}

/** `getPlanType` (no-payment trial) */
export function trialPlanType(productTier: ProductTierType | undefined): PlanType {
  switch (productTier) {
    case ProductTierType.Teams:
      return PlanType.TeamsAnnually;
    case ProductTierType.Enterprise:
      return PlanType.EnterpriseAnnually;
    case ProductTierType.Families:
      return PlanType.FamiliesAnnually;
    case ProductTierType.Free:
      return PlanType.Free;
    default:
      return PlanType.EnterpriseAnnually;
  }
}

/** `isSecretsManagerFree` */
export function isSecretsManagerFree(params: TrialParams): boolean {
  return (
    params.product === ProductType.SecretsManager && params.productTier === ProductTierType.Free
  );
}

/** `showBillingStep` */
export function showBillingStep(params: TrialParams): boolean {
  return !params.paymentOptional && !isSecretsManagerFree(params);
}

/** `orgNameEntrySubmit`: skip payment when the URL makes it optional and there is a trial. */
export function skipsPayment(params: TrialParams): boolean {
  return params.paymentOptional && params.trialLength > 0;
}

/** The initiation path of `createOrganizationOnTrial`. */
export function noPaymentInitiationPath(params: TrialParams): InitiationPath {
  return params.salesAssistedToken
    ? InitiationPath.SalesAssistedTrialFromAdminPortal
    : params.product === ProductType.SecretsManager
      ? InitiationPath.SecretsManagerTrialFromMarketingWebsite
      : InitiationPath.PasswordManagerTrialFromMarketingWebsite;
}

/** `trial` getter, the input of the billing step. */
export function trialFor(params: TrialParams, name: string): Trial {
  return {
    organization: { name, email: params.billingEmail },
    product: params.product === ProductType.PasswordManager ? "passwordManager" : "secretsManager",
    tier:
      params.productTier === ProductTierType.Families
        ? "families"
        : params.productTier === ProductTierType.Teams
          ? "teams"
          : "enterprise",
    length: params.trialLength,
  };
}

/** Angular `TitleCasePipe`: upper-cases the first letter of each word, lower-cases the rest. */
export function titleCase(value: string): string {
  return value.replace(/\S+/g, (word) => word[0].toUpperCase() + word.substring(1).toLowerCase());
}

/** `selectionDescription$`: the raw price, not currency-formatted. */
export function cadenceDescription(
  price: number,
  cadence: Cadence,
  t: (key: string) => string,
): string {
  return cadence === Cadences.Annually
    ? `${t("annual")} ($${price}/${t("yr")})`
    : `${t("monthly")} ($${price}/${t("monthAbbr")})`;
}

// ---------------------------------------------------------------------------------------------
// `app-vertical-stepper` (a linear `CdkStepper` whose steps have no `stepControl`).

export type StepperState = {
  selectedIndex: number;
  /** `CdkStep.interacted`; without a `stepControl` it is also `completed`. */
  interacted: boolean[];
};

export type StepSelectionChange = { selectedIndex: number; previouslySelectedIndex: number };

export const initialStepperState = (count: number): StepperState => ({
  selectedIndex: 0,
  interacted: Array<boolean>(count).fill(false),
});

/**
 * `CdkStepper.selectedIndex` setter in linear mode. Leaving a step marks it interacted even when
 * the move is refused; a move needs every earlier step completed and, backwards, an editable
 * target.
 */
export function selectStep(
  state: StepperState,
  index: number,
  editable: boolean[],
): { state: StepperState; change: StepSelectionChange | null } {
  if (index === state.selectedIndex || index < 0 || index >= state.interacted.length) {
    return { state, change: null };
  }
  const interacted = state.interacted.map((value, i) => value || i === state.selectedIndex);
  const earlierComplete = interacted.slice(0, index).every(Boolean);
  if (!earlierComplete || (index < state.selectedIndex && !editable[index])) {
    return { state: { ...state, interacted }, change: null };
  }
  return {
    state: { selectedIndex: index, interacted },
    change: { selectedIndex: index, previouslySelectedIndex: state.selectedIndex },
  };
}

/** `VerticalStepperComponent.isStepDisabled` */
export function isStepDisabled(state: StepperState, index: number): boolean {
  if (state.selectedIndex !== index) {
    return state.selectedIndex === index - 1 ? !state.interacted[index - 1] : true;
  }
  return false;
}
