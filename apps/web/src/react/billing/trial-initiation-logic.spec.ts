import {
  InitiationPath,
  PlanType,
  ProductTierType,
  ProductType,
} from "@bitwarden/common/billing/enums";

import {
  applyTrialQueryParams,
  cadenceDescription,
  INITIAL_TRIAL_PARAMS,
  initialStepperState,
  isStepDisabled,
  noPaymentInitiationPath,
  planInfoLabelKey,
  selectStep,
  showBillingStep,
  skipsPayment,
  titleCase,
  trialFor,
  trialPlanType,
} from "./trial-initiation-logic";

const apply = (q: Record<string, string>) => applyTrialQueryParams(INITIAL_TRIAL_PARAMS, q);

describe("applyTrialQueryParams", () => {
  it("reads a valid email into email and billing email, ignoring one without @", () => {
    expect(apply({ email: "a@b.com" })).toMatchObject({
      email: "a@b.com",
      billingEmail: "a@b.com",
    });
    expect(apply({ email: "nope" })).toMatchObject({ email: "", billingEmail: "" });
  });

  it("parses paymentOptional only for 'true'", () => {
    expect(apply({ paymentOptional: "true" }).paymentOptional).toBe(true);
    expect(apply({ paymentOptional: "false" }).paymentOptional).toBe(false);
    expect(apply({}).paymentOptional).toBe(false);
  });

  it("parses trialLength and defaults it to 7", () => {
    expect(apply({ trialLength: "14" }).trialLength).toBe(14);
    expect(apply({ trialLength: "0" }).trialLength).toBe(0);
    expect(apply({}).trialLength).toBe(7);
  });

  it("reads the email verification and sales-assisted tokens", () => {
    expect(apply({ token: "t", salesAssistedToken: "s" })).toMatchObject({
      emailVerificationToken: "t",
      salesAssistedToken: "s",
    });
  });

  it("defaults an invalid product to Password Manager", () => {
    expect(apply({ product: "9" }).product).toBe(ProductType.PasswordManager);
    expect(apply({ product: "1" }).product).toBe(ProductType.SecretsManager);
  });

  it("uses the stepper for Teams/Enterprise/Families and for any Secrets Manager tier", () => {
    expect(apply({ productTier: String(ProductTierType.Teams) })).toMatchObject({
      useTrialStepper: true,
      productTier: ProductTierType.Teams,
      orgLabel: "Teams",
    });
    expect(apply({ productTier: String(ProductTierType.Free) }).useTrialStepper).toBe(false);
    expect(apply({ product: "1", productTier: String(ProductTierType.Free) }).useTrialStepper).toBe(
      true,
    );
    expect(apply({ product: "1" }).useTrialStepper).toBe(false);
  });

  it("keeps fields a later emission does not set, as Angular's mutations do", () => {
    const first = apply({ email: "a@b.com", productTier: "2", token: "t" });
    const second = applyTrialQueryParams(first, { trialLength: "3" });
    expect(second).toMatchObject({
      email: "a@b.com",
      emailVerificationToken: "t",
      useTrialStepper: true,
      productTier: ProductTierType.Teams,
      trialLength: 3,
    });
  });
});

describe("trial rules", () => {
  it("showBillingStep hides billing for paymentOptional or Secrets Manager Free", () => {
    expect(showBillingStep(apply({ paymentOptional: "true" }))).toBe(false);
    expect(showBillingStep(apply({ productTier: "1" }))).toBe(true);
    expect(showBillingStep(apply({ product: "1", productTier: "0" }))).toBe(false);
  });

  it("skipsPayment needs paymentOptional and a positive trial", () => {
    expect(skipsPayment(apply({ paymentOptional: "true", trialLength: "7" }))).toBe(true);
    expect(skipsPayment(apply({ paymentOptional: "true", trialLength: "0" }))).toBe(false);
    expect(skipsPayment(apply({ paymentOptional: "false" }))).toBe(false);
  });

  it.each([
    [{}, InitiationPath.PasswordManagerTrialFromMarketingWebsite],
    [{ salesAssistedToken: "s" }, InitiationPath.SalesAssistedTrialFromAdminPortal],
    [{ product: "1" }, InitiationPath.SecretsManagerTrialFromMarketingWebsite],
    [{ product: "1", salesAssistedToken: "s" }, InitiationPath.SalesAssistedTrialFromAdminPortal],
  ])("noPaymentInitiationPath(%j)", (q, expected) => {
    expect(noPaymentInitiationPath(apply(q))).toBe(expected);
  });

  it("maps tiers to annual plan types, defaulting to Enterprise", () => {
    expect(trialPlanType(ProductTierType.Teams)).toBe(PlanType.TeamsAnnually);
    expect(trialPlanType(ProductTierType.Families)).toBe(PlanType.FamiliesAnnually);
    expect(trialPlanType(ProductTierType.Free)).toBe(PlanType.Free);
    expect(trialPlanType(undefined)).toBe(PlanType.EnterpriseAnnually);
  });

  it("planInfoLabelKey", () => {
    expect(planInfoLabelKey(ProductTierType.Enterprise)).toBe("enterEnterpriseOrgInfo");
    expect(planInfoLabelKey(undefined)).toBeNull();
  });

  it("trialFor builds the billing-step trial", () => {
    const params = apply({ email: "a@b.com", product: "1", productTier: "3", trialLength: "0" });
    expect(trialFor(params, "Acme")).toEqual({
      organization: { name: "Acme", email: "a@b.com" },
      product: "secretsManager",
      tier: "enterprise",
      length: 0,
    });
    expect(trialFor(apply({ productTier: "2" }), "x").tier).toBe("teams");
    expect(trialFor(apply({ productTier: "1" }), "x").tier).toBe("families");
  });

  it("titleCase matches Angular TitleCasePipe", () => {
    expect(titleCase("get STARTED now")).toBe("Get Started Now");
  });

  it("cadenceDescription uses the raw price", () => {
    const t = (key: string) => key;
    expect(cadenceDescription(48, "annually", t)).toBe("annual ($48/yr)");
    expect(cadenceDescription(4.5, "monthly", t)).toBe("monthly ($4.5/monthAbbr)");
  });
});

describe("linear vertical stepper", () => {
  const editable = [false, true, true, true];

  it("next marks the step interacted and moves forward", () => {
    const { state, change } = selectStep(initialStepperState(4), 1, editable);
    expect(state).toEqual({ selectedIndex: 1, interacted: [true, false, false, false] });
    expect(change).toEqual({ selectedIndex: 1, previouslySelectedIndex: 0 });
  });

  it("refuses to move back to a non-editable step but still marks the current one", () => {
    const { state, change } = selectStep(
      { selectedIndex: 1, interacted: [true, false, false, false] },
      0,
      editable,
    );
    expect(change).toBeNull();
    expect(state).toEqual({ selectedIndex: 1, interacted: [true, true, false, false] });
  });

  it("refuses to skip an incomplete step", () => {
    const { change } = selectStep(initialStepperState(4), 2, editable);
    expect(change).toBeNull();
  });

  it("isStepDisabled allows the current step and the next once the current is complete", () => {
    const state = { selectedIndex: 1, interacted: [true, false, false, false] };
    expect(isStepDisabled(state, 0)).toBe(true);
    expect(isStepDisabled(state, 1)).toBe(false);
    expect(isStepDisabled(state, 2)).toBe(true);
    expect(isStepDisabled({ ...state, interacted: [true, true, false, false] }, 2)).toBe(false);
  });
});
