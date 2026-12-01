import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createElement, forwardRef, useImperativeHandle } from "react";
import { BehaviorSubject, of } from "rxjs";

import { PremiumInterestStateService } from "@bitwarden/angular/billing/services/premium-interest/premium-interest-state.service.abstraction";
import { OrganizationResponse } from "@bitwarden/common/admin-console/models/response/organization.response";
import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import {
  PersonalSubscriptionPricingTier,
  PersonalSubscriptionPricingTierIds,
} from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { UserId } from "@bitwarden/common/types/guid";
import { LogService } from "@bitwarden/logging";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import { UpgradePaymentService } from "../../app/billing/individual/upgrade/upgrade-payment/services/upgrade-payment.service";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";
import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";

import { renderWithServices } from "./billing-test-utils";
import {
  UnifiedUpgradeDialog,
  UnifiedUpgradeDialogData,
  UnifiedUpgradeDialogStatus,
  UnifiedUpgradeDialogStep,
} from "./unified-upgrade-dialog";

jest.mock("./cart-summary", () => ({
  CartSummary: ({ cart }: { cart: { estimatedTax: number } }) =>
    createElement("div", { "data-testid": "cart-summary" }, `tax:${cart.estimatedTax}`),
  cartTotal: () => 10,
}));

const tokenize = jest.fn();
jest.mock("./enter-payment-method", () => ({
  emptyPaymentMethod: () => ({
    type: "card",
    bankAccount: {
      routingNumber: "",
      accountNumber: "",
      accountHolderName: "",
      accountHolderType: "",
    },
    billingAddress: { country: "", postalCode: "" },
  }),
  EnterPaymentMethod: forwardRef(function EnterPaymentMethod(
    props: {
      value: { type: string };
      onChange: (value: unknown) => void;
      hasEnoughAccountCredit: boolean;
      showAccountCredit: boolean;
    },
    ref,
  ) {
    useImperativeHandle(ref, () => ({ validate: () => true, tokenize }));
    return createElement(
      "button",
      {
        type: "button",
        "data-testid": "use-credit",
        "data-enough": String(props.hasEnoughAccountCredit),
        "data-show-credit": String(props.showAccountCredit),
        onClick: () => {
          props.onChange({ ...props.value, type: "accountCredit" });
        },
      },
      "payment",
    );
  }),
}));

jest.mock("./enter-billing-address", () => {
  const actual = jest.requireActual("./enter-billing-address");
  return {
    ...actual,
    EnterBillingAddress: ({
      value,
      onChange,
    }: {
      value: { postalCode: string };
      onChange: (value: unknown) => void;
    }) =>
      createElement("input", {
        "aria-label": "postal-code",
        value: value.postalCode,
        onChange: (event: { target: { value: string } }) =>
          onChange({ ...value, country: "US", postalCode: event.target.value }),
      }),
  };
});

const account = { id: "user-1" as UserId, email: "user@example.com" } as Account;

const tier = (
  id: PersonalSubscriptionPricingTier["id"],
  name: string,
  annualPrice: number,
): PersonalSubscriptionPricingTier =>
  ({
    id,
    name,
    description: `${name} tagline`,
    availableCadences: [],
    passwordManager: {
      type: "standalone",
      annualPrice,
      annualPricePerAdditionalStorageGB: 4,
      features: [{ key: "f1", value: `${name} feature` }],
    },
  }) as unknown as PersonalSubscriptionPricingTier;

const tiers = [
  tier(PersonalSubscriptionPricingTierIds.Premium, "Premium", 12),
  tier(PersonalSubscriptionPricingTierIds.Families, "Families", 48),
];

function setup(
  data: Partial<UnifiedUpgradeDialogData> = {},
  options: { previewDrivenCart?: boolean; premiumInterest?: boolean; credit?: number } = {},
) {
  tokenize.mockResolvedValue({ type: "card", token: "tok_1" });
  const pricing = mock<SubscriptionPricingServiceAbstraction>();
  pricing.getPersonalSubscriptionPricingTiers$.mockReturnValue(of(tiers));
  const config = mock<ConfigService>();
  config.getFeatureFlag$.mockImplementation(
    (flag: FeatureFlag) =>
      of(
        flag === FeatureFlag.PM36631_PreviewDrivenCart ? !!options.previewDrivenCart : false,
      ) as never,
  );
  const upgradePayment = mock<UpgradePaymentService>();
  upgradePayment.accountCredit$ = new BehaviorSubject<number | null>(options.credit ?? 0);
  upgradePayment.userIsOwnerOfFreeOrg$ = of(false);
  upgradePayment.adminConsoleRouteForOwnedOrganization$ = of("");
  upgradePayment.calculateEstimatedTax.mockResolvedValue(3);
  upgradePayment.upgradeToPremium.mockResolvedValue(undefined);
  upgradePayment.upgradeToFamilies.mockResolvedValue({ id: "org-9" } as OrganizationResponse);
  const discounts = mock<SubscriptionDiscountService>();
  discounts.getEligibleDiscountsForTier$.mockReturnValue(of([]));
  discounts.isDiscountExpiredError.mockReturnValue(false);
  const invoicePreview = mock<InvoicePreviewService>();
  invoicePreview.previewPremiumPurchaseCart.mockResolvedValue({
    passwordManager: { seats: { translationKey: "premiumMembership", cost: 10, quantity: 1 } },
    cadence: "annually",
    estimatedTax: 7,
  });
  const premiumInterest = mock<PremiumInterestStateService>();
  premiumInterest.getPremiumInterest.mockResolvedValue(options.premiumInterest ?? false);
  const toast = mock<ToastService>();
  const ref = { isDrawer: false, close: jest.fn().mockResolvedValue(undefined) };

  const result = renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data: { account, ...data } },
      createElement(UnifiedUpgradeDialog),
    ),
    [
      [SubscriptionPricingServiceAbstraction, pricing],
      [ConfigService, config],
      [UpgradePaymentService, upgradePayment],
      [SubscriptionDiscountService, discounts],
      [InvoicePreviewService, invoicePreview],
      [PremiumInterestStateService, premiumInterest],
      [ToastService, toast],
      [LogService, mock<LogService>()],
    ],
  );
  return { ...result, ref, upgradePayment, invoicePreview, premiumInterest, toast };
}

const enterPostalCode = async (value = "90210") => {
  fireEvent.change(screen.getByLabelText("postal-code"), { target: { value } });
  // The tax and preview refresh is debounced by one second.
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
};

describe("UnifiedUpgradeDialog", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("shows the premium and families cards and closes with Closed", async () => {
    const { ref } = setup();

    expect(await screen.findByText("Premium")).toBeTruthy();
    expect(screen.getByText("Families")).toBeTruthy();
    expect(screen.getByText("individualUpgradeWelcomeMessage")).toBeTruthy();

    fireEvent.click(screen.getByText("continueWithoutUpgrading"));
    expect(ref.close).toHaveBeenCalledWith({ status: UnifiedUpgradeDialogStatus.Closed });
  });

  it("uses the title override and hides the continue link", async () => {
    setup({
      planSelectionStepTitleOverride: "upgradeYourPlan",
      hideContinueWithoutUpgradingButton: true,
    });

    expect(await screen.findByText("upgradeYourPlan")).toBeTruthy();
    expect(screen.queryByText("continueWithoutUpgrading")).toBeNull();
  });

  it("moves to payment on plan selection and back to plan selection", async () => {
    setup();
    fireEvent.click(await screen.findByText("upgradeToPremium"));

    expect(await screen.findByText("upgrade")).toBeTruthy();
    fireEvent.click(screen.getByText("back"));
    expect(await screen.findByText("individualUpgradeWelcomeMessage")).toBeTruthy();
  });

  it("closes on back when opened directly on the payment step", async () => {
    const { ref } = setup({
      initialStep: UnifiedUpgradeDialogStep.Payment,
      selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
    });
    fireEvent.click(await screen.findByText("back"));

    expect(ref.close).toHaveBeenCalledWith({ status: UnifiedUpgradeDialogStatus.Closed });
  });

  it("estimates tax once the billing address is valid and upgrades to premium", async () => {
    const { ref, upgradePayment, navigate } = setup({
      initialStep: UnifiedUpgradeDialogStep.Payment,
      selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
      redirectOnCompletion: true,
    });
    await screen.findByText("upgrade");
    await enterPostalCode();

    await waitFor(() => expect(screen.getByTestId("cart-summary").textContent).toBe("tax:3"));
    expect(upgradePayment.calculateEstimatedTax).toHaveBeenCalledWith(
      expect.objectContaining({ tier: PersonalSubscriptionPricingTierIds.Premium }),
      expect.objectContaining({ country: "US", postalCode: "90210" }),
      [],
    );

    await act(async () => {
      fireEvent.click(screen.getByText("upgrade"));
    });
    await waitFor(() =>
      expect(upgradePayment.upgradeToPremium).toHaveBeenCalledWith(
        { type: "card", token: "tok_1" },
        expect.objectContaining({ country: "US", postalCode: "90210" }),
        [],
        null,
      ),
    );
    await waitFor(() =>
      expect(ref.close).toHaveBeenCalledWith({
        status: UnifiedUpgradeDialogStatus.UpgradedToPremium,
        organizationId: null,
      }),
    );
    expect(navigate).toHaveBeenCalledWith(["/settings/subscription/user-subscription"]);
  });

  it("sends marketing premium upgrades to the vault and clears premium interest", async () => {
    const { premiumInterest, upgradePayment, navigate } = setup(
      {
        initialStep: UnifiedUpgradeDialogStep.Payment,
        selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
        redirectOnCompletion: true,
      },
      { premiumInterest: true },
    );
    await screen.findByText("upgrade");
    await waitFor(() =>
      expect(premiumInterest.clearPremiumInterest).toHaveBeenCalledWith("user-1"),
    );
    await enterPostalCode();

    await act(async () => {
      fireEvent.click(screen.getByText("upgrade"));
    });
    await waitFor(() =>
      expect(upgradePayment.upgradeToPremium).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        [],
        "premium",
      ),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
  });

  it("requires an organization name for families and returns the new organization", async () => {
    const { ref, upgradePayment, navigate } = setup({
      initialStep: UnifiedUpgradeDialogStep.Payment,
      selectedPlan: PersonalSubscriptionPricingTierIds.Families,
      redirectOnCompletion: true,
    });
    await screen.findByText("upgrade");
    await enterPostalCode();
    expect(
      screen.getByText("upgrade").closest("button")?.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    expect(screen.getByTestId("use-credit").dataset.showCredit).toBe("false");

    fireEvent.change(screen.getByLabelText(/organizationName/), {
      target: { value: "My family" },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("upgrade"));
    });

    await waitFor(() =>
      expect(upgradePayment.upgradeToFamilies).toHaveBeenCalledWith(
        account,
        expect.objectContaining({ tier: PersonalSubscriptionPricingTierIds.Families }),
        { type: "card", token: "tok_1" },
        expect.objectContaining({ organizationName: "My family" }),
        [],
      ),
    );
    await waitFor(() =>
      expect(ref.close).toHaveBeenCalledWith({
        status: UnifiedUpgradeDialogStatus.UpgradedToFamilies,
        organizationId: "org-9",
      }),
    );
    expect(navigate).toHaveBeenCalledWith(["/organizations/org-9/vault"]);
  });

  it("blocks account-credit upgrades when the credit does not cover the total", async () => {
    setup(
      {
        initialStep: UnifiedUpgradeDialogStep.Payment,
        selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
      },
      { credit: 5 },
    );
    await screen.findByText("upgrade");
    await enterPostalCode();
    fireEvent.click(screen.getByTestId("use-credit"));

    expect(screen.getByTestId("use-credit").dataset.enough).toBe("false");
    expect(
      screen.getByText("upgrade").closest("button")?.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });

  it("uses the preview-driven cart when the flag is on", async () => {
    const { invoicePreview, upgradePayment } = setup(
      {
        initialStep: UnifiedUpgradeDialogStep.Payment,
        selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
      },
      { previewDrivenCart: true },
    );
    await screen.findByText("upgrade");
    await enterPostalCode();

    await waitFor(() => expect(screen.getByTestId("cart-summary").textContent).toBe("tax:7"));
    expect(invoicePreview.previewPremiumPurchaseCart).toHaveBeenCalledWith({
      additionalStorage: 0,
      billingAddress: { country: "US", postalCode: "90210" },
    });
    expect(upgradePayment.calculateEstimatedTax).not.toHaveBeenCalled();
  });

  it("shows the preview error and blocks the upgrade when the preview fails", async () => {
    const { invoicePreview, toast } = setup(
      {
        initialStep: UnifiedUpgradeDialogStep.Payment,
        selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
      },
      { previewDrivenCart: true },
    );
    invoicePreview.previewPremiumPurchaseCart.mockRejectedValue(new Error("nope"));
    await screen.findByText("upgrade");
    await enterPostalCode();

    expect(await screen.findByTestId("invoice-preview-error")).toBeTruthy();
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: "invoicePreviewErrorMessage" }),
    );
    expect(
      screen.getByText("upgrade").closest("button")?.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });
});
