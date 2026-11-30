import { Router } from "@angular/router";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";
import { createElement, forwardRef, useImperativeHandle } from "react";
import { of } from "rxjs";

import { PasswordInputResult, RegistrationFinishService } from "@bitwarden/auth/angular";
import { LoginStrategyServiceAbstraction } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationBillingServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-billing.service";
import { InitiationPath, PlanType } from "@bitwarden/common/billing/enums";
import { DiscountTierType } from "@bitwarden/common/billing/enums/discount-tier-type.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";

import { RouterService } from "../../app/core/router.service";
import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";
import { TrialBillingStepService } from "../../app/billing/trial-initiation/trial-billing-step/trial-billing-step.service";

import { renderWithServices } from "./billing-test-utils";
import { CompleteTrialInitiationPage, TrialConfirmationDetails } from "./complete-trial-initiation";
import { TrialBillingStep } from "./trial-billing-step";

type HostProps = {
  component: { name: string };
  inputs?: Record<string, unknown>;
  outputs?: Record<string, (v: never) => void>;
};
let passwordHost: HostProps | undefined;
jest.mock("../auth/input-password", () => ({
  InputPassword: (props: Record<string, unknown>) => {
    passwordHost = { component: { name: "InputPassword" }, inputs: props, outputs: props as never };
    return createElement("div", { "data-testid": "input-password" });
  },
}));
let tokenized: { type: string; token: string } | null = { type: "card", token: "tok_1" };
jest.mock("./enter-payment-method", () => ({
  emptyPaymentMethod: () => ({}),
  EnterPaymentMethod: forwardRef(function EnterPaymentMethod(_props, ref) {
    useImperativeHandle(ref, () => ({ validate: () => true, tokenize: async () => tokenized }));
    return createElement("div", { "data-testid": "enter-payment-method" });
  }),
}));

jest.mock("./enter-billing-address", () => {
  const actual = jest.requireActual("./enter-billing-address");
  return {
    ...actual,
    EnterBillingAddress: ({
      value,
      onChange,
      scenario,
    }: {
      value: { postalCode: string };
      onChange: (value: unknown) => void;
      scenario: { supportsTaxId: boolean };
    }) =>
      createElement("input", {
        "aria-label": "postal-code",
        "data-tax-id": String(scenario.supportsTaxId),
        value: value.postalCode,
        onChange: (event: { target: { value: string } }) =>
          onChange({ ...value, country: "US", postalCode: event.target.value }),
      }),
  };
});

const PASSWORD = { newPassword: "pw" } as PasswordInputResult;

let toast: MockProxy<ToastService>;
let registration: MockProxy<RegistrationFinishService>;
let loginStrategy: MockProxy<LoginStrategyServiceAbstraction>;
let billing: MockProxy<OrganizationBillingServiceAbstraction>;
let routerService: MockProxy<RouterService>;
let validation: MockProxy<ValidationService>;
let trialService: MockProxy<TrialBillingStepService>;
let discounts: MockProxy<SubscriptionDiscountService>;
let router: { createUrlTree: jest.Mock };

beforeEach(() => {
  passwordHost = undefined;
  tokenized = { type: "card", token: "tok_1" };
  toast = mock<ToastService>();
  registration = mock<RegistrationFinishService>();
  registration.finishRegistration.mockResolvedValue("ok" as never);
  loginStrategy = mock<LoginStrategyServiceAbstraction>();
  billing = mock<OrganizationBillingServiceAbstraction>();
  routerService = mock<RouterService>();
  validation = mock<ValidationService>();
  trialService = mock<TrialBillingStepService>();
  trialService.getPrices$.mockReturnValue(of({ annually: 48, monthly: 5 }));
  trialService.getCosts.mockResolvedValue({ tax: 1, total: 49 });
  discounts = mock<SubscriptionDiscountService>();
  discounts.getEligibleDiscountsForTier$.mockReturnValue(of([]));
  router = {
    createUrlTree: jest.fn((commands: string[], extras: { queryParams: { plan: string } }) => ({
      toString: () => `/${commands[0]}?plan=${extras.queryParams.plan}`,
    })),
  };
});

function services(): [unknown, unknown][] {
  const config = mock<ConfigService>();
  config.getFeatureFlag$.mockReturnValue(of(false));
  const accounts = { activeAccount$: of({ id: "user-1" }) };
  return [
    [ToastService, toast],
    [Router, router],
    [RouterService, routerService],
    [RegistrationFinishService, registration],
    [ValidationService, validation],
    [LoginStrategyServiceAbstraction, loginStrategy],
    [OrganizationBillingServiceAbstraction, billing],
    [AccountService, accounts],
    [ConfigService, config],
    [LogService, mock<LogService>()],
    [TrialBillingStepService, trialService],
    [SubscriptionDiscountService, discounts],
  ];
}

const renderPage = (query: Record<string, string>) =>
  renderWithServices(createElement(CompleteTrialInitiationPage), services(), query);

const submitPassword = async () => {
  await act(async () => {
    passwordHost!.outputs!.onPasswordFormSubmit(PASSWORD as never);
  });
};

const enterName = (name: string) =>
  fireEvent.change(document.querySelector("input[type=text]")!, { target: { value: name } });

/** `getByRole` needs a full `getComputedStyle`, which the web test setup stubs. */
const button = (name: string) => screen.getByText(name).closest("button")!;
const link = (name: string) => screen.getByText(name).closest("a")!;

describe("CompleteTrialInitiationPage", () => {
  it("without a stepper finishes registration and goes to login", async () => {
    const { navigate } = renderPage({ email: "a@b.com", token: "tok", salesAssistedToken: "s" });
    expect(screen.queryByText("Create Account")).toBeNull();
    expect(passwordHost!.inputs).toMatchObject({ email: "a@b.com", loading: false });

    await submitPassword();

    expect(registration.finishRegistration).toHaveBeenCalledWith(
      "a@b.com",
      PASSWORD,
      "tok",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "s",
    );
    expect(loginStrategy.logIn).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(["/login"], { queryParams: { email: "a@b.com" } });
  });

  it("shows the verified toast once and records the sponsorship URL", () => {
    renderPage({ fromEmail: "true", sponsorshipToken: "sp" });
    expect(toast.showToast).toHaveBeenCalledTimes(1);
    expect(toast.showToast).toHaveBeenCalledWith({
      title: "",
      message: "emailVerifiedV2",
      variant: "success",
    });
    expect(routerService.setPreviousUrl).toHaveBeenCalledWith(
      "/setup/families-for-enterprise?plan=sp",
    );
  });

  it("shows a registration error and still goes to login (parity)", async () => {
    registration.finishRegistration.mockRejectedValue(new Error("boom"));
    const { navigate } = renderPage({ email: "a@b.com" });
    await submitPassword();
    expect(validation.showError).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(["/login"], { queryParams: { email: "a@b.com" } });
  });

  it("walks the Teams stepper through account, org info, billing and confirmation", async () => {
    trialService.startTrial.mockResolvedValue({ id: "org-1" } as never);
    renderPage({ email: "a@b.com", productTier: "2", trialLength: "7" });
    expect(screen.getByText("Billing")).toBeTruthy();

    await submitPassword();
    expect(loginStrategy.logIn).toHaveBeenCalledWith(
      expect.objectContaining({ email: "a@b.com", masterPassword: "pw" }),
    );
    // Entering org info with an empty name shows the plan info label.
    expect(screen.getByText("enterTeamsOrgInfo")).toBeTruthy();
    const next = button("next");
    expect(next.disabled || next.getAttribute("aria-disabled") === "true").toBe(true);

    enterName("Acme");
    await act(async () => {
      fireEvent.click(button("next"));
    });
    // Leaving the org info step shows the name; Teams pays on the billing step.
    expect(billing.startFree).not.toHaveBeenCalled();
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.getByLabelText("postal-code").getAttribute("data-tax-id")).toBe("true");

    fireEvent.click(screen.getByLabelText(/monthly/));
    fireEvent.change(screen.getByLabelText("postal-code"), { target: { value: "12345" } });
    await act(async () => {
      fireEvent.click(button("startTrial"));
    });

    await waitFor(() => expect(trialService.startTrial).toHaveBeenCalled());
    expect(trialService.startTrial).toHaveBeenCalledWith(
      {
        organization: { name: "Acme", email: "a@b.com" },
        product: "passwordManager",
        tier: "teams",
        length: 7,
      },
      "monthly",
      expect.objectContaining({ country: "US", postalCode: "12345" }),
      { type: "card", token: "tok_1" },
      [],
    );
    // Parity quirk: the billing sub-label is always the annual description.
    expect(screen.getByText("annual ($48/yr)")).toBeTruthy();
    expect(screen.getByText("trialThankYou:Teams")).toBeTruthy();
    expect(link("Getstarted").getAttribute("href")).toBe("#/organizations/org-1/vault");
    expect(link("inviteUsers").getAttribute("href")).toBe("#/organizations/org-1/members");
  });

  it("creates a no-payment trial when paymentOptional and skips the billing step", async () => {
    billing.purchaseSubscriptionNoPaymentMethod.mockResolvedValue({
      id: "org-2",
      name: "Acme",
    } as never);
    renderPage({
      email: "a@b.com",
      product: "1",
      productTier: "3",
      paymentOptional: "true",
      salesAssistedToken: "s",
    });
    expect(screen.queryByText("Billing")).toBeNull();
    await submitPassword();
    enterName("Acme");
    await act(async () => {
      fireEvent.click(button("startTrial"));
    });
    expect(billing.purchaseSubscriptionNoPaymentMethod).toHaveBeenCalledWith(
      {
        organization: {
          name: "Acme",
          billingEmail: "a@b.com",
          initiationPath: InitiationPath.SalesAssistedTrialFromAdminPortal,
        },
        plan: {
          type: PlanType.EnterpriseAnnually,
          passwordManagerSeats: 1,
          subscribeToSecretsManager: true,
          isFromSecretsManagerTrial: true,
          secretsManagerSeats: 1,
        },
      },
      "user-1",
      7,
    );
    expect(screen.getByText("smFreeTrialThankYou")).toBeTruthy();
    expect(link("Getstarted").getAttribute("href")).toBe("#/sm/org-2");
  });

  it("starts a free Secrets Manager organization without a billing step", async () => {
    billing.startFree.mockResolvedValue({ id: "org-3" } as never);
    renderPage({ email: "a@b.com", product: "1", productTier: "0" });
    expect(screen.queryByText("Billing")).toBeNull();
    await submitPassword();
    enterName("Acme");
    await act(async () => {
      fireEvent.click(button("next"));
    });
    expect(billing.startFree).toHaveBeenCalledWith(
      {
        organization: {
          name: "Acme",
          billingEmail: "a@b.com",
          initiationPath: InitiationPath.PasswordManagerTrialFromMarketingWebsite,
        },
        plan: {
          type: PlanType.Free,
          subscribeToSecretsManager: true,
          isFromSecretsManagerTrial: true,
        },
      },
      "user-1",
    );
    expect(link("Getstarted").getAttribute("href")).toBe("#/sm/org-3");
  });
});

describe("TrialBillingStep", () => {
  const trial = {
    organization: { name: "Acme", email: "a@b.com" },
    product: "passwordManager" as const,
    tier: "families" as const,
    length: 0,
  };
  const renderStep = (onCreated = jest.fn(), onBack = jest.fn()) =>
    renderWithServices(
      createElement(TrialBillingStep, {
        trial,
        onSteppedBack: onBack,
        onOrganizationCreated: onCreated,
      }),
      services(),
    );

  afterEach(() => jest.useRealTimers());

  it("loads Families discounts, hides tax ID and previews tax with coupons after 500 ms", async () => {
    jest.useFakeTimers();
    trialService.getPrices$.mockReturnValue(of({ annually: 40 }));
    discounts.getEligibleDiscountsForTier$.mockReturnValue(of([{ stripeCouponId: "c1" }] as never));
    discounts.mapToCartDiscount.mockReturnValue({ type: "percent-off", value: 10 } as never);
    renderStep();
    expect(discounts.getEligibleDiscountsForTier$).toHaveBeenCalledWith(DiscountTierType.Families);
    expect(screen.getByTestId("discount-badges").textContent).toContain("10% discount");
    expect(screen.getByLabelText("postal-code").getAttribute("data-tax-id")).toBe("false");
    // Families has no monthly price here: only the annual option.
    expect(screen.queryByLabelText(/monthly/)).toBeNull();

    fireEvent.change(screen.getByLabelText("postal-code"), { target: { value: "12345" } });
    expect(trialService.getCosts).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(trialService.getCosts).toHaveBeenCalledWith(
      "passwordManager",
      "families",
      "annually",
      expect.objectContaining({ postalCode: "12345" }),
      ["c1"],
    );
    expect(screen.getByTestId("trial-price").textContent).toContain("USD $49.00");
  });

  it("does not submit without a billing address", async () => {
    renderStep();
    await act(async () => {
      fireEvent.click(button("submit"));
    });
    expect(trialService.startTrial).not.toHaveBeenCalled();
  });

  it("recovers from an expired discount with a warning toast", async () => {
    trialService.startTrial.mockRejectedValue(new Error("expired"));
    discounts.isDiscountExpiredError.mockReturnValue(true);
    const onCreated = jest.fn();
    renderStep(onCreated);
    fireEvent.change(screen.getByLabelText("postal-code"), { target: { value: "12345" } });
    await act(async () => {
      fireEvent.click(button("submit"));
    });
    expect(discounts.refresh).toHaveBeenCalled();
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "warning",
      title: "",
      message: "discountExpiredOnPurchase",
    });
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("stops when tokenization returns nothing, and Back steps back", async () => {
    tokenized = null;
    const onBack = jest.fn();
    renderStep(jest.fn(), onBack);
    fireEvent.change(screen.getByLabelText("postal-code"), { target: { value: "12345" } });
    await act(async () => {
      fireEvent.click(button("submit"));
    });
    expect(trialService.startTrial).not.toHaveBeenCalled();
    fireEvent.click(button("back"));
    expect(onBack).toHaveBeenCalled();
  });
});

describe("TrialConfirmationDetails", () => {
  it("shows the paid-trial message only for a trial", () => {
    renderWithServices(
      createElement(TrialConfirmationDetails, {
        email: "a@b.com",
        orgLabel: "Teams",
        trialLength: 0,
      }),
      [],
    );
    expect(screen.queryByTestId("trial-paid-info")).toBeNull();
  });

  it("passes orgLabel and trialLength to the paid-trial message", () => {
    renderWithServices(
      createElement(TrialConfirmationDetails, {
        email: "a@b.com",
        orgLabel: "Teams",
        trialLength: 30,
      }),
      [],
    );
    expect(screen.getByTestId("trial-paid-info").textContent).toBe(
      "trialPaidInfoMessageSpecificTrialLength:Teams:30",
    );
  });
});
